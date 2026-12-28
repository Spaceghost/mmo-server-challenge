"""Magnolias for the Heron Conservatory. Only plant in raised, solid sectors."""
import math

import optics
from carve import BRASS, GILT, CREAM, PEWTER, IRON, blend, curve, shade
from tables import magnolia

BARK = (89, 53, 33)
MOSS = (45, 78, 47)
MINT = (67, 147, 103)
CERAMIC = (25, 64, 67)


def leaf(c, root, bearing, length, rise, dye):
    """Two lobes, a tapered point and a central vein. Pitch around local Z
    before yaw so the short axis and the surface normal tilt together.
    """
    x, y, z = root
    dx, dz = math.cos(bearing), math.sin(bearing)
    az = math.remainder(bearing, math.tau) / 2
    for i, (t, bend, width) in enumerate(((.23, .19, .15), (.58, .03, .2), (.86, -.28, .098))):
        slope = math.atan2(rise, length) + bend
        h = math.sin(slope / 2)
        quat = (math.sin(az) * h, math.sin(az) * math.cos(slope / 2), math.cos(az) * h)
        normal = (-math.sin(slope)*dx, math.cos(slope), -math.sin(slope)*dz)
        mid = (x+dx*length*t, y+rise*t+length*.31*t*(1-t), z+dz*length*t)
        c.dot(mid, (.245*length, .034*length, width*length), shade(dye, .76+.2*i),
              quat=quat, material=optics.VELVET, normal=normal)
    curve(c, [root, (x+dx*length*.5, y+rise*.5+length*.13, z+dz*length*.5),
              (x+dx*length, y+rise, z+dz*length)], length*.019, shade(dye, 1.6), optics.VELVET)


def tree(c, x, z, side, seed):
    """Fork each trunk twice. Spread the crowns away from the hanging lantern."""
    foot = x, 33, z
    elbow = x-side*9, 63, z+8
    fork = x+side*6, 84, z+2
    c.foot(x, 33, z, 13, 12)
    for j in range(8):
        a = j * math.pi/4
        dx, dz = math.cos(a), math.sin(a)
        c.rod((x+17*dx, 34, z+17*dz), (x+6*dx, 42, z+6*dz), 3, BARK, optics.WALNUT)
    for a, b, radius in ((foot, elbow, 8), (elbow, fork, 5.5)):
        c.tube(a, b, radius, BARK, optics.WALNUT, 13)
    for i in range(7):
        t = seed+i*2.4
        w = 24 if i > 3 else 18
        dx, dz = math.cos(t)*w, math.sin(t)*w
        base = elbow if i < 2 else fork
        knee = (x+dx, base[1]+14, z+dz)
        head = (x+dx*1.67, 100+9*i, z+dz*1.56)
        c.tube(base, knee, 3.4, BARK, optics.WALNUT, 7)
        c.tube(knee, head, 1.95, BARK, optics.WALNUT, 6)
        for j in range(8):
            a = j*math.tau/8+t
            bud = (head[0]+15*math.cos(a), head[1]+c.rng.uniform(-6, 15), head[2]+15*math.sin(a))
            c.rod(head, bud, .98, BARK, optics.WALNUT)
            for k in range(4):
                p = tuple(v+c.rng.uniform(-8, 8) for v in bud)
                c.rod(bud, p, .45, BARK, optics.WALNUT)
                for pos in range(4):
                    dye = blend(MOSS, MINT, c.rng.random())
                    leaf(c, p, a+pos*math.pi/2+c.rng.uniform(-.5, .5),
                         c.rng.uniform(6, 12), c.rng.uniform(-5, 7), shade(dye, .7+.08*i))
                if k == 0:
                    magnolia(c, *p, c.rng.uniform(4, 7.5))
                elif k == 1:
                    c.dot(p, (1.5, 2.6, 1.5), (237, 138, 145), material=optics.LINEN)


def case(c, x, z):
    """Dark faience panels and a brass cap on all four sides of the planter."""
    c.tile((x-112, 32.6, z-80), (224, 0, 0), (0, 0, 160), 4.8,
           lambda *_: shade((47, 41, 28), c.rng.uniform(.74, 1.22)), optics.OAK, (0, 1, 0))
    for dx, dz in ((1,0), (-1,0), (0,1), (0,-1)):
        extent, wide = (112, 80) if dx else (80, 112)
        def at(u, h, out=0):
            return (x+dx*(extent+out)+dz*u, h, z+dz*(extent+out)-dx*u)
        face = dx, 0, dz
        c.tile(at(-wide, 0, .5), (2*wide*dz, 0, -2*wide*dx), (0, 32, 0), 2.6,
               CERAMIC, optics.TILE, face)
        for h, radius, dye in ((2, 1.4, IRON), (5, .6, GILT), (26, .55, PEWTER), (31, 1.8, BRASS), (33, .67, GILT)):
            c.rod(at(-wide, h, 1), at(wide, h, 1), radius, dye, optics.GOLD, face)
        for u in range(16-wide, wide, 32):
            curve(c, [at(u+b, h, 1.3) for b, h in ((-14,16), (0,6), (14,16), (0,25), (-14,16))],
                  .53, BRASS, optics.GOLD, face)
            for s in (-1, 1):
                c.rod(at(u, 12, 1.9), at(u+s*6, 18, 1.9), .9, PEWTER, optics.SILVER, face)
            c.dot(at(u, 18, 2), (1.4, 2.6, 1.4), CREAM, material=optics.ENAMEL, normal=face)


def grove(c, x, z):
    case(c, x, z)
    for side in (-1, 1):
        tree(c, x+side*53, z-side*20, side, c.rng.random()*math.tau)
    for j in range(62):
        u, v = x+c.rng.uniform(-96, 96), z+c.rng.uniform(-66, 66)
        root = u, 33, v
        c.foot(u, 33.3, v, 8, 7)
        for k in range(11):
            bearing = j+k*2.4
            dx, dz = math.cos(bearing), math.sin(bearing)
            length = c.rng.uniform(8, 19)
            knee = (u+dx*length*.32, 47+k*1.43, v+dz*length*.32)
            dye = shade(blend(MOSS, MINT, c.rng.random()), .84+k*.035)
            c.rod(root, knee, 1.44, dye, optics.VELVET)
            leaf(c, knee, bearing, length, k*1.52-9, dye)
        if j % 3 == 0:
            for stem in range(3):
                tip = (u+stem*3, 57+c.rng.random()*13, v+stem*2)
                c.rod(root, tip, .4, MOSS, optics.VELVET)
                for i in range(4):
                    a = stem+i*2.4
                    leaf(c, tip, a, 4.6, 4+i, blend((229, 54, 31), GILT, i/4))
