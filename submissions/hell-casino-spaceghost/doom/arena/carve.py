"""The iron and moonlit rings, in the local coordinates of arena.h."""
import math
from pathlib import Path
import subprocess
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lantern"))
import optics
from carve import (Cloud, shade, BRASS, GILT, CREAM, IRON, PEWTER, GLASS, HERE,
                   blend, circlet, curve, lamp, medallion, panorama, pendant)


def river(c):
    """The Moonwake ring sits outside. Continue the packet's own river
    around it, with a darker, uninhabited shoreline on the return side."""
    width, height, radius = 1280, 533, 800
    pitch = 860 / height
    rgb = subprocess.check_output(["magick", str(HERE/"river.webp"), "-depth", "8", "rgb:-"])
    assert len(rgb) == width*height*3
    # Keep an opponent's silhouette distinct against the bright windows.
    lut = bytes(round(x*.69) for x in range(256))
    water = rgb.translate(lut)
    panorama(c,water,width,height,radius,180,0,56,pitch)
    for i in range(492):
        t = (i+.5)/492
        # The front bank covers -π/2 to π/2. Continue from +X through
        # the stern at -Z to -X without doubling the starboard quarter.
        a = t*math.pi
        x,z = radius*math.cos(a), -radius*math.sin(a)
        u = int(width*(.11+.03*math.sin(t*61))*math.sin(math.pi*t))
        mix = min(1, max(0, (t-.4)*5))
        angle = math.remainder(a+math.pi/2,math.tau)
        rot = (0,-math.sin(angle/2),0)
        for j in range(0,height,3):
            v = j + round(5*math.sin(37*t)*math.sin(math.pi*t)*math.sin(math.pi*j/height))
            left = 3*(v*width+u)
            right = 3*((v+1)*width-1-u)
            color = blend(water[right:right+3],water[left:left+3],mix)
            c.dot((x,56+(height*.54-j-1.5)*pitch,z),(3.93,2.24*pitch,.7),color,
                  quat=rot,material=optics.LIGHT)
    # Continue the dark sky when looking up through the ribs.
    for i in range(336):
        a = (i-168)*math.tau/336
        u = min(width-1,max(0,round((.5+a/math.pi)*width)))
        for j in range(20):
            h = 56+height*.54*pitch+j*32
            rgb = blend(water[3*u:3*u+3], (12,16,28), min(1, j/12))
            c.dot((radius*math.sin(a),h,radius*math.cos(a)),(11,24,1),rgb,
                  quat=(0,-math.sin(a/2),0),material=optics.LIGHT)
    # Reflections move relative to the opposite bank and the near rail.
    for i in range(3900):
        a = c.rng.uniform(-math.pi,math.pi)
        r = c.rng.uniform(239,680)
        u = min(width-1,max(0,round((.5+a/math.pi)*width)))
        v = round(height*(.71+.21*(680-r)/441))
        k = (v*width+u)*3
        col = blend(water[k:k+3], (36,93,115),c.rng.uniform(.1,.5))
        c.dot((r*math.sin(a),-19+c.rng.uniform(-1,1),r*math.cos(a)),
              (c.rng.uniform(4,20),.36,1.3),col,.8,(0,-math.sin(a/2),0),optics.WATER)


