"""Carve three walkable table worlds in the same local coordinates as the browser doors."""
import math
import subprocess

from carve import (Cloud, HERE, GILT, CREAM, IRON, BRASS, GLASS, blend, circlet,
                   curve, lamp, panorama, pendant, shade, yaw)
import optics


ROOMS = [
    ("crown-keep", 232, (28, 99, 70), (110, 72, 51), (212, 164, 91)),
    ("signal-yard", 232, (130, 43, 49), (60, 76, 91), (196, 152, 99)),
    ("winter-garden", 188, (43, 100, 98), (44, 82, 77), (191, 170, 147)),
]
SOUTH, NORTH, CEILING = -264, 228, 164


def ring(c, x, h, z, rx, rz, thickness, color):
    curve(c, [(x + rx * math.cos(i*math.tau/80), h, z + rz * math.sin(i*math.tau/80))
              for i in range(81)], thickness, color)


def vista(c, kind):
    # Three separately painted landscapes share one source atlas. The distant
    # cyclorama moves behind the freestanding tracery, plants and lanterns.
    w, h = 1152, 384
    rgb = subprocess.check_output(["magick", str(HERE/"table-vistas.webp"),
        "-crop", f"1152x384+0+{kind*384}", "+repage", "-resize", f"{w}x{h}!",
        "-depth", "8", "rgb:-"])
    panorama(c, rgb, w, h, 550, 180, 0, 87, 1.16)
    # Looking back from the other chair, the packet is moored on the Mississippi.
    # Match the riverbank to the near landscape at the two side windows.
    bw, bh = 3*w//4, 3*h//4
    bank = bytearray(subprocess.check_output(["magick", str(HERE/"river.webp"),
        "-resize", f"{bw}x{bh}!", "-depth", "8", "rgb:-"]))
    tint = ((1.06,.84,.67),(.84,.86,1.03),(.80,1.02,.91))[kind]
    for j in range(bh):
        for i in range(bw):
            k = 3*(j*bw+i)
            edge = min(1, min(i,bw-1-i)/14)
            fore = 3*((j*h//bh)*w+(w-1 if i < bw//2 else 0))
            for n in range(3):
                bank[k+n] = min(255,round(rgb[fore+n]*(1-edge)+bank[k+n]*tint[n]*edge))
    panorama(c, bank, bw, bh, 550, 180, 0, 87, 1.16*h/bh, math.pi)


def hall(c, kind, width, felt, panel, metal):
    c.lights.append((0,132,0, *optics.WARM, 280))
    for side in (-1, 1):
        c.lights.append((side*81,83,-148, *[optics.WARM,optics.WARM,optics.COOL][kind], 198))
    def pavement(x, h, z):
        ix, iz = math.floor(x/24), math.floor(z/24)
        if kind == 0:
            field = (116, 99, 75) if (ix+iz)%2 else (79, 75, 62)
        elif kind == 1:
            field = (82, 69, 64) if iz%2 else (98, 79, 68)
        else:
            field = (104, 126, 112) if (ix+iz)%2 else (68, 88, 84)
        # Contact shadows keep the rail, chairs and columns grounded as the eye moves.
        rx, rz = (100, 66) if kind == 2 else (161, 88)
        shade_factor = 1 - .39*math.exp(-((x/rx)**4 + (z/rz)**4))
        shade_factor -= .20*math.exp(-(x/22)**2) * math.exp(-((abs(z)-138)/17)**2)
        return shade(field, shade_factor*c.rng.uniform(.93, 1.04))
    c.tile((-width, 0, SOUTH), (width*2, 0, 0), (0, 0, NORTH-SOUTH), 4.5, pavement,
           optics.WALNUT if kind==1 else optics.TILE)
    for z in range(-240, NORTH, 24):
        c.rod((-width,.45,z),(width,.45,z),.23,shade(panel,.36))
    for x in range(-192,193,24):
        c.rod((x,.45,SOUTH),(x,.45,NORTH),.23,shade(panel,.36))
    for side in (-1,1):
        for x in (48,53,94,99):
            c.rod((side*x,.65,SOUTH),(side*x,.65,NORTH),.35,metal)
        for z in range(-240,NORTH,24):
            curve(c,[(side*(74+x),.8,z+y) for x,y in [(-14,0),(0,-11),(14,0),(0,11),(-14,0)]],
                  .38,metal)
            c.dot((side*74,.9,z),(3,.16,3),shade(felt,.75),material=optics.ENAMEL)
    c.tile((-width, CEILING, SOUTH), (width*2, 0, 0), (0, 0, NORTH-SOUTH), 6,
           lambda x,h,z: shade(panel, .63+.25*math.cos(x*.031)*math.sin(z*.057)),
           optics.WALNUT, (0,-1,0))
    # A stained-glass oculus with lapis and enamel in a different palette per room.
    for r in (39,65,71,95):
        circlet(c,0,154,0,r,r,.85,metal,count=88)
    for j in range(24):
        a = j*math.pi/12
        b = a+math.pi/12
        c.rod((0,154,0),(95*math.cos(a),154,95*math.sin(a)),.56,metal)
        for i in range(18):
            r = 4+i*5
            dye = (metal if 64 < r < 72 else (felt if j%2 else (48,93,131)))
            for k in range(4):
                v = a+(b-a)*(k+.5)/4
                c.dot((r*math.cos(v),155,r*math.sin(v)),(min(4,r*.05),.45,3),
                      shade(dye,.95+.26*math.sin(.103*r)),material=optics.LIGHT)
        c.rod((94*math.cos(a),154,94*math.sin(a)),(94*math.cos(a),145,94*math.sin(a)),.45,metal)
        pendant(c,94*math.cos(a),142,94*math.sin(a),1.65,kind==2)
    vista(c, kind)
    # A freestanding pavilion reads as part of the gaming floor from every aisle.
    # Leave its perimeter open at eye level for the approach and retreat on foot.
    for side in (-1, 1):
        x = side*(width-4)
        for z in (-220, -77, 74, 205):
            c.tube((x, 1, z), (x, 143, z), 3.4, shade(panel, .78), optics.WALNUT)
            for dx in (-3, 3):
                c.rod((x+dx, 9, z), (x+dx, 136, z), .85, metal)
            for h, r in ((3,7), (10,5), (132,6), (142,8)):
                c.dot((x,h,z),(r,1.4,r),metal)
            curve(c, [(x,122,z), (x-side*5,136,z), (x-side*19,145,z),
                      (x-side*32,149,z)], 1.4, metal)
            if z in (-77, 205):
                lamp(c, x-side*7, 111, z, kind==2)
        c.rod((x, 144, SOUTH), (x, 144, NORTH), 2, metal)
    # The pietra-dura compass marks the promenade side of the floor.
    for side in (-1,1):
        for i in range(5):
            z = SOUTH+18+i*13
            curve(c, [(side*10,1.7,z), (side*15,1.7,z+5),
                      (side*10,1.7,z+9)], .62, metal)
    for x in (-width+10, -width/2, 0, width/2, width-10):
        c.rod((x, 157, SOUTH), (x, 157, NORTH), 2.7, metal)
    for z in (-200,-78,56,170):
        c.rod((-width, 151, z), (width, 151, z), 2.3, shade(panel,.75))
        for dz in (-2,2):
            c.rod((-width, 149, z+dz), (width,149,z+dz), .46, metal)
        # Pierced arch and scallops frame the view beyond the balcony.
        for sign in (-1,1):
            for r, stroke in ((0,1.12), (6,.6)):
                curve(c, [(sign*(width-7-t*3), 68+r+72*math.sqrt(1-(1-t/36)**2),z)
                          for t in range(37)], stroke, metal)
            for dx in range(14,97,9):
                h = 74+72*math.sqrt(1-(1-dx/108)**2)
                u = sign*(width-7-dx)
                c.rod((u,h,z),(u,149,z),.37,metal)
                pendant(c,u,h-8,z,1.3,kind==2)


def chair(c, side, z, felt, metal):
    """Turned walnut, brass nails, cabriole legs and a tufted velvet back."""
    oak, dark = (113,55,32), (43,22,20)
    for sign in (-1,1):
        x = sign*11
        for dz in (-7,7):
            c.foot(x+sign,.50,z+dz+side,1.8,1.8)
            points = [(x+sign*dx,h,z+dz+side*dd) for h,dx,dd in
                      [(0,1,1),(2,.6,0),(6,-.5,-.6),(9,-.6,0),(13,0,0)]]
            for a,b in zip(points,points[1:]):
                c.tube(a,b,1.01,oak,optics.WALNUT)
            curve(c,[(u+sign*.72,h,v+side*.55) for u,h,v in points],.17,metal)
            for h in (1.3,9,11):
                c.dot((x,h,z+dz),(1.42,.45,1.42),metal)
        c.rod((x,10,z+side*7),(x,25,z+side*13),1.22,dark)
        c.rod((x+.75,10,z+side*7),(x+.75,25,z+side*13),.31,metal)
        c.rod((x,4,z-7),(x,4,z+7),.49,oak)
    c.tile((-13,14,z-9),(26,0,0),(0,0,18),.74,shade(felt,1.17),optics.VELVET)
    for h,stroke,dye in ((12,.95,oak),(13,.22,metal),(14,.63,felt),(14.6,.14,metal)):
        curve(c,[(x,h,z+dz) for x,dz in [(-13,-9),(13,-9),(13,9),(-13,9),(-13,-9)]],stroke,dye)

    def back(x,h,lift=0):
        return (x,h,z+side*(14+.135*(h-26)-.012*x*x+lift))

    # Tiny diamonds of light between the buttons. Each cushion has a
    # shallow physical relief with a normal for moving specular highlights.
    for j in range(80):
        h = 20+(j+.5)*.2
        for i in range(116):
            x = (i-57.5)*.2
            if h > 34+2*math.cos(x*.18):
                continue
            u, v = (x+h-27)*math.pi/6, (x-h+27)*math.pi/6
            lift = abs(math.sin(u)*math.sin(v))
            color = shade(felt, (.46+.99*math.sqrt(lift))*(1-.08*math.cos(3*x)))
            c.dot(back(x,h,lift*.7), (.15,.15,.11), color, material=optics.VELVET,
                  normal=(x*.02-.23*math.sin(u+v),.16*math.sin(u-v),side))
    for j in range(-2,3):
        for x in range(-12+(j%2)*3,11,6):
            if abs(x)>10:
                continue
            h = 27+3*j
            c.dot(back(x,h,.51),(.39,.39,.21),dark)
            c.dot(back(x,h,.78),(.24,.24,.19),metal,material=optics.GOLD)
            c.dot(back(x-.04,h+.08,.91),(.086,.086,.12),CREAM,material=optics.LIGHT)
            for k in (-1,1):
                for p in range(1,5):
                    u,v = x+side*p*.67,h+k*p*.67
                    if not 20 < v < 34 or abs(u)>11:
                        continue
                    c.rod(back(u,v,.32),back(u+.29*side,v+.29*k,.32),.044,
                          shade(felt,1.56),optics.LINEN,pitch=.22)
    for side_x in (-1,1):
        for j in range(4):
            h = 19.55+j*4.27
            x = 11.72*side_x
            c.tube(back(x,h),back(x,h+4.27),.84,oak,optics.WALNUT,18)
            c.rod(back(x,h,.88),back(x,h+4.27,.88),.073,metal,pitch=.54)
            for delta in (-.54,.54):
                c.rod(back(x+delta,h,.91),back(x+delta,h+4.27,.91),.081,dark,pitch=.55)
        for h in (19,20,31,35,36):
            circlet(c,*back(side_x*11.72,h),1.11,1.11,.13,metal,count=20)
        c.tube(back(x,35.6),back(x,37.77),.7,metal,optics.GOLD)
        c.dot(back(x,37.62),(.67,.84,.67),metal)
        c.dot(back(x,38.4),(.33,.4,.33),CREAM)
    for lift,thickness,dye in ((0,.84,dark),(.62,.32,oak),(.7,.14,metal)):
        curve(c,[back(x*.5,34.3+2*math.cos(x*.09),lift) for x in range(-24,25)],thickness,dye)
        curve(c,[back(x*.5,19.65,lift) for x in range(-24,25)],thickness,dye)
    for i in range(-9,10):
        c.dot(back(i*1.13,20.65,.72),(.23,.23,.23),metal)
    for dx in (-1,1):
        curve(c,[back(dx*(1.3+.19*t)*math.sin(t*.32),36.5+.21*t,.58) for t in range(14)],
              .18,metal)
    c.dot(back(0,37.2,.6),(.8,1.6,.6),metal)


def stakes(c, z, side):
    """Enamel chips with inlaid edge stripes and a pair of ivory cards."""
    for col, dye in enumerate(((188,45,44), (235,207,145), (44,88,149))):
        x = -25+col*9
        n = (3,2,5)[col]
        for j in range(n):
            h = 27+j*1.06
            for i in range(36):
                a = math.tau*(i+j*.75)/36
                tint = (CREAM if col != 1 else (42,67,84)) if i%6 < 2 else dye
                c.dot((x+3*math.cos(a),h,z+3*math.sin(a)), (.37,.49,.37),tint,
                      material=optics.ENAMEL, normal=(math.cos(a),0,math.sin(a)))
            circlet(c,x,h+.48,z,3,3,.12,shade(dye,.6),optics.ENAMEL,24)
        c.dot((x,h+.39,z),(1.9,.24,1.9),dye)
        circlet(c,x,h+.6,z,2.3,2.3,.16,CREAM,count=24)
        c.dot((x,h+.65,z),(.74,.08,.74),CREAM)
    for n, (x,z0) in enumerate(((13,z-5),(20,z-4))):
        ink = ((184,33,42), (28,38,44))[n]
        c.tile((x,27.1,z0),(6.5,0,0),(0,0,9.3),.49,CREAM,optics.LINEN)
        for a in (-1,1):
            c.rod((x+3.25+a*3,27.25,z0+.24),(x+3.25+a*3,27.25,z0+9),.1,ink)
        for i in range(9):
            w = (5-abs(4-i))*.27
            c.rod((x+3.25-w,27.31,z0+2.6+i*.48),(x+3.25+w,27.31,z0+2.6+i*.48),.22,ink)
        c.dot((x+1.1,27.33,z0+(8.1 if side==1 else 1.1)),(.41,.11,.67),ink)


def footrail(c, rx, rz, wood, metal):
    """Turned pedestals, dark flutes and an oval brass rail between them."""
    dark = shade(wood,.53)
    a,b = .67*rx,.54*rz
    for x in (-a,a):
        for z in (-b,b):
            c.foot(x,.65,z,8,7,.81)
            c.tube((x, 1, z), (x, 24, z), 4.4, wood, optics.WALNUT, 24)
            for side in range(16):
                t = side*math.pi/8
                normal = (math.cos(t),0,math.sin(t))
                u,v = x+4.4*normal[0],z+4.4*normal[2]
                c.rod((u,6,v),(u,17,v),.37,dark,optics.WALNUT,normal,pitch=1.33)
            for h,r,w,dye in ((1.6,6,1.3,wood), (2.2,6.4,.51,metal), (3.4,5.3,.97,wood),
                              (5.1,5,.37,metal), (15.6,4.6,.26,metal), (17,5.7,1.32,wood),
                              (19,6.8,.54,metal), (20.5,7.2,1.18,wood)):
                circlet(c,x,h,z,r,r,w,dye,optics.GOLD if dye == metal else optics.WALNUT,28)
            c.tube((x,19,z), (x,24,z), 7, wood, optics.WALNUT, 26)
    def point(t):
        return a*math.sqrt(2)*math.cos(t), 5, b*math.sqrt(2)*math.sin(t)

    for i in range(120):
        start,stop = point(i*math.tau/120),point((i+1)*math.tau/120)
        c.tube(start,stop,.96,metal,optics.GOLD,10)
        c.dot((start[0],.59,start[2]),(3.66,.05,3.66),(13,9,14),.19,material=optics.LIGHT)


def chairs_and_felt(c, kind, felt, metal):
    rx, rz = (91, 61) if kind==2 else (148, 81)
    wood = (73, 44, 31)
    footrail(c,rx,rz,wood,metal)
    for z in range(-rz, rz+1):
        for x in range(-rx, rx+1):
            r = (x/rx)**2+(z/rz)**2
            if r <= 1:
                light = .88 + .20*math.exp(-((x+rx*.32)/(rx*.6))**2 - ((z+12)/rz)**2)
                color = wood if r > .9 else shade(felt, light*c.rng.uniform(.94, 1.05))
                c.dot((x, 26, z), (.71, .16, .71), color, material=optics.WALNUT if r>.9 else optics.VELVET)
    # Dark walnut between the bright beads gives the near rail a defined lip.
    for i in range(1152):
        a = i*math.tau/1152
        x, z = rx*math.cos(a), rz*math.sin(a)
        for j in range(18):
            h = 18+j*.5
            grain = .9 + .14*math.sin(i*.27+h*.8) + .12*math.cos(a+.7)
            c.dot((x,h,z),(.18,.36,.59),shade(wood,grain),quat=yaw(a),
                  material=optics.WALNUT,normal=(math.cos(a),0,math.sin(a)))
        if i%24 == 0:
            for shift,rx0,ry,dye in ((.35,1.08,1.57,metal),(.59,.84,1.14,wood),
                                      (.8,.45,.73,metal),(1.1,.14,.23,CREAM)):
                c.dot((x+shift*math.cos(a),22,z+shift*math.sin(a)), (rx0,ry,.14),
                      dye,quat=yaw(a+math.pi/2))
        if i%6 == 0:
            c.dot((x*1.008,24.26,z*1.014),(.27,.28,.27),metal)
    for h, radius, color in ((18,.36,metal),(19,.16,metal),(19.5,.13,metal),(24.9,.21,metal),
                              (25.5,.48,wood),(26.5,.32,metal)):
        ring(c, 0, h, 0, rx, rz, radius, color)
    for scale in (.86,.88):
        ring(c, 0, 26.6, 0, rx*scale, rz*scale, .34, metal)
    for side in (-1,1):
        for x in range(-rx+19,rx-18,11):
            z = side*rz*math.sqrt(1-(x/rx)**2)
            c.dot((x,27.4,z),(1.15,.65,1.15),CREAM)
    # Each felt has its own embroidered device and three marked betting boxes.
    for x in (-36,0,36):
        curve(c,[(x-10,27.6,-31),(x+10,27.6,-31),(x+10,27.6,-18),
                 (x-10,27.6,-18),(x-10,27.6,-31)], .55, metal)
    if kind==0:
        curve(c,[(x,27.8,z) for x,z in [(-17,-4),(-20,9),(-9,2),(0,15),(9,2),(20,9),(17,-4),(-17,-4)]],
              .9,metal)
    elif kind==1:
        for i in range(5):
            x=-24+12*i
            c.tile((x,27.6,-4),(6,0,0),(0,0,9),1.4,(CREAM,(76,147,161))[i%2])
    else:
        for i in range(7):
            a=i*math.tau/7
            c.dot((7*math.cos(a),27.7,7*math.sin(a)), (3.4,.75,3.4), (234,182,173))
        c.dot((0,27.9,0),(3,.7,3),CREAM)
    # Mark both playable seats and furnish the real rail where the hand begins.
    for side, z in ((-1, -132), (1, 144)):
        chair(c,side,z,felt,metal)
        stakes(c,side*(rz-18),side)


def crown(c, metal):
    # Masonry courses are staggered over real cylindrical walls. Corbels
    # carry crenellations and each slit window has a recessed lantern.
    stone = (144, 111, 76)
    for x in (-145,145):
        for z in (85,196):
            def tower(a, h, r=15):
                return x+r*math.cos(a), h, z+r*math.sin(a)
            for course in range(16):
                h = 3+course*6
                for block in range(16):
                    start = (block+(course%2)*.5)*math.pi/8
                    dye = shade(stone, c.rng.uniform(.77,1.12))
                    for i in range(6):
                        a = start+(i+.5)*math.pi/48
                        n = (math.cos(a),0,math.sin(a))
                        for dy in range(6):
                            fleck = .68 if dy==0 else 1.15 if dy==5 else 1
                            if i == 0:
                                fleck *= .71
                            c.dot(tower(a,h+dy),(.28,.7,.72),
                                  shade(dye, fleck*(.91-.18*math.sin(a+1.1))),
                                  quat=yaw(a), material=optics.TILE, normal=n)
                    c.rod(tower(start,h),tower(start,h+5),.25,shade(stone,.52))
                circlet(c,x,h-.1,z,15.19,15.19,.22,shade(stone,.52),optics.TILE)
            for h in (9,37,73,98,102):
                circlet(c,x,h,z,15.58,15.58,.81,shade(stone,.72),optics.TILE)
                circlet(c,x,h+.74,z,16,16,.32,metal)
            for i in range(12):
                a = i*math.pi/6
                n = (math.cos(a),0,math.sin(a))
                for u in (-1,0,1):
                    t = a+u*.069
                    c.rod(tower(t,91,15),tower(t,101,17.4),.68,stone,optics.TILE,n)
                for j in range(-4,5):
                    t = a+j*.037
                    for h in range(102,111):
                        dye = shade(stone, 1.34 if h==110 else .63 if j==-4 else .87)
                        c.dot(tower(t,h,17),(.93,.65,.51),dye,quat=yaw(t),
                              material=optics.TILE,normal=n)
            for h in (101,103):
                circlet(c,x,h,z,17.6,17.6,.91,metal)
            for u in (-.82,0,.82):
                base = u-math.pi/2
                dye = (252,179,65)
                for j in range(-5,6):
                    a = base+.037*j
                    roof = 72+math.sqrt(25-j*j)*.8
                    c.rod(tower(a,54,15.47),tower(a,roof,15.47),.53,(30,21,23),pitch=.85)
                    if 0<abs(j)<4:
                        c.rod(tower(a,56,15.97),tower(a,roof-1,15.97),.38,dye,optics.LIGHT,pitch=.83)
                    c.dot(tower(a,roof,16.2),(.63,.78,.64),metal)
                for k in (-1,1):
                    a = base+k*.19
                    c.rod(tower(a,53,16),tower(a,73,16),.45,metal)
                for h in (54,64,70):
                    curve(c,[tower(base+i*.04,h,16.4) for i in range(-5,6)],.33,IRON)
                c.dot(tower(base,65,17),(4,8,3),dye,.1,material=optics.LIGHT)
    pts = [(-30,120),(-32,138),(-17,127),(0,146),(17,127),(32,138),(30,120),(-30,120)]
    for dy,r,dye in ((0,1.62,BRASS),(-2,.51,GILT),(2,.52,CREAM)):
        curve(c, [(x,h+dy,NORTH-7) for x,h in pts],r,dye)
    for x,h in pts[1:6:2]:
        pendant(c,x,h+4,NORTH-7,2.36)
    for i in range(-4,5):
        c.dot((i*6,123,NORTH-9),(1.12,1.3,1.06),CREAM if i%2 else GLASS)
    for x in (-61, 61):
        c.rod((x, 158, 50), (x, 116, 50), 1.3, metal)
        lamp(c, x, 109, 50, False)


def signals(c, metal):
    for x in (-155, 155):
        for dx in (-9, 9):
            c.tube((x+dx, 0, 190), (x+dx, 151, 190), 2.33, IRON, optics.IRON)
            c.rod((x+dx,0,187.6),(x+dx,151,187.6),.45,metal)
        for h in range(10,132,18):
            for sign in (-1,1):
                a,b = (x+9*sign,h,190),(x-9*sign,h+18,190)
                c.tube(a,b,.91,metal,optics.GOLD,8)
                c.dot((a[0],h,187),(.76,.76,.53),GILT)
            c.rod((x-9,h,190),(x+9,h,190),.8,metal)
        # A distant semaphore boom with a weighted winch, cable and lamp.
        c.tube((x,120,190), (x*.38,145,178),2.32,IRON,optics.IRON)
        c.rod((x,151,190),(x*.38,145,178),.36,metal)
        c.rod((x,94,190),(x*.42,142,178),.65,metal)
        c.rod((x*.38,145,178), (x*.38,91,178), .31, CREAM)
        lamp(c,x*.38,84,178,False,light=False)
        for r in (8,10):
            curve(c,[(x+r*math.cos(i*math.pi/22),58+r*math.sin(i*math.pi/22),186)
                     for i in range(45)],.7,metal)
        for i in range(8):
            a = i*math.pi/4
            c.rod((x,58,186),(x+9*math.cos(a),58+9*math.sin(a),186),.51,metal)
    for i in range(9):
        x = -115+i*29
        h = 109+16*(x/115)**2
        c.rod((x,h,163), (x+29,109+16*((x+29)/115)**2,163), .9, metal)
        for j in range(20):
            col = ((172,49,50), (236,181,93), (62,117,142))[i%3]
            z = 163+1.28*math.sin(.38*j+i)
            c.rod((x+j*.6,h-1,z),(x+j*.6,h-1-(20-j)*.86,z),.41,
                  shade(col,.87+.14*math.sin(.38*j+i)),optics.LINEN,pitch=.93)
        c.rod((x,h-1,162),(x,h-18,162),.28,CREAM)
    for x in (-68,-34,0,34,68):
        c.rod((x,150,37), (x,116,37), .9, metal)
        lamp(c, x, 108, 37, False)


def magnolia(c, x, h, z, radius):
    """Open petals curve back from a ring of gold stamens."""
    tint = blend((239,154,159), CREAM, c.rng.random())
    phase = c.rng.uniform(0,math.tau)
    for i in range(9):
        angle = i*math.tau/9+phase
        dx, dz = math.sin(angle), math.cos(angle)
        length = radius*(.7 if i%2 else 1)
        tip = (x+dx*length, h+radius*.71, z+dz*length)
        knee = (x+dx*length*.57, h+radius*.16, z+dz*length*.57)
        c.rod((x,h,z),knee,length*.20,shade(tint,.76),optics.LINEN)
        c.rod(knee,tip,length*.20,tint,optics.LINEN,pitch=.56)
        c.dot((x+dx*.69,h+radius*.48,z+dz*.69),(.17,.52,.17),
              GILT,material=optics.LIGHT)


def garden(c, metal):
    for side in (-1, 1):
        # Fine greenhouse ribs catch the moon above the open magnolia walk.
        for z in (-95,60,184):
            curve(c,[(side*(183-96*math.sin(i*math.pi/40)),97+60*math.sin(i*math.pi/40),z)
                     for i in range(21)],.73,metal)
    for side in (-1,1):
        for z in (-150,-30,91,177):
            x = side*(146+c.rng.uniform(-7,7))
            # Fluted stone urn with bronze rim.
            for i in range(44):
                a = i*math.tau/44
                dx,dz = math.cos(a),math.sin(a)
                curve(c,[(x+r*dx,h,z+r*dz) for h,r in ((2,10),(4,7),(14,14),(21,16))],
                      1.47,shade((99,74,50),1.18 if i%2 else .72),optics.TILE,(dx,0,dz))
            for h,r in ((2,11),(5,9),(17,15),(21,17)):
                circlet(c,x,h,z,r,r,.76,metal)
            c.dot((x,19,z), (11,2.5,11), (47,32,25))
            for i in range(8):
                a = math.tau*i/8+c.rng.random()*.3
                end = (x+19*math.cos(a), c.rng.uniform(63,95), z+19*math.sin(a))
                bend = (x+6*math.cos(a), 47, z+6*math.sin(a))
                bark = (82,58,40)
                c.tube((x,17,z),bend,1.8,bark,optics.WALNUT,8)
                c.tube(bend,end,1.08,bark,optics.WALNUT,8)
                for j in range(18):
                    px=end[0]+c.rng.gauss(0,7)
                    py=end[1]+c.rng.gauss(0,6)
                    pz=end[2]+c.rng.gauss(0,7)
                    c.rod(end,(px,py,pz),.36,bark,optics.WALNUT)
                    for leaf in range(4):
                        t = a+math.pi*leaf/2+c.rng.uniform(-.32,.32)
                        dx,dz = math.sin(t),math.cos(t)
                        length = c.rng.uniform(3,7)
                        rise = c.rng.uniform(-2.3,3.7)
                        tip = (px+dx*length,py+rise,pz+dz*length)
                        dye = shade((43,97,62),c.rng.uniform(.6,1.37))
                        for k in (-1,1):
                            mid = (px+dx*length*.5+k*dz*.56,py+rise*.5+.44,
                                   pz+dz*length*.5-k*dx*.56)
                            curve(c,[(px,py,pz),mid,tip],.57,shade(dye,1+.19*k),optics.VELVET)
                        c.rod((px,py+.48,pz),tip,.15,shade(dye,1.54))
                    if j%5==0:
                        magnolia(c,px,py+1.3,pz,c.rng.uniform(2.1,4.2))
    for x in (-70,0,70):
        c.rod((x,155,80), (x,114,80), .8, metal)
        lamp(c,x,107,80,True)


if __name__ == "__main__":
    for k, (name, width, felt, panel, metal) in enumerate(ROOMS):
        cloud = Cloud(1878+k)
        hall(cloud, k, width, felt, panel, metal)
        chairs_and_felt(cloud, k, felt, metal)
        (crown, signals, garden)[k](cloud, metal)
        cloud.write(name)
