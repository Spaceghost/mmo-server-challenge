"""Carve the Lantern Glass landings in Doom map units and light them with Glassworks."""
import gzip
import math
from pathlib import Path
import random
import struct
import subprocess

import optics

HERE = Path(__file__).resolve().parent
UNIT = 64.0
BRASS, GILT, CREAM = (156, 100, 44), (238, 185, 94), (255, 231, 178)
CEDAR, VELVET, JADE = (108, 51, 31), (128, 35, 44), (34, 91, 84)
IRON, PEWTER, GLASS = (35, 65, 70), (135, 177, 172), (98, 203, 188)


def shade(color, k):
    return tuple(max(0, min(255, round(c * k))) for c in color)


def blend(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def yaw(angle):
    # The fourth component is reconstructed as nonnegative by optics.rotation.
    return (0, math.sin(math.remainder(angle, math.tau)/2), 0)


class Cloud:
    def __init__(self, seed, probe=None, origin=(0, 0)):
        self.probe, self.origin = probe, origin
        self.lights = []
        self.rng = random.Random(seed)
        self.positions, self.alphas, self.surfaces, self.scales, self.rotations = (
            bytearray() for _ in range(5)
        )

    def dot(self, xyz, radii, color, alpha=0.98, quat=(0, 0, 0), material=None, normal=None):
        x, h, along = xyz
        for component in (x-self.origin[0], h, self.origin[1]-along):  # SPZ is right, up, back.
            self.positions.extend(round(component * 4096 / UNIT).to_bytes(3, "little", signed=True))
        self.alphas.append(round(alpha * 255))
        rgb = tuple(max(0, min(255, round(c))) for c in color)
        if material is None:
            material = optics.finish(rgb)
        if normal is None:
            # Where the original carving has a thin axis, point its surface
            # into the room. Thin filaments catch light along their upper edge.
            if radii[0] < min(radii[1:]):
                normal = (-1 if x > 0 else 1, 0, 0)
            elif radii[2] < min(radii[:2]):
                normal = (0, 0, -1 if along > 0 else 1)
            else:
                normal = (0, -1 if h > 128 else 1, 0)
        self.surfaces.extend(struct.pack("<6f4B", x, h, -along, normal[0], normal[1], -normal[2], *rgb, material))
        self.scales.extend(round((math.log(r / UNIT) + 10) * 16) for r in radii)
        self.rotations.extend(optics.rotation(quat))

    def rod(self, a, b, radius, color, material=None, normal=None, alpha=.98, *, pitch=None):
        dx, dy, dz = (q - p for p, q in zip(a, b))
        length = math.hypot(dx, dy, dz)
        if not length:
            return
        # Rotate the long X axis onto the segment in right-handed render space.
        norm = math.hypot(dz, dy, length + dx)
        quat = (0, dz / norm, dy / norm) if norm > 1.e-6 else (0, 1, 0)
        count = max(1, math.ceil(length / (pitch or max(4, 4 * radius))))
        for i in range(count):
            t = (i + .5) / count
            self.dot((a[0]+dx*t, a[1]+dy*t, a[2]+dz*t),
                     (length / count * (.59 if pitch else .7), radius, radius),
                     color, alpha, quat, material, normal)

    def tube(self, a, b, radius, color, material, sides=12):
        """A round molding seen at arm's length needs a separate reflection
        along each flute. Sweep parallel filaments in the plane normal to AB.
        """
        dx, dy, dz = (q-p for p,q in zip(a,b))
        length = math.hypot(dx,dy,dz)
        if not length:
            return
        x, y, z = dx/length, dy/length, dz/length
        horizontal = math.hypot(x,z)
        u = (z/horizontal,0,-x/horizontal) if horizontal else (1,0,0)
        v = (y*u[2], z*u[0]-x*u[2], -y*u[0])
        for i in range(sides):
            t = math.tau*i/sides
            n = tuple(math.cos(t)*s+math.sin(t)*d for s,d in zip(u,v))
            p = tuple(c+radius*d for c,d in zip(a,n))
            q = tuple(c+radius*d for c,d in zip(b,n))
            tint = shade(color,.84+.18*n[1]+.12*n[0]-.06*n[2])
            self.rod(p, q, radius*3.6/sides, tint, material, n)

    def inlay(self, a, b, width, color, material=optics.GOLD):
        """A flat line of metal stays sharp at grazing angles. The tangent
        follows the design, while the thin vertical axis stays on the floor.
        """
        x,h,z = a
        dx,dz = b[0]-x,b[2]-z
        length = math.hypot(dx,dz)
        if not length:
            return
        count = math.ceil(length/1.5)
        rot = yaw(math.atan2(dz,dx))
        scales = (length/count*.64, min(.09,width*.41), width)
        for i in range(count):
            t = (i+.5)/count
            self.dot((x+t*dx,h,z+t*dz),scales,color,quat=rot,
                     material=material,normal=(0,1,0))

    def outline(self, pts, width, color, material=optics.GOLD):
        for a, b in zip(pts, pts[1:]):
            self.inlay(a, b, width, color, material)

    def tile(self, corner, across, up, step, color, material=None, normal=None, alpha=.98):
        # Sample an axis-aligned surface. Give each ellipsoid depth along its normal.
        lengths = [math.hypot(*v) for v in (across, up)]
        nx, ny = [max(1, math.ceil(n / step)) for n in lengths]
        depth = min(.54, step*.16)
        radii = tuple(max(depth, abs(across[k]) / nx * .74, abs(up[k]) / ny * .74) for k in range(3))
        for j in range(ny):
            for i in range(nx):
                u, v = (i + .5) / nx, (j + .5) / ny
                pt = tuple(corner[k] + u * across[k] + v * up[k] for k in range(3))
                self.dot(pt, radii, color(*pt) if callable(color) else color,
                         alpha, material=material, normal=normal)

    def foot(self, x, h, z, rx, rz, opacity=.65):
        """Two horizontal Gaussians for the contact and softer ambient shadow."""
        for scale, lift, alpha in ((1.9, .06, .50), (1, .14, 1)):
            self.dot((x, h+lift, z), (scale*rx, .065, scale*rz),
                     (12, 9, 14), opacity*alpha, material=optics.LIGHT)

    def write(self, name):
        optics.write(name, self)


def floor_height(d, north):
    absolute_y = 3744 - d
    if absolute_y >= 3648:
        return 0
    if absolute_y >= 3456:
        i = (absolute_y - 3456) // 32
        return 8 * (i - 5) if north else 8 * (5 - i)
    return -40 if north else 0


def stair(cloud, north):
    sign = -1 if north else 1
    for d in range(0, 576, 32):
        y, z = floor_height(d+16, north), sign*d
        wood = CEDAR if north else (57, 91, 91)
        def parquet(x, h, s):
            board = math.floor((x + (int(abs(s)/32) % 2)*32) / 64)
            grain = .92 + .12*math.cos(x*.12 + s*.017) + .06*math.sin(board*13 + d)
            # Warm chandelier pools and blue window light follow the actual fixtures.
            light = .77 + .25*math.exp(-((abs(x)-110)/80)**2)
            light += .18*math.cos((abs(s)-144)*math.tau/192) if north else .16*abs(x)/224
            return shade(wood, grain * light * cloud.rng.uniform(.93, 1.05))
        cloud.tile((-224, y, z), (448, 0, 0), (0, 0, sign*32), 5, parquet, optics.OAK)
        def damask(x, h, s):
            thread = min((x+s)%36, (x-s)%36)
            field, braid = (VELVET, (210, 134, 77)) if north else (JADE, (140, 183, 155))
            if 54 < abs(x) < 59 or thread < 2:
                return shade(braid, cloud.rng.uniform(.88, 1.05))
            return shade(field, cloud.rng.uniform(.66, 1.12))
        cloud.tile((-65, y+1.8, z), (130, 0, 0), (0, 0, sign*32), 1.6, damask, optics.KILIM)
        trim = GILT if north else PEWTER
        metal = optics.GOLD if north else optics.SILVER
        for side in (-1, 1):
            for border, weight in ((51,.25), (61,.42), (65,.22), (68,.88)):
                x = side*border
                cloud.inlay((x, y+2.18, z), (x, y+2.18, z+sign*32), weight, trim, metal)
            for t in (4,12,20,28):
                cloud.dot((side*56,y+2.36,z+sign*t), (1.3,.14,1.3), trim)
                cloud.dot((side*56,y+2.44,z+sign*t), (.66,.13,.66), IRON)
            # Staggered maple boards with inlaid mahogany seams.
            for k in range(4):
                zz = z+sign*k*8
                cloud.rod((side*72,y+.69,zz), (side*221,y+.69,zz), .31, (44,22,16) if north else IRON)
                xx = side*(87+((k*37+d)%108))
                cloud.rod((xx,y+.6,zz),(xx,y+.6,zz+sign*8),.26,IRON)
        for u in (-32,0,32):
            v = z+sign*16
            cloud.outline([(u+dx,y+2.29,v+dz) for dx,dz in [(0,-14),(15,0),(0,14),(-15,0),(0,-14)]],.39,trim,metal)
            for i in range(8):
                a = i*math.pi/4
                cloud.inlay((u,y+2.4,v),(u+6*math.sin(a),y+2.4,v+6*math.cos(a)),.53,trim,metal)
            cloud.dot((u,y+2.62,v),(1.61,.12,1.61),IRON)
            cloud.dot((u,y+2.73,v),(.74,.08,.74),trim,material=metal)
        for x in (-195, -130, 130, 195):
            x += (int(d/32) % 2)*15
            cloud.rod((x, y+.6, z), (x, y+.6, z+sign*32), .65, (65,44,35) if north else IRON)
        if 96 <= d <= 288:
            cloud.rod((-222, y, z), (222, y, z), .81, BRASS if north else PEWTER)
            prev = floor_height(d-16, north)
            if prev != y:
                low = min(prev,y)
                cloud.tile((-224, low, z), (448, 0, 0), (0, abs(prev-y), 0), 2, wood, optics.OAK)
                for lift in (1,6):
                    cloud.rod((-221,low+lift,z),(221,low+lift,z),.39,trim)
                for x in range(-209,220,11):
                    cloud.dot((x,low+3.5,z),(.62,.62,.45),trim)


def curve(cloud, pts, r, c, material=None, normal=None, alpha=.98):
    for a, b in zip(pts, pts[1:]):
        cloud.rod(a, b, r, c, material, normal, alpha)


def circlet(c, x, h, z, rx, rz, width, rgb, metal=optics.GOLD, count=48):
    curve(c, [(x+rx*math.cos(i*math.tau/count), h, z+rz*math.sin(i*math.tau/count))
              for i in range(count+1)], width, rgb, metal, (0,1,0))


def medallion(c, x, h, z, r, gold, ink, spokes=12):
    """Mother-of-pearl wind rose with alternating rays and a scalloped edge."""
    def point(a, f):
        return x+r*f*math.cos(a), h, z+r*f*math.sin(a)
    for f,width,color in ((1,.006,gold), (.95,.012,ink), (.927,.004,gold),
                          (.54,.009,gold), (.225,.01,ink), (.21,.006,gold)):
        step = math.tau/(spokes*8)
        for i in range(spokes*8):
            c.inlay(point(i*step,f),point((i+1)*step,f),r*width,color)
    # Engraved subdivisions around the compass, with a longer cut at
    # each point of the rose. Align the flat axis with the pavement.
    for i in range(spokes*8):
        a = i*math.tau/(spokes*8)
        scale = .936 if i%8 == 0 else .948 if i%4 == 0 else .963
        c.inlay(point(a,scale),point(a,.992),r*.0026,gold)
    for i in range(spokes):
        a = i*math.tau/spokes
        tip = point(a, .88 if i%2==0 else .69)
        c.inlay(point(a,.21),tip,r*.007,ink,optics.ENAMEL)
        for side in (-1,1):
            base = point(a+side*math.pi/spokes, .32)
            c.inlay(tip,base,r*.006,gold)
            c.inlay(base,point(a,.21),r*.006,gold)
            c.inlay(point(a,.31),blend(tip,base,.42),r*.007,gold)
        angle = a+math.pi/spokes
        for scale, radius, dye in ((.816,.032,ink),(.816,.019,gold),(.809,.008,CREAM)):
            u,_,v = point(angle,scale)
            lift = .12-radius*3
            c.dot((u,h+lift,v),(r*radius,.064,r*radius),dye,material=optics.GOLD)
        c.outline([point(angle,.745), point(angle+.05,.816), point(angle,.884),
                   point(angle-.05,.816), point(angle,.745)],r*.0028,gold)
    c.dot((x,h,z), (r*.092,.17,r*.092), ink, material=optics.ENAMEL)
    for j in range(8):
        c.inlay(point(j*math.pi/4,.05),point(j*math.pi/4,.17),r*.012,gold)


def pendant(c, x, h, z, radius, moonlit=False):
    """A cut-glass drop, with a brass setting and two opposing highlights."""
    r = radius
    color, trim = (GLASS, PEWTER) if moonlit else (CREAM, GILT)
    c.dot((x,h,z), (r*.69,r*1.43,r*.69), color, .8, material=optics.SILVER)
    c.rod((x-r*.7,h,z),(x,h-r*2,z),r*.17,trim)
    c.rod((x+r*.7,h,z),(x,h-r*2,z),r*.17,trim)
    c.dot((x+r*.28,h+.4*r,z-r*.4),(r*.25,r*.6,r*.25), (255,249,216),
          material=optics.LIGHT)
    c.dot((x,h+1.44*r,z), (r*.7,r*.36,r*.7), trim)


def lamp(cloud, x, h, z, moonlit, *, light=True):
    metal, wick = (PEWTER, (166, 255, 236)) if moonlit else (GILT, (255, 223, 142))
    if light:
        cloud.lights.append((x, h, z, *(optics.COOL if moonlit else optics.WARM), 175))
    cloud.dot((x, h, z), (3.9, 6.1, 3.9), wick, material=optics.LIGHT)
    cloud.dot((x, h-.5, z), (2.4, 4.9, 2.4), (255,252,217), material=optics.LIGHT)
    cloud.dot((x, h+.7, z), (11, 13, 11), wick, .17, material=optics.LIGHT)
    cloud.dot((x, h+.7, z), (18, 20, 18), wick, .045, material=optics.LIGHT)
    for lift, rad in ((-9, 3), (-7, 4.6), (8, 5.5), (10, 3.2)):
        cloud.dot((x, h+lift, z), (rad, 1.1, rad), metal)
    for lift in (-7, 7):
        circlet(cloud, x,h+lift,z,5,5,.51,metal,count=14)
    for i in range(6):
        dx, dz = 5*math.cos(i*math.pi/3), 5*math.sin(i*math.pi/3)
        cloud.rod((x+dx, h-7, z+dz), (x+dx, h+7, z+dz), .31, metal)
        cloud.rod((x+dx,h+8,z+dz), (x,h+13,z), .52, metal)
    pendant(cloud, x, h-12, z, 1.7, moonlit)


def ribs(cloud, z, north):
    metal = GILT if north else PEWTER
    fill = (128, 73, 43) if north else (72, 115, 113)
    for side in (-1, 1):
        x = side * 217
        cloud.rod((x, -39, z), (x, 137, z), 5.5, fill)
        for off in (-3.5, 3.5):
            cloud.rod((x+off, 0, z-3.5), (x+off, 128, z-3.5), 1.25, metal)
        for h, w in ((-2, 9), (8, 8), (117, 9), (129, 12)):
            cloud.dot((x, h, z), (w, 2.8, 8), metal)
        # Carved fan brackets beneath the shallow elliptical ceiling rib.
        for k in (0, 1, 2):
            points = []
            for j in range(12):
                a = j * math.pi / 22
                points.append((side*(216-(28+k*13)*math.sin(a)), 124+(17+k*7)*(1-math.cos(a)), z))
            curve(cloud, points, 1.35, metal)
    arch = [(219 * math.cos(i*math.pi/48), 127 + 50*math.sin(i*math.pi/48), z)
            for i in range(49)]
    curve(cloud, arch, 2.5, fill)
    for d in (-4,3):
        curve(cloud, [(x,h+d,z) for x,h,z in arch], .71, metal)
    for i,(x,h,_) in enumerate(arch[2:-2]):
        cloud.dot((x,h,z-2.7),(.82,1.18,.46),metal)
        if i%3==1:
            cloud.rod((x,h-4,z),(x,h-9,z),.24,metal)
            pendant(cloud,x,h-11,z,1.4,not north)


def clock(cloud):
    # A double-sided, suspended enamel clock marks the shared threshold at eleven.
    for z in (-5, 5):
        for i in range(-42, 43):
            x = i*.5
            for j in range(-42, 43):
                y = j*.5
                r = math.hypot(x, y)
                if r < 21:
                    color = (241, 222, 176) if r < 18 else BRASS
                    cloud.dot((x,125+y,z), (.36,.36,.16), shade(color, 1+.08*y/21),
                              material=optics.LIGHT)
        front = z * 1.24
        for r, width, color in ((8,.11,BRASS),(15,.12,BRASS),(17.8,.32,IRON),
                                (18.4,.27,GILT),(20.5,.58,GILT),(21.5,.33,BRASS)):
            curve(cloud, [(r*math.sin(j*math.tau/128),125+r*math.cos(j*math.tau/128),front)
                          for j in range(129)], width, color)
        for n in range(60):
            a = n * math.tau / 60
            r = 16 if n % 5 else 14.5
            cloud.rod((r*math.sin(a),125+r*math.cos(a),front),
                      (17*math.sin(a),125+17*math.cos(a),front),
                      .14 if n%5 else .26, IRON, pitch=.43)
            if n%2==0:
                cloud.dot((19.42*math.sin(a),125+19.42*math.cos(a),front),
                          (.32,.32,.32),GILT)
        for j,letters in enumerate(("XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI")):
            a = (1 if z<0 else -1)*j*math.tau/12
            def pos(x,y):
                t = x*(1 if z<0 else -1)
                return (12*math.sin(a)+t*math.cos(a)+y*math.sin(a),
                        125+12*math.cos(a)+y*math.cos(a)-t*math.sin(a), front)
            for k,letter in enumerate(letters):
                dx = (k-(len(letters)-1)*.5)*1.35
                if letter == "I":
                    cloud.rod(pos(dx,-1.45),pos(dx,1.45),.21,IRON,pitch=.43)
                else:
                    for s in (-1,1):
                        cloud.rod(pos(dx+.56*s,1.45),pos(dx-.56*s*(letter=="X"),-1.45),.17,IRON,pitch=.43)
        hand = 1.18*front
        cloud.rod((0, 123, hand), (0, 139, hand), .39, IRON, pitch=.6)
        cloud.rod((0, 125, hand), (-5 if z<0 else 5, 133.67, hand), .55, IRON, pitch=.6)
        cloud.dot((0,125,hand*1.08),(.73,.73,.33),BRASS)
    cloud.tube((0, 147, 0), (0, 177, 0), 1.45, GILT, optics.GOLD)


def leaded_glass():
    """Resolve the original triptych through the native view's own palette."""
    glass = (HERE.parent / "pilot-glass.idx").read_bytes()
    base = gzip.decompress((HERE.parents[1]/"web"/"doom"/"freedoom-base.gz").read_bytes())
    _, count, directory = struct.unpack_from("<4sII", base)
    palette = next(offset for offset, _, name in struct.iter_unpack("<II8s", base[directory:directory+16*count])
                   if name.rstrip(b"\0") == b"PLAYPAL")
    return [base[palette+i*3:palette+i*3+3] for i in glass]


def fanlight(cloud):
    glass = leaded_glass()
    def opening(x):
        return math.sqrt(max(0, 1-(x/218)**2))
    for x in range(-216, 218):
        bottom, top = 60+63*opening(x), 127+49*opening(x)
        for h in range(math.ceil(bottom), math.ceil(top)):
            i = int((x+218)/436*384)
            j = min(127, int((top-h)/(top-bottom)*128))
            cloud.dot((x,h,0),(.73,.73,.36),glass[j*384+i],material=optics.LIGHT)
    for lift, spread in ((60, 63), (127, 49)):
        curve(cloud, [(x, lift+spread*opening(x), 0) for x in range(-218,219,2)], 2, GILT)
    for x in (-72, 72):
        cloud.rod((x,60+63*opening(x),0), (x,127+49*opening(x),0), 1.8, BRASS)


def staircase_panel(c, side, z):
    """Bolection frame, silk panel and gilt acanthus around a gas sconce."""
    def pos(u, h, relief=0):
        return side*(220-relief), h, z+u
    face = (-side,0,0)
    for inset, width, color in [(0,1.3,(57,29,25)), (1.3,.64,BRASS), (3.1,.28,GILT)]:
        w, bottom, top = 36-inset, 46+inset, 108-inset
        curve(c, [pos(u,h,inset*.22) for u,h in (
            (-w+5,bottom),(w-5,bottom),(w,bottom+5),(w,top-5),(w-5,top),
            (-w+5,top),(-w,top-5),(-w,bottom+5),(-w+5,bottom)
        )], width, color, optics.GOLD if inset else optics.WALNUT, face)
    for sign in (-1,1):
        # The two fronds curl back around the candle, with raised veins.
        curve(c, [pos(sign*7,57), pos(sign*25,57), pos(sign*25,79),
                  pos(sign*29,86), pos(sign*29,96)], .32, BRASS, optics.GOLD, face)
        scroll = []
        for i in range(32):
            t = i/31
            a, r = .78+6.45*t, 12-10*t
            scroll.append(pos(sign*(16+r*math.cos(a)),70+r*math.sin(a),.58))
        curve(c, scroll, .52, GILT, optics.GOLD, face)
        for i in range(5):
            u = sign*(4+i*3.8)
            curve(c, [pos(u,54), pos(u+sign*1.8,56), pos(u,58),
                      pos(u-sign*1.8,56), pos(u,54)], .27, BRASS, optics.GOLD, face)
    c.dot(pos(0,59,.9), (1.1,6.25,2.8), GILT, material=optics.GOLD, normal=face)
    c.dot(pos(0,59,1.8), (.52,3.8,1.6), (25,67,62), material=optics.ENAMEL, normal=face)
    # Continuous turned handrail, with two brackets and a dark reveal below.
    c.rod(pos(-48,32,1),pos(48,32,1),1.75,(55,25,19),optics.WALNUT,face)
    c.tube(pos(-48,34,7),pos(48,34,7),1.63,BRASS,optics.GOLD,10)
    for u in (-29,29):
        curve(c, [pos(u,24),pos(u,27,5),pos(u,32,7)], 1.02,BRASS,optics.GOLD)
        c.dot(pos(u,23), (1.5,3.4,2.9), GILT, material=optics.GOLD, normal=face)


def warm_landing():
    c = Cloud(1878)
    stair(c, True)
    # Timber panels, incised brass bands and ruby glass panels lead up to the clock.
    for side in (-1, 1):
        x = side*223
        for bay in range(6):
            z = -96*(bay+1)
            def walnut(x, y, s):
                grain = .85 + .15*math.sin(s*.22 + 1.6*math.sin(y*.075))
                return shade(CEDAR, grain * (1.22 if 56 < y < 122 else .8))
            c.tile((x,-40,z), (0,0,96), (0,207,0), 5, walnut, optics.WALNUT)
            c.tile((x-side*1.7,46,z+12), (0,0,72), (0,63,0), 2.5,
                   lambda x,y,s: blend((77,27,35),(164,70,51), .48+.32*math.cos((y-s)*.17)), optics.VELVET)
            for h in (8, 34, 43, 112, 125, 151):
                c.rod((x-side*4,h,z), (x-side*4,h,z+96), 1.4, GILT if h in (43,112) else BRASS)
            for dz in (11, 85):
                c.rod((x-side*3, 43, z+dz), (x-side*3, 112, z+dz), 1.6, BRASS)
            staircase_panel(c, side, z+48)
            lamp(c, x-side*12, 90, z+48, False)
    for z in range(0, -577, -96):
        ribs(c, z, True)
    def coffer(x, y, z):
        coff = math.floor(x/45) + math.floor(z/40)
        return shade((113, 80, 57) if coff%2 else (139, 102, 67), .82+.14*math.cos(x*.18))
    c.tile((-225,179,-576), (450,0,0), (0,0,576), 10, coffer)
    for z in (-144, -336, -528):
        c.rod((0, 176, z), (0, 139, z), 1.5, BRASS)
        for j in range(8):
            a = math.tau*j/8
            x, s = 30*math.sin(a), z+30*math.cos(a)
            c.rod((0,136,z), (x,126,s), 1.8, BRASS)
            lamp(c, x, 135, s, False)
    fanlight(c)
    clock(c)
    c.write("gilt-stair")


def panorama(c, rgb, width, height, radius, arc, center_z, horizon, pitch, yaw=0):
    """Merge sky samples along an edge, never across a high-contrast edge."""
    angle_step = math.radians(arc) / width
    def sample(i, j, w, h, color):
        a = math.remainder(yaw + (i+w/2-width/2)*angle_step, math.tau)
        c.dot((radius*math.sin(a), horizon + (height*.54-j-h/2)*pitch,
               center_z + radius*math.cos(a)),
              (radius*angle_step*.72*w, pitch*.72*h, .55), color,
              quat=(0, -math.sin(a/2), 0), material=optics.LIGHT)

    def contrast(a, b):
        return max(abs(u-v) for u,v in zip(a,b))

    for j in range(0, height, 2):
        for i in range(0, width, 2):
            if j+1 == height or i+1 == width:
                for y in range(j,min(height,j+2)):
                    for x in range(i,min(width,i+2)):
                        k = 3*(y*width+x)
                        sample(x,y,1,1,rgb[k:k+3])
                continue
            offsets = [3*((j+dy)*width+i+dx) for dy in (0,1) for dx in (0,1)]
            pixels = [rgb[o:o+3] for o in offsets]
            if all(max(channel)-min(channel) <= 8 for channel in zip(*pixels)):
                sample(i,j,2,2,[sum(channel)/4 for channel in zip(*pixels)])
                continue
            # A railing can be smooth along a row and sharp across rows.
            # Pair in the smoother direction and preserve the other axis.
            a,b,c0,d = pixels
            across = contrast(a,b)+contrast(c0,d) <= contrast(a,c0)+contrast(b,d)
            dx,dy = (1,0) if across else (0,1)
            for n,m in ([(0,1),(2,3)] if across else [(0,2),(1,3)]):
                x,y = i+n%2,j+n//2
                if contrast(pixels[n],pixels[m]) <= 8:
                    sample(x,y,1+dx,1+dy,blend(pixels[n],pixels[m],.5))
                else:
                    sample(x,y,1,1,pixels[n])
                    sample(x+dx,y+dy,1,1,pixels[m])


def river_banks(c, rgb, width, height, radius, pitch):
    """Continue the river on both sides of the open ironwork.

    The forward 178 degrees contain the moon and the packet. Turn the
    shoreline away from the boat, using the treeline at either end of the
    source panorama for the distant bank and placing ripples in front.
    """
    for side in (-1, 1):
        for i in range(344):
            t = (i+.5)/344
            a = side*math.radians(89+78*t)
            rotation = (0,-math.sin(a/2),0)
            x, z = radius*math.sin(a), 150+radius*math.cos(a)
            # Turn the backdrop along the outside of the last timber
            # bay. The old arc continued behind the arch and put river
            # water between the camera and the deck beyond z = -576.
            if z < -556:
                z = -556
                rotation = (0, 1, 0)
            # Keep the other wheelhouse and a second moon out of the side bays.
            u = round((220 if side < 0 else 155)*t)
            if side > 0:
                u = width-1-u
            for j in range(0, height, 3):
                v = j + round(t*7*math.sin(a*16)*math.sin(j*math.pi/height))
                k = 3*(v*width+u)
                h = 69.5 + (height*.54-j-1.5)*pitch
                c.dot((x,h,z), (3.3,2.22*pitch,.75), shade(rgb[k:k+3],1-.38*t),
                      quat=rotation, material=optics.LIGHT)
            if i%4 == 0:
                sky = shade(rgb[3*u:3*u+3],1-.38*t)
                for row in range(13):
                    h = 69.5+height*.54*pitch+row*32
                    c.dot((x,h,z),(8 if z == -556 else 13,26,1.4),blend(sky,(20,28,47),row/13),
                          quat=rotation,material=optics.LIGHT)
    # Reflected light falls on separate ripples along each line of sight.
    # Fade these into the distant water in the panorama so its reflections
    # continue towards the railing, even when looking along the beam.
    for x in range(-1032,1033,14):
        for z in range(-524,1185,7):
            if abs(x) < 228 and z < 588:
                continue
            distance = math.hypot(x, z-150)
            if distance >= radius or (z < -100 and abs(x) < 248):
                continue
            a = math.atan2(x,z-150)
            weight = max(0, min(1, (radius-distance)/385))
            weight *= weight*(3-2*weight)
            if abs(a) < math.radians(89):
                u = int((a/math.radians(178)+.5)*width)
            else:
                t = min(1,(abs(math.degrees(a))-89)/78)
                u = int(220*t) if x < 0 else width-1-int(155*t)
            wave = math.sin(z*.37+math.sin(x*.03))+c.rng.uniform(-1,1)
            u = min(width-1,max(0,u+round(wave*3)))
            j = min(height-1, round(height*(.675+.27*weight)+wave*5))
            k = 3*(j*width+u)
            highlight = shade(rgb[k:k+3],1+wave*.22)
            deep = blend((15,38,54),(56,125,136),.31+.15*wave)
            c.dot((x,-27,z),(11,.43,5.6),blend(highlight,deep,.61*weight),
                  .97*weight,material=optics.WATER)
            if c.rng.random() < .135:
                c.dot((x,-26+c.rng.uniform(-.7,.7),z),
                      (c.rng.uniform(4,21),.32,1.12),shade(highlight,1.32),
                      .58*weight,material=optics.LIGHT)


def moon_landing():
    c = Cloud(1891)
    stair(c, False)
    # The open ironwork lets a passenger see the approaching packet through the windows.
    for z in range(0, 577, 96):
        ribs(c, z, False)
        for side in (-1, 1):
            x = side*220
            if z == 576:
                continue
            for h in (11, 36, 116):
                c.tube((x,h,z), (x,h,z+96), 1.59, PEWTER, optics.SILVER)
            for i in range(6):
                center = z + i*16+8
                curve(c, [(x,22+11*math.sin(j*math.tau/16),center+7*math.cos(j*math.tau/16))
                          for j in range(17)], 1.05, GLASS)
            if z % 192 == 0:
                lamp(c, side*211, 70, z+47, True)
    # Curved cyclorama far off the deck. The iron rail, mist and ripples have independent depth.
    width, height, radius = 1280, 533, 1040
    pitch = 684 / height
    rgb = subprocess.check_output(["magick", str(HERE/"river.webp"), "-depth", "8", "rgb:-"])
    assert len(rgb) == width*height*3
    panorama(c, rgb, width, height, radius, 178, 150, 69.5, pitch)
    river_banks(c,rgb,width,height,radius,pitch)
    for i in range(0, width, 3):
        a = (i+.5-width/2) * math.radians(178) / width
        top = rgb[3*i:3*i+3]
        for row in range(31):
            h = 68+height*.54*pitch+row*32
            c.dot((radius*math.sin(a),h,150+radius*math.cos(a)), (13,26,1.4),
                  blend(top, (20,28,47), min(1, row/19)), quat=(0,-math.sin(a/2),0),
                  material=optics.LIGHT)
    c.write("moon-deck")


if __name__ == "__main__":
    warm_landing()
    moon_landing()