def engine_wall(c, z):
    """Two flywheels flank an iron firebrick panel behind the grates."""
    side = -1 if z > 0 else 1
    normal = (0,0,side)
    wall = z-side*74
    def face(x,h,d):
        return x,h,wall+side*d

    def iron(x,h,unused):
        return shade((31,48,53),.87+.18*math.cos(x/7)+.09*math.cos(x/29+h/4))

    c.tile(face(-274,-36,0),(548,0,0),(0,214,0),4.1,iron,optics.IRON,normal)
    for h in (-19,9,76,86,136,166):
        c.tube(face(-274,h,2),face(274,h,2),1.58,BRASS,optics.GOLD,8)
        for x in range(-268,275,9):
            c.dot(face(x,h,3.7),(.72,.72,.32),GILT,normal=normal)
    for x in range(-264,265,44):
        c.rod(face(x,-36,1),face(x,178,1),1.68,IRON,optics.IRON,normal)
        c.rod(face(x+1,-36,2),face(x+1,178,2),.29,PEWTER,optics.SILVER,normal)
    for x in (-220,-111,0,111,220):
        c.tube(face(x,160,8),face(x,160,127),2.9,BRASS,optics.GOLD,10)
        c.dot(face(x,160,127),(2.31,2.31,.31),IRON,normal=normal)
        c.dot(face(x,160,127.6),(1,1,.24),GILT,normal=normal)
        for d in (22,56,96,126):
            tracing = [face(x+3.5*math.sin(i*math.pi/10),160+3.5*math.cos(i*math.pi/10),d)
                       for i in range(21)]
            curve(c,tracing,.67,GILT)
    c.tile(face(-274,177,0),(548,0,0),(0,0,126*side),4.9,
           lambda x,h,d: shade((35,45,53),.8+.21*math.cos(x*.5)),optics.IRON,(0,-1,0))
    for x in (-171,-63,63,171):
        def hub(a,r,d):
            return face(x+r*math.cos(a),64+r*math.sin(a),d)
        for r,d,width,col in ((39,15,3.61,(80,37,23)),(42,17,1.28,BRASS),
                              (41,18,.36,GILT),(36,17,.8,BRASS),
                              (11,19,1.1,BRASS),(6,22,.59,GILT)):
            curve(c,[hub(i*math.tau/96,r,d) for i in range(97)],width,col,optics.GOLD,normal)
        # Turned grooves, bolt holes and the rim's raised inner lip.
        for r,d,w,color in ((43.2,18.1,.19,IRON), (40.2,19,.29,(82,32,22)),
                            (37.7,18.1,.15,GILT), (9,22,.31,IRON), (7.6,23,.21,GILT)):
            steps = 88 if r>20 else 42
            curve(c,[hub(i*math.tau/steps,r,d) for i in range(steps+1)],
                  w,color,normal=normal)
        for i in range(12):
            a = math.tau*i/12+.16
            c.tube(hub(a+.19,7,15),hub(a,37,15),1.84,(151,64,39),optics.IRON,8)
            c.rod(hub(a+.13,11.2,16.94),hub(a,35.5,16.94),.163,
                  (235,142,66),optics.GOLD,normal)
            c.dot(hub(a,38.5,18),(1.23,1.23,.33),IRON,normal=normal)
            c.dot(hub(a,38.5,18.5),(.81,.81,.27),GILT,normal=normal)
            c.dot(hub(a,9.8,22),(.67,.67,.32),GILT,normal=normal)
            c.dot(hub(a,9.8,22.4),(.32,.32,.25),IRON,normal=normal)
        c.tube(face(x,64,0),face(x,64,23),7,BRASS,optics.GOLD,18)
        c.dot(face(x,64,23),(4.4,4.4,.61),IRON,normal=normal)
        c.dot(face(x,64,24),(1.63,1.63,.36),GILT,normal=normal)
        dial(c,x,113,wall+side*6,12,side,False)
    for x in (-229,-116,0,116,229):
        lamp(c,x,93,wall+side*43,False)
        c.rod(face(x,101,43),face(x,152,43),.75,BRASS)


