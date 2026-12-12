"""Carve three walkable table worlds in the same local coordinates as the browser doors."""
import math
import subprocess

from carve import Cloud, HERE, OUT, GILT, CREAM, blend, curve, lamp, shade


ROOMS = [
    ("crown-keep", 232, (28, 99, 70), (110, 72, 51), (212, 164, 91)),
    ("signal-yard", 232, (130, 43, 49), (60, 76, 91), (196, 152, 99)),
    ("winter-garden", 188, (43, 100, 98), (44, 82, 77), (191, 170, 147)),
]
SOUTH, NORTH, CEILING = -264, 228, 164


def ring(c, x, h, z, rx, rz, thickness, color):
    curve(c, [(x + rx * math.cos(i*math.tau/80), h, z + rz * math.sin(i*math.tau/80))
              for i in range(81)], thickness, color)


def mural(c, path, width, height, bottom, z):
    w, h = 208, 94
    rgb = subprocess.check_output(["magick", str(path), "-resize", f"{w}x{h}^",
                                   "-gravity", "center", "-extent", f"{w}x{h}", "-depth", "8", "rgb:-"])
    for j in range(h):
        for i in range(w):
            p = 3 * (j*w+i)
            c.dot(((i+.5-w/2)*width/w, bottom+(h-j-.5)*height/h, z),
                  (.85*width/w, .85*height/h, .8), rgb[p:p+3])


def doorway(c, width, panel, metal):
    for side in (-1, 1):
        x = -width if side < 0 else 54
        c.tile((x, 0, SOUTH), (width-54, 0, 0), (0, CEILING, 0), 6, panel)
        c.rod((54*side, 0, SOUTH), (54*side, 70, SOUTH), 3, metal)
        for h in (7, 15, 61, 112):
            c.rod((side*58, h, SOUTH+2), (side*(width-2), h, SOUTH+2), 1.4, metal)
        lamp(c, side*69, 60, SOUTH+7, False)
    for x in range(-54, 54, 3):
        ceiling = 70 + 31*math.sqrt(max(0, 1-((x+1.5)/54)**2))
        c.tile((x, ceiling, SOUTH), (3, 0, 0), (0, CEILING-ceiling, 0), 4, panel)
    curve(c, [(54*math.cos(i*math.pi/48), 70+31*math.sin(i*math.pi/48), SOUTH)
              for i in range(49)], 3, metal)
    c.rod((-54, 1, SOUTH), (54, 1, SOUTH), 1.8, metal)


