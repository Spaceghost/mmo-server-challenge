"""Paired brass spandrels and gathered silk in the high saloon."""
import math

import optics
from carve import BRASS, GILT, CREAM, CEDAR, VELVET, PEWTER, curve, shade

WINE = (154, 32, 50)
EMERALD = (18, 101, 86)


def rosette(c, x, h, z, radius):
    """Twelve enamel petals cupped between raised gold rims, lit on both faces."""
    def point(a, r, depth=0):
        return x+math.cos(a)*r*radius, h+math.sin(a)*r*radius, z+depth
    for scale, gauge, color in ((1,2,BRASS), (.92,.65,GILT), (.22,.9,GILT)):
        curve(c, [point(k*math.tau/64, scale) for k in range(65)], gauge, color, optics.GOLD)
    for k in range(12):
        a = k*math.pi/6
        c.rod(point(a, .18), point(a, .95), .78, GILT, optics.GOLD)
        for i in (1, -1):
            t = a+math.pi/12
            curve(c, [point(t, .18), point(t+.13*i, .54), point(t, .89)], 1.34,
                  EMERALD, optics.ENAMEL)
            curve(c, [point(t, .25), point(t+.155*i, .53), point(t, .86)], .44,
                  PEWTER, optics.SILVER)
            c.dot(point(t, .69, i*1.3), (.78, .78, .45), CREAM, material=optics.LIGHT)
    c.dot((x,h,z), (4.4,4.4,2.2), BRASS)
    for side in (-1, 1):
        c.dot((x,h,z+side*2), (3.2,3.2,1.7), (123,239,201), material=optics.LIGHT)
        c.dot((x,h,z+side*2), (8,8,3.2), (89,176,147), .18, material=optics.LIGHT)


def festoon(c, side, z):
    """The silk edge sags at midspan, folding up at the two gathering points."""
    def pleat(u, v):
        span = math.sin(u*math.pi)
        a = math.tau*(v*4+.15*math.sin(u*math.tau))
        w = 1+span*9
        x = side*(83+135*u)
        y = 227-63*u-(17+36*v)*span
        depth = z+(.73*math.sin(a)+.17*math.sin(a*2))*w
        return (x,y,depth), a
    for i in range(80):
        u = (i+.5)/80
        count = 1+math.ceil(20*math.sin(math.pi*u))
        for j in range(count):
            p, a = pleat(u, (j+.5)/count)
            face = (0, -.45, math.copysign(.893, math.sin(a)))
            tint = shade(WINE, .84-.34*math.cos(a)-.17*math.cos(2*a))
            c.dot(p, (1.41, 1.73, 2.43), tint, material=optics.VELVET, normal=face)
        if i % 4 == 2:
            (x,y,d), _ = pleat(u, 1)
            c.rod((x,y,d), (x,y-4,d), .48, BRASS)
            c.dot((x,y-4,d), (.85, 1.21, .85), CREAM, material=optics.SILVER)
    for edge, gauge in ((0,.93),(.87,.63),(1,1.21)):
        curve(c, [pleat(i/96, edge)[0] for i in range(97)], gauge, GILT)
    # Two pairs of heavy tasseled cords at the ends of the swallowtail.
    for x,y in ((side*83,227), (side*218,164)):
        c.dot((x,y,z), (3,4.3,4.6), BRASS)
        for i in (-1,1):
            c.rod((x,y,z), (x+i*3,y-21,z+i*5), .85, GILT)
            c.dot((x+i*3,y-21,z+i*5), (2,2.6,2), GILT)
            c.dot((x+i*3,y-26,z+i*5), (2.6,4,2.5), VELVET)


def ribs(c, z):
    """An elliptical arch behind the chandelier. No legs on the playable carpet."""
    def span(a, trim=0, offset=0):
        return (221-trim)*math.sin(a), 151+(100-trim)*math.cos(a), z+offset
    for i in (-1, 1):
        x = i*220
        # Return into the wall where the side aisle roof meets the clerestory.
        c.rod((x,119,z), (x,267,z), 4.15, CEDAR, optics.WALNUT)
        for dx, dz in ((-3,-4),(-3,4),(-6,0)):
            c.rod((x+i*dx,119,z+dz), (x+i*dx,268,z+dz), 1.04, BRASS)
        for h in (121,133,161,192,216,259):
            c.dot((x,h,z), (7.2,2,7.2), BRASS)
            c.dot((x,h+2,z), (7.5,.83,7.5), GILT)
        c.rod((x,114,z), (x,129,z), 1, GILT)
        c.dot((x,113,z), (2.8,5.4,2.8), CREAM, material=optics.LIGHT)
        for j in (-1,1):
            c.rod((x,174,z+j*3), (i*170,261,z+j*3), 1.67, BRASS)
        festoon(c, i, z)
        rosette(c, i*181, 243, z, 19)
    for h, r, color in ((264, 3.5, CEDAR), (266, 1, GILT), (260, 1.41, BRASS)):
        c.rod((-222,h,z), (222,h,z), r, color)
    for trim, offset, gauge, tint in ((0,0,3.81,CEDAR), (-2,3,1,GILT), (-2,-3,1,GILT),
                                      (8,0,1.11,BRASS), (14,0,.8,GILT)):
        curve(c, [span((k/96-.5)*math.pi,trim,offset) for k in range(97)], gauge, tint)
    for j in range(48):
        a = math.pi*(j/48-.5)
        curve(c, [span(a,0), span(a+math.pi/96,14), span(a+math.pi/48,0)], .72, GILT)
        c.dot(span(a,8), (.97,.97,.97), CREAM, material=optics.LIGHT)
    for x in range(-160,161,20):
        edge = 151+100*math.sqrt(1-(x/221)**2)
        c.rod((x,edge,z), (x,262,z), .8, GILT)
        c.dot((x,edge,z), (1.2,1.2,1.2), GILT)


def nave(c, ship):
    for x, z, _, kind, _ in ship.things:
        if kind == 59 and x == 0 and ship.grid[4,z//32].height == 320:
            # Align the span with the aft edge of each raised glass bay.
            # The lantern hangs 64 units forward of the truss.
            ribs(c, z-64)