def dial(c, x, h, z, r, face, moon):
    """Enamel pressure dial or tide clock, facing into the ring."""
    rim = PEWTER if moon else GILT
    edge = (0, 0, face)

    def point(a, size, depth):
        return x+r*size*math.sin(a), h+r*size*math.cos(a), z+face*depth

    for scale, depth, width, dye in ((1, .3, .76, BRASS), (.99, .64, .34, rim),
                                     (.9, .7, .35, IRON), (.49, .84, .09, BRASS)):
        curve(c, [point(i*math.tau/48, scale, depth) for i in range(49)], width,
              dye, normal=edge)
    for i in range(-14, 15):
        for j in range(-14, 15):
            length = math.hypot(i, j)
            if length > 14:
                continue
            d = .68 if length > 12 else 1
            c.dot((x+r*i/15, h+r*j/15, z+face*.45), (r/21, r/21, .16),
                  shade((41, 72, 93) if moon else CREAM, d),
                  material=optics.ENAMEL, normal=edge)
    for i in range(-12, 13):
        a = i*math.pi/15
        dye = GLASS if moon else (172, 31, 24) if i > 6 else IRON
        c.rod(point(a, .84, .94), point(a, .58 if i%3 == 0 else .7, .94),
              .21 if i%3 == 0 else .117, dye, normal=edge)
    angle = x*.013 + z*.003
    c.rod(point(angle, -.32, 1.16), point(angle, .72, 1.16), .24,
          CREAM if moon else (155, 26, 24), normal=edge)
    c.dot(point(0, 0, 1.24), (.7, .7, .3), rim, normal=edge)


def cover(c, x, moon, metal, light):
    """Do not widen the two 24 by 30 aiming obstructions in the simulation."""
    rim = PEWTER if moon else GILT
    for face in (-1, 1):
        c.tile((x-12, 0, face*15), (24, 0, 0), (0, 64, 0), .89,
               lambda xx,h,z: shade(metal,.78+.23*math.cos((xx-x)*1.31)+.17*h/64),
               optics.IRON, (0, 0, face))
        c.tile((x+face*12, 0, -15), (0, 0, 30), (0, 64, 0), .89,
               lambda xx,h,z: shade(metal,.68+.17*math.cos(z*1.07)+.21*h/64),
               optics.IRON, (face, 0, 0))
        dial(c, x, 41, face*15, 8.42, face, moon)
        # Fluted escutcheon on the narrow face. Keep the silhouette of
        # the native obstacle while the two highlights turn independently.
        side = (face,0,0)
        for v in range(-9,10,3):
            dy = abs(v)*.58
            for offset,depth,r,tint,material in ((0,.02,.68,IRON,optics.IRON),
                    (0,.25,.35,rim,optics.GOLD),(-.24,.49,.096,CREAM,optics.ENAMEL)):
                c.rod((x+face*(12+depth),11+dy,v+offset),
                      (x+face*(12+depth),50-dy,v+offset),r,tint,material,side)
            for h in (11+dy,50-dy):
                c.dot((x+face*12.5,h,v),(.22,.93,.59),BRASS,normal=side)
                c.dot((x+face*12.74,h,v),(.13,.53,.31),rim,normal=side)
        for h in (5,56):
            for v in (-10,-5,0,5,10):
                c.dot((x+face*12.23,h,v),(.25,.91,.91),IRON,normal=side)
                c.dot((x+face*12.58,h+.12,v),(.22,.47,.47),rim,normal=side)
        for u in range(-8, 9, 4):
            for h in (5, 25, 53, 61):
                c.dot((x+u, h, face*15.6), (.45, .45, .33), rim)
        for h in (13, 16, 19, 22):
            c.rod((x-7, h, face*15.28), (x+7, h, face*15.28), .88, (39, 26, 23))
            c.rod((x-6, h, face*15.73), (x+6, h, face*15.73), .36, light, optics.LIGHT)
    c.tile((x-12, 64, -15), (24, 0, 0), (0, 0, 30), 1.3, BRASS, optics.GOLD)
    for h in (3, 7, 9, 26, 29, 51, 54, 58, 63):
        pts = [(x+dx, h, dz) for dx,dz in [(-12,-15),(12,-15),(12,15),(-12,15),(-12,-15)]]
        if h in (29, 54):
            curve(c, pts, .8, light, optics.LIGHT)
        else:
            curve(c, pts, .84 if h in (3, 63) else .36, rim)
            curve(c, [(u,y-.51,z) for u,y,z in pts], .15, (24,24,26),optics.IRON)
    for dx in (-11, 11):
        for dz in (-14, 14):
            c.tube((x+dx, 2, dz), (x+dx, 64, dz), 1.1, rim, optics.GOLD)
    for dz in (-18, 18):
        c.lights.append((x, 15, dz, *(optics.COOL if moon else optics.WARM), 61))