def hall(c, kind, width, felt, panel, metal):
    def pavement(x, h, z):
        ix, iz = math.floor(x/24), math.floor(z/24)
        if kind == 0:
            field = (116, 99, 75) if (ix+iz)%2 else (79, 75, 62)
        elif kind == 1:
            field = (82, 69, 64) if iz%2 else (98, 79, 68)
        else:
            field = (104, 126, 112) if (ix+iz)%2 else (68, 88, 84)
        return shade(field, c.rng.uniform(.86, 1.1))
    c.tile((-width, 0, SOUTH), (width*2, 0, 0), (0, 0, NORTH-SOUTH), 6, pavement)
    for x in (-48, 48):
        c.rod((x, 1, SOUTH), (x, 1, -150), 1.1, metal)
    c.tile((-width, CEILING, SOUTH), (width*2, 0, 0), (0, 0, NORTH-SOUTH), 9,
           lambda x,h,z: shade(panel, .75+.25*math.cos(x*.031)*math.sin(z*.057)))
    c.tile((-width, 0, NORTH), (width*2, 0, 0), (0, CEILING, 0), 4,
           lambda x,h,z: shade(panel, .85+.09*math.sin(x*.35+math.sin(h*.11))
                               +.12*math.cos(h*.045)+c.rng.uniform(-.07,.07)))
    for h, thickness in ((9,1.4),(17,1.1),(35,2.4),(143,2.5),(150,1.1)):
        c.rod((-width,h,NORTH-2),(width,h,NORTH-2),thickness,metal)
    # A recessed, gilt-framed painting spans the gallery behind the dealer.
    frame = (111,151,98)[kind]
    for side in (-1,1):
        for rim, radius, color in ((2,2.7,shade(panel,.55)),(5,1.7,metal),(8,.8,CREAM)):
            x=side*(frame+rim)
            c.rod((x,35-rim/3,NORTH-4), (x,141+rim/3,NORTH-4),radius,color)
    for h in (36,141):
        c.rod((-frame-5,h,NORTH-4),(frame+5,h,NORTH-4),2.2,metal)
    for x in range(-width+14,width-12,22):
        c.rod((x,17,NORTH-4),(x+11,27,NORTH-4),.9,metal)
        c.rod((x+11,27,NORTH-4),(x+22,17,NORTH-4),.9,metal)
    doorway(c, width, panel, metal)
    for side in (-1, 1):
        x = side*width
        def wall(x, h, z):
            if h < 42:
                return shade(panel, c.rng.uniform(.64, 1.0))
            if kind == 2:
                return blend((36, 70, 66), (101, 150, 133), .4+.3*math.cos(z*.058-h*.033))
            if kind == 0:
                joint = int((z+int(h/18)%2*15)/32)
                return shade(panel, .90+.14*math.sin(joint*7+int(h/18)*2))
            return shade(panel, 1+.17*math.sin(z*.21))
        c.tile((x, 0, SOUTH), (0, 0, NORTH-SOUTH), (0, CEILING, 0), 6, wall)
        for h in (6, 40, 46, 122):
            c.rod((x-side*2, h, SOUTH), (x-side*2, h, NORTH), 1.7, metal)
        for z in range(-224, 210, 74):
            x0 = side*(width-4)
            c.rod((x0, 0, z), (x0, 139, z), 4.6 if kind==0 else 2.6, metal)
            c.rod((x0, 136, z), (side*(width-45), 159, z), 2.6, metal)
            if kind == 2:
                c.rod((x0, 48, z), (x0, 117, z+68), 1.1, metal)
                c.rod((x0, 117, z), (x0, 48, z+68), 1.1, metal)
            if kind == 0:
                c.dot((x0, 133, z), (9, 3, 8), metal)
            if z % 148 == 72:
                lamp(c, side*(width-13), 65, z, kind==2)
    for x in (-width+10, -width/2, 0, width/2, width-10):
        c.rod((x, 157, SOUTH), (x, 157, NORTH), 2.7, metal)
    for z in (-200,-78,56,170):
        c.rod((-width, 151, z), (width, 151, z), 2.8, metal)


def chairs_and_felt(c, kind, felt, metal):
    rx, rz = (91, 61) if kind==2 else (148, 81)
    wood = (73, 44, 31)
    for x in (-rx*.67, rx*.67):
        for z in (-rz*.54, rz*.54):
            c.rod((x, 2, z), (x*.95, 25, z*.96), 4.8, wood)
            c.dot((x, 3, z), (6, 3, 6), metal)
    for z in range(-rz, rz+1, 2):
        for x in range(-rx, rx+1, 2):
            r = (x/rx)**2+(z/rz)**2
            if r <= 1:
                color = wood if r > .9 else shade(felt, c.rng.uniform(.85, 1.13))
                c.dot((x, 26, z), (1.65, 1.4, 1.65), color)
    for h in (21, 24, 27):
        ring(c, 0, h, 0, rx, rz, 2.5, wood if h==24 else metal)
    ring(c, 0, 27, 0, rx*.86, rz*.86, .8, metal)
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
        for x in (-11, 11):
            for dz in (-8, 8):
                c.rod((x, 1, z+dz), (x, 14, z+dz), 1.7, metal)
            c.rod((x, 10, z+side*9), (x, 33, z+side*15), 2.0, metal)
        c.tile((-13,14,z-9),(26,0,0),(0,0,18),2,shade(felt,1.25))
        c.tile((-12,21,z+side*14),(24,0,0),(0,14,0),1.7,
               lambda x,h,s: shade(felt, 1.1+.13*math.sin(x*.75)*math.cos(h*.7)))
        for x in (-12,12):
            c.rod((x,20,z+side*14),(x,35,z+side*14),1.25,wood)
        for h in (20,35):
            c.rod((-13,h,z+side*14),(13,h,z+side*14),1.25,metal)
        for x in (-7,0,7):
            c.dot((x,28,z+side*15),(1,1,.65),metal)
        for col in range(3):
            x, along = -25+col*11, side*(rz-18)
            for j in range(2+col):
                c.dot((x, 28+j*1.15, along), (3,.7,3), ((185,67,54),CREAM,(51,81,110))[col])
        for x in (14, 21):
            c.tile((x, 28, side*(rz-18)), (5,0,0), (0,0,7), 1.5, CREAM)
            c.dot((x+1.3, 28.8, side*(rz-18)+1.5), (.65,.42,.7), (114,45,44))