def firebox(c, x, z, side, number):
    """Cast door with a separate grate, firebed and raised hinge plates."""
    n = (0, 0, side)
    soot = (23, 31, 35)
    c.lights.append((x, 19, z+side*9, 3.9, 1.23, .32, 121))

    def pt(u, h, d):
        return x+u, h, z+side*d

    c.tile(pt(-19,0,0), (38,0,0), (0,36,0), 1.1,
           lambda u,h,v: shade(IRON, .57 + .12*math.cos(h*.71) + .31*h/36),
           optics.IRON, n)
    # Two different scales of variation create islands of clinker and
    # curling tongues of fire. Keep the near-black gaps between embers.
    for i in range(32):
        h = 7+i*.64
        for j in range(-21,22):
            u = j*.64
            fire = .73+.17*math.sin(u*1.17+math.sin(h*.56))+.1*math.sin(u*.44-h*.66)
            t = max(.025, fire + .25 - (i/31)**2 + c.rng.uniform(-.18,.19))
            c.dot(pt(u,h,.88), (.48,.54,.21), (320*t,140*t*t,40*t**3), material=optics.LIGHT)
    for u in range(-14,15,4):
        c.tube(pt(u,6,2),pt(u,28,2),.72,soot,optics.IRON,8)
        c.rod(pt(u+.51,6,2.51),pt(u+.51,28,2.51),.11,(206,75,24),optics.LIGHT)
    for a,b,w,dye in ((5.2,28.8,15,BRASS), (4.3,29.7,16,soot), (2.2,33.8,18,IRON)):
        pts = [pt(u,h,3) for u,h in [(-w,a),(w,a),(w,b-2),(w-2,b),(2-w,b),(-w,b-2),(-w,a)]]
        curve(c,pts,.62,dye,normal=n)
        curve(c,[(u,h+.4,v+side*.54) for u,h,v in pts],.116,
              GILT if dye == BRASS else PEWTER,normal=n)
    for u in (-17,17):
        for h in (8,24):
            c.tube(pt(u,h-2.5,3),pt(u,h+2.5,3),.95,BRASS,optics.GOLD,10)
            for j in (-2,2):
                c.rod(pt(u-1,h+j,4),pt(u+1,h+j,4),.31,soot,optics.IRON,n)
        for h in (3,15,31):
            c.dot(pt(u,h,3.5),(.54,.54,.31),GILT,normal=n)
    # Enamel number plate with engraved Roman numerals I through III.
    c.tile(pt(-5,29.6,3.2),(10,0,0),(0,5,0),.47,soot,optics.ENAMEL,n)
    for k in range(number):
        u = (k-(number-1)*.5)*1.62
        c.rod(pt(u,30.7,3.6),pt(u,33.6,3.6),.19,CREAM,optics.ENAMEL,n)
        for h in (30.7,33.6):
            c.rod(pt(u-.56,h,3.6),pt(u+.56,h,3.6),.13,CREAM,optics.ENAMEL,n)


def stacks(c, z):
    side = -1 if z > 0 else 1
    for x in (-118, -100, 98, 125):
        # Alternating copper strips catch the reflection along the pipe.
        for k in range(24):
            a = math.tau*k/24
            u, v = math.cos(a), math.sin(a)
            color = shade((169, 89, 53), .66+.26*u+.15*side*v)
            c.rod((x+u*6, 0, z+v*6), (x+u*6, 76, z+v*6), .91, color,
                  optics.GOLD, (u, 0, v))
        for dx in (-4.3,-1.2,3.6):
            c.rod((x+dx,0,z+side*5.9),(x+dx,75,z+side*5.9),.18,GILT,optics.GOLD)
        for h in (11, 39, 70):
            circlet(c, x, h, z, 6.75, 6.75, 1.2, IRON, optics.IRON)
            for dy in (-1, 1):
                circlet(c, x, h+dy, z, 7, 7, .57, BRASS)
                circlet(c, x, h+1.52*dy, z, 7.17, 7.17, .135, GILT)
            for k in range(12):
                a = k*math.pi/6
                u,v = math.cos(a), math.sin(a)
                c.dot((x+7.64*u,h,z+7.64*v),(.63,.65,.63),BRASS,normal=(u,0,v))
                c.dot((x+8*u,h,z+8*v),(.37,.37,.37),GILT,normal=(u,0,v))
                c.rod((x+8.27*u-.36*v,h,z+8.27*v+.36*u),
                      (x+8.27*u+.36*v,h,z+8.27*v-.36*u),.103,IRON,optics.IRON,(u,0,v))
        elbow = [(x,76+12*math.sin(k*math.pi/16),z-side*12*(1-math.cos(k*math.pi/16)))
                 for k in range(9)]
        elbow.append((x,88,z-39*side))
        for a,b in zip(elbow,elbow[1:]):
            c.tube(a,b,5.91,(176,86,48),optics.GOLD,20)
    for number, x in enumerate((-60, 0, 60), 1):
        firebox(c, x, z, side, number)
        for _ in range(32):
            size = c.rng.uniform(.15, .6)
            c.dot((x+c.rng.uniform(-16,16), c.rng.uniform(30, 83), z+side*c.rng.uniform(0,15)),
                  (size, size*1.8, size), (255,160,78), material=optics.LIGHT)