def crown(c, metal):
    # Twin crenellated towers frame the original riverboat painting.
    mural(c, OUT.parent/"art/river-packet.webp", 221, 101, 40, NORTH-2)
    for x in (-145,145):
        for z in (85, 196):
            for h in range(3, 100, 6):
                for i in range(26):
                    a=(i+(h//6%2)*.5)*math.tau/26
                    c.dot((x+15*math.cos(a), h, z+15*math.sin(a)), (2.4,3.9,2.4),
                          shade((153,124+h//7,90), .85+.23*math.cos(a-.5)+c.rng.uniform(-.08,.08)))
            ring(c, x, 102, z, 18, 18, 3.8, metal)
            c.tile((x-2.5,54,z-15.4),(5,0,0),(0,20,0),1.6,(43,38,35))
            for i in range(8):
                a = i*math.tau/8
                c.dot((x+16*math.cos(a), 109, z+16*math.sin(a)), (4,6,4), metal)
    pts = [(-30,120),(-32,138),(-17,127),(0,146),(17,127),(32,138),(30,120),(-30,120)]
    curve(c, [(x,h,NORTH-7) for x,h in pts], 2.3, GILT)
    for x in (-61, 61):
        c.rod((x, 158, 50), (x, 116, 50), 1.3, metal)
        lamp(c, x, 109, 50, False)


def signals(c, metal):
    mural(c, HERE/"river.webp", 301, 104, 38, NORTH-2)
    for x in (-155, 155):
        for dx in (-9, 9):
            c.rod((x+dx, 0, 190), (x+dx, 151, 190), 3, metal)
        for h in range(10,132,18):
            c.rod((x-9,h,190), (x+9,h+18,190), 1.7, metal)
            c.rod((x+9,h,190), (x-9,h+18,190), 1.7, metal)
        c.rod((x,120,190), (x*.38,145,178), 3.3, metal)
        c.rod((x*.38,145,178), (x*.38,91,178), .9, CREAM)
    for i in range(9):
        x = -115+i*29
        h = 109+16*(x/115)**2
        c.rod((x,h,163), (x+29,109+16*((x+29)/115)**2,163), .9, metal)
        for j in range(11):
            col = ((172,49,50), (236,181,93), (62,117,142))[i%3]
            c.rod((x+j, h-1, 163), (x+j, h-1-(11-j)*1.6, 163), 1.1, col)
    for x in (-68,-34,0,34,68):
        c.rod((x,150,37), (x,116,37), .9, metal)
        lamp(c, x, 108, 37, False)


def garden(c, metal):
    mural(c, OUT.parent/"art/widows-table.webp", 195, 99, 38, NORTH-2)
    for x in (-103, 103):
        c.rod((x,33,NORTH-5), (x,142,NORTH-5), 2.5, metal)
    for side in (-1,1):
        for z in (-150,-30,91,177):
            x = side*(146+c.rng.uniform(-7,7))
            for h,r in ((3,11),(12,14),(21,17)):
                c.dot((x,h,z), (r,5,r), (112,77,58))
            for i in range(8):
                a = math.tau*i/8+c.rng.random()*.3
                end = (x+19*math.cos(a), c.rng.uniform(63,95), z+19*math.sin(a))
                bend = (x+6*math.cos(a), 47, z+6*math.sin(a))
                curve(c, [(x,17,z),bend,end], 1.4, (87,67,44))
                for j in range(14):
                    px=end[0]+c.rng.gauss(0,6)
                    py=end[1]+c.rng.gauss(0,5)
                    pz=end[2]+c.rng.gauss(0,6)
                    c.dot((px,py,pz), (3.5,1.9,2.9), shade((62,112,75),c.rng.uniform(.7,1.2)))
                    if j%4==0:
                        c.dot((px,py+2.2,pz), (2.5,1.9,2.6), blend((208,146,151), CREAM, c.rng.random()))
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