def proscenium(c, z, moon, metal, light):
    """A pierced fan above the top of the playable space. Each cast lip,
    tooth and enamel inset has its own depth, visible walking underneath."""
    face = -1 if z > 0 else 1
    normal = (0, 0, face)
    border = PEWTER if moon else GILT
    enamel = (30, 74, 109) if moon else (93, 38, 32)

    def point(x, h, depth):
        return x, h, z + depth*face

    def arch(x):
        return 142 - .00287*x*x

    def tracing(samples, width, tint, material=optics.GOLD):
        curve(c, samples, width, tint, material, normal)

    def circle(a, r, depth):
        return point(r*math.cos(a), 119+r*math.sin(a), depth)

    for sign in (-1, 1):
        for k in (-1, 0, 1):
            x = sign*(128+3.8*k)
            c.tube(point(x, 1, 0), point(x, 96, 0), 1.87, metal, optics.IRON, 10)
            c.rod(point(x, 1, 2), point(x, 96, 2), .41,
                  light if k == 0 else border, normal=normal)
        for h in (6, 10, 87, 91, 94):
            a, b = sign*121, sign*135
            c.tube(point(a,h,0), point(b,h,0), 1.27, BRASS, optics.GOLD, 8)

        # The pierced triangles let the sky and the engine room show through.
        for i in range(9):
            x = 32 + 10*i
            t = math.tau*i/9
            h = 105 - .002*(x-40)**2
            top = point(sign*x, arch(x), .5)
            base = point(sign*(x-6), h, .5)
            tip = point(sign*(x+4), h+2, .5)
            tracing([top, base, tip, top], .47, border)
            c.rod(base, point(sign*(x-6), h+6, .5), .62, light, optics.LIGHT)
            c.dot(point(sign*x, arch(x)-3, 1), (1.19,1.32,.34), shade(GILT,.92+.08*math.cos(t)))

    for lane, width, depth, dye, finish in ((6.4,1.24,0,BRASS,optics.GOLD),
                                            (5.67,.35,1.7,CREAM,optics.GOLD),
                                            (3,1.95,0,enamel,optics.ENAMEL),
                                            (0,1.3,0,border,optics.GOLD),
                                            (-.7,.52,1.4,light,optics.LIGHT)):
        tracing([point(x, arch(x)+lane, depth) for x in range(-128,129,2)], width, dye, finish)
    for x in range(-126,127,4):
        c.dot(point(x, arch(x)+3, 2.1), (.52,.57,.42), GILT, normal=normal)

    for r, width, depth, tint in ((19,.54,2,CREAM), (20.2,.81,1,BRASS), (22,.46,1,light),
                                  (26,.37,1,IRON), (27.2,.7,2,GILT), (28.6,.31,1,border)):
        tracing([circle(math.tau*i/120,r,depth) for i in range(121)], width, tint)
    for k in range(60):
        a = math.tau*k/60
        c.rod(circle(a,22,2), circle(a,26 if k%5 == 0 else 24.1,2),
              .63 if k%5 == 0 else .28, border, normal=normal)
    for j in range(-33,34):
        for k in range(-33,34):
            x, h = j*.57, k*.57
            r = math.hypot(x,h)
            if r > 19:
                continue
            if moon and r <= 16.9 and math.hypot(x-6.6,h-4.2) > 15:
                c.dot(point(x,119+h,2), (.42,.42,.14), shade(CREAM,.9+.1*math.cos(x*.39)),
                      material=optics.LIGHT)
            else:
                c.dot(point(x,119+h,0), (.43,.43,.17), shade(enamel,1.2-.53*r/19),
                      material=optics.ENAMEL, normal=normal)
    if not moon:
        for i in range(12):
            a = i*math.tau/12
            tracing([circle(a-.24,4.5,2),circle(a,17.8,2),circle(a+.24,4.5,2)], .51, GILT)
            c.rod(circle(a,5,2), circle(a,14,2), .72, light, optics.LIGHT)
        for r, color in ((5.2,GILT),(4,BRASS),(2.8,CREAM)):
            tracing([circle(math.tau*i/32,r,2) for i in range(33)], .73, color)
        c.dot(point(0,119,2), (1.9,1.9,.51), light, material=optics.LIGHT)


def carve(moon):
    c = Cloud(793 if moon else 112)
    metal = (75,104,124) if moon else (136,66,42)
    light = (116,233,225) if moon else (255,143,67)
    accent = (51,97,121) if moon else (124,50,46)
    # Baked light on the floor, with a plank grain and a brass perimeter inlay.
    def deck(x,h,z):
        row=math.floor(z/12)
        seam=abs((x+row*31)%68-34)>33 or z%12<.85
        wood=(60,47,42) if moon else (85,47,29)
        side=abs(x)>112 or abs(z)>80
        if side: wood=metal
        lightpool=max(0,(1-abs(abs(x)-78)/60)*(1-abs(z)/93))
        return shade(wood,.85+.21*lightpool+.10*math.sin(.67*z+math.sin(x*.08))+
                     .06*math.cos(x*.055+row)-(.26 if seam else 0))
    c.tile((-146,.14,-106),(292,0,0),(0,0,212),1.38,deck,optics.PLANK)
    for row in range(-8, 9):
        z = row*12
        c.rod((-146,.46,z),(146,.46,z),.35,(42,26,28))
        c.rod((-146,.48,z+.8),(146,.48,z+.8),.18,shade(metal,1.18))
        for x in range((-row*31+144)%68-144, 144, 68):
            c.rod((x,.47,z),(x,.47,z+12),.35,(42,26,28))
            for dx in (-1.6,1.6):
                for dz in (2.3,9.7):
                    c.dot((x+dx,.55,z+dz),(.52,.18,.52),BRASS)
    c.lights.append((0,122,0,*(optics.COOL if moon else optics.WARM),263))
    if moon:
        river(c)
    # Lights, structural ribs and chimney pipes occupy different depths on the actual decks.
    # Crossing the doorway changes their parallax just like the native masonry around them.
    for z in (-169, 174):
        if moon:
            for x in (-136, -68, 68, 136):
                c.tube((x,4,z),(x,92,z),2.2,PEWTER,optics.SILVER)
                c.rod((x,84,z),(x*.75,105,z-12),1.2,PEWTER)
                c.rod((x*.75,105,z-12),(x*.75,91,z-12),.7,IRON)
                lamp(c,x*.75,79,z-12,True)
            for k in range(290):
                r = c.rng.uniform(.16,.65)
                c.dot((c.rng.uniform(-143,143),c.rng.uniform(61,188),z*1.21),
                      (r,r,.21),CREAM,material=optics.LIGHT)
        else:
            stacks(c,z)
            engine_wall(c,z)
        for i in range(-11,12):
            x = i*12
            h = 81+23*(i/11)**2
            if i<11:
                c.rod((x,h,z),(x+12,81+23*((i+1)/11)**2,z),.41,IRON)
            pendant(c,x,h-3,z,1.71,moon)
            c.dot((x,h-2,z),(4,5,4),light,.16,material=optics.LIGHT)
    # The illuminated boundary and a marquetry compass surround an open native floor.
    for x in (-146,146):
        for h,r,col in [(2,.7,light),(11,1.3,BRASS),(19,1.1,GILT)]:
            c.tube((x,h,-106),(x,h,106),r,col,optics.GOLD)
    for z in (-106,106):
        for h,r,col in [(2,.7,light),(11,1.3,BRASS),(19,1.1,GILT)]:
            c.tube((-146,h,z),(146,h,z),r,col,optics.GOLD)
    medallion(c,0,1.21,0,63,PEWTER if moon else GILT,accent,16)
    for i in range(96):
        a = i*math.pi/48
        c.inlay((60*math.cos(a),1.2,60*math.sin(a)),
                (62*math.cos(a),1.2,62*math.sin(a)),.34,light,optics.ENAMEL)
    for x in (-78,78):
        cover(c,x,moon,metal,light)
    # Matching proscenia read from either starting mark. Leave the sides
    # of the gallery open for the engine portals.
    for z in (-130,130):
        proscenium(c, z, moon, metal, light)
    for x in (-144,144):
        for z in (-104,-52,0,52,104):
            c.tube((x,0,z),(x,36,z),1.8,metal,optics.IRON)
            for h in (6,18,32):
                circlet(c,x,h,z,3.18,3.18,.74,BRASS,count=14)
            c.dot((x,37,z),(2,3,2),CREAM,material=optics.LIGHT)
            c.dot((x,37,z),(6,7,6),light,.21,material=optics.LIGHT)
            c.lights.append((x,37,z,*(optics.COOL if moon else optics.WARM),77))
        for dz in (-89,-31,31,89):
            rib = [(x,38,dz), (x,84,dz), (x*.81,108,dz), (x*.58,125,dz), (0,150,dz)]
            # Retain a view of the native ceiling and portals between the ribs.
            for a,b in zip(rib,rib[1:]):
                c.tube(a,b,1.89,metal,optics.IRON,9)
                c.rod((a[0],a[1]-1.8,dz),(b[0],b[1]-1.8,dz),.28,light,optics.LIGHT)
            for k in range(12):
                u = k/12
                c.dot((x*.58*u,147-25*u,dz),(.52,.74,.52),GILT)
    for x in (-83.5,0,83.5):
        h = 149 if x == 0 else 124
        c.tube((x,h,-128),(x,h,128),.94,BRASS,optics.GOLD,8)
    c.write("moonwake-ring" if moon else "boiler-ring")


if __name__ == "__main__":
    carve(False)
    carve(True)
