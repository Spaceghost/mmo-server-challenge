"""The glove still belongs to Doom. Use its two poses and palette, then
stamp the packet on the face of the coin, above the end of the thumb."""
import gzip
import math
import random
import struct
import subprocess
import tempfile
from pathlib import Path

from optics import BAKER, HERE, OUT

PATCH, W, H = 160, 184, 136
S = 8
CLOTH = 4


def palette():
    wad = gzip.decompress((HERE.parents[1]/"web/doom/freedoom-base.gz").read_bytes())
    count, directory = struct.unpack_from("<II", wad, 4)
    palette = next(offset for offset, _, name in struct.iter_unpack("<II8s", wad[directory:directory+16*count])
                   if name == b"PLAYPAL\0")
    return [wad[palette+3*i:palette+3*i+3]+b"\xff" for i in range(255)]+[bytes(4)]


def embroider(pixels, width, height, scale=CLOTH):
    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"cloth", Path(work)/"pose"
        src.write_bytes(struct.pack("<4sII", {4: b"HG4\2", 8: b"HG8\2"}[scale], width, height) + pixels)
        subprocess.run([BAKER, src, dst], check=True)
        image = bytearray(dst.read_bytes())
        assert len(image) == scale*width*scale*height*4
        return image


def glove(rgba):
    ink = (HERE.parent/"tipping-glove.idx").read_bytes()
    assert len(ink) == 2*PATCH*H
    for start in (0, PATCH*H):
        # The original 160-wide Doom patch ends halfway down the sleeve.
        # Carry the braid along the 45 degree seam until it exits the frame.
        pose = bytearray([255])*(W*H)
        for y in range(H):
            pos = start + y*PATCH
            pose[y*W:y*W+PATCH] = ink[pos:pos+PATCH]
            for x in range(PATCH, W):
                source_x = PATCH-1-(x-PATCH)%3
                source_y = y-(x-source_x)
                if source_y >= 0:
                    pose[y*W+x] = ink[start+source_y*PATCH+source_x]
        yield embroider(b"".join(rgba[i] for i in pose), W, H, S)


def mint(gold):
    # The cylinder has two identical faces. Project the face and the
    # thickness of the reeded edge at each of Doom's eight distinct angles.
    # Three transparent source pixels surround the filtered silhouette.
    size, radius = 160, 77
    width = size*CLOTH
    sheet = bytearray(width*4*width*2*4)
    for t in range(8):
        angle = (t if t <= 4 else t-8)*math.pi/8
        sine, cosine = math.sin(angle), math.cos(angle)
        rim = .116*sine
        patch = bytearray(size*size*4)
        for j in range(size):
            v = (j+.5-size/2)/radius
            if abs(v) >= 1:
                continue
            chord = math.sqrt(1-v*v)
            for i in range(size):
                u = (i+.5-size/2)/radius
                if abs(u) > cosine*chord+abs(rim):
                    continue
                a = (u-rim)/cosine if cosine > .001 else 2
                if abs(a) <= chord:
                    rgb = gold(17.4*a, 17.4*v, sine)
                else:
                    # A side-on view catches alternating grooves. The
                    # reflected band travels along the metal as it turns.
                    groove = math.cos(104*math.asin(v))
                    shine = math.exp(-((v+.32-.19*sine)/.22)**2)
                    energy = .45+.18*groove+.33*shine-.26*v
                    rgb = tuple(max(0, min(255, round(base+slope*energy)))
                                for base,slope in ((47,270),(14,208),(-21,131)))
                p = (j*size+i)*4
                patch[p:p+4] = bytes((*rgb, 255))
        pose = embroider(patch, size, size)
        for y in range(width):
            at = ((t//4*width+y)*4+t%4)*width*4
            sheet[at:at+width*4] = pose[y*width*4:(y+1)*width*4]
    subprocess.run(["magick", "-size", f"{4*width}x{2*width}", "-depth", "8", "rgba:-",
                    "-define", "webp:lossless=true", "-strip", str(OUT/"mint.webp")],
                   input=sheet, check=True)


def second_line():
    """Gold and jade quavers for the duet. Fit the same elliptical splats as
    the chip around the rim, the curved flag and a tilted enamel setting."""
    size = 64
    side = size*CLOTH
    sheet = bytearray(2*side*side*4)
    for jade in (0, 1):
        patch = bytearray(size*size*4)
        for j in range(size):
            for i in range(size):
                x, y = i+.5, j+.5
                u, v = x-22, y-47
                a, b = (.91*u-.41*v)/12, (.41*u+.91*v)/8
                r = math.hypot(a, b)
                # Positive distance into each stroke, in source texels.
                stem = 2.65-math.hypot(x-30, y-min(44, max(9, y)))
                t = max(0, min(1, (y-9)/25))
                curve = 30+17*math.sin(t*2.14)
                flag = 2.7+2.1*math.sin(t*5.25)-abs(x-curve)
                depth = max(stem, (1-r)*8, flag if 9 <= y < 34 else -8)
                if depth < -1:
                    continue
                gleam = math.exp(-((y-.39*x-5)/3.5)**2)
                energy = .63+.22*math.cos(1.1*x)+.5*gleam
                if depth < .5:
                    rgb = (69, 33, 13)
                elif r < .74:
                    glint = math.exp(-((a+.24)**2+(b+.29)**2)/.038)
                    glow = .73-.56*b+.16*a-.31*r
                    ink = (43, 244, 191) if jade else (255, 179, 47)
                    rgb = tuple(18+k*glow+glint*240 for k in ink)
                else:
                    if r <= 1.0:
                        energy = .72-.43*b-.23*a+.45*math.sin(24*r)
                    rgb = (142+144*energy, 69+153*energy, 19+110*energy)
                at = (j*size+i)*4
                patch[at:at+4] = bytes([*(max(0, min(255, round(c))) for c in rgb), 255])
        pose = embroider(patch, size, size)
        for y in range(side):
            at = (y*2+jade)*side*4
            sheet[at:at+side*4] = pose[y*side*4:(y+1)*side*4]
    subprocess.run(["magick", "-size", f"{2*side}x{side}", "-depth", "8", "rgba:-",
                    "-define", "webp:lossless=true", "-strip", str(OUT/"second-line.webp")],
                   input=sheet, check=True)


def strike(image, rgba):
    # A low relief die. A line is a chain of short, rounded raised strokes.
    # Keep the height field in the unprojected plane of the medallion.
    size = 40*S
    relief = [0.0]*(size*size)

    def stroke(points, radius=.23, height=1.0):
        for (u,v),(x,y) in zip(points,points[1:]):
            dx, dy = x-u, y-v
            span = dx*dx+dy*dy or 1
            for j in range(int((20+min(v,y)-3*radius)*S), math.ceil((20+max(v,y)+3*radius)*S)):
                for i in range(int((20+min(u,x)-3*radius)*S), math.ceil((20+max(u,x)+3*radius)*S)):
                    a, b = (i+.5)/S-20-u, (j+.5)/S-20-v
                    t = min(1,max(0,(a*dx+b*dy)/span))
                    d2 = (a-t*dx)**2 + (b-t*dy)**2
                    p = j*size+i
                    relief[p] = max(relief[p], height*math.exp(-.5*d2/(radius*radius)))

    def rim(x,y,r,thickness):
        stroke([(x+r*math.cos(i*math.tau/100),y+r*math.sin(i*math.tau/100)) for i in range(101)], thickness)

    # Reeded edge, beaded inner rim and an arc of five stars.
    rim(0,0,16.62,.32)
    rim(0,0,14.83,.15)
    for n in range(52):
        a = math.tau*n/52
        point = 15.67*math.cos(a), 15.67*math.sin(a)
        stroke([point,point],.27)
    for n in range(-2,3):
        a = n*.39
        stroke([(12.27*math.sin(a)+1.22*math.sin(i*.4*math.tau+a),
                -12.27*math.cos(a)-1.22*math.cos(i*.4*math.tau+a)) for i in range(6)],.19)

    # The wheel, the double gallery, pilot house, chimneys and wake.
    stroke([(-11,3),(11,3),(9,5),(-9,5),(-11,3)],.34)
    for y,r in ((0,10),(-3,8)):
        stroke([(-r,y),(r,y)],.26)
        for x in range(1-r,r,2):
            if y or x < -7 or x > -1:
                stroke([(x,y),(x,y+3)],.16)
    stroke([(-2,-3),(-2,-5),(2,-5),(2,-3)],.36)
    for x in (-5,5):
        stroke([(x,-3),(x,-8)],.52)
        stroke([(x-1,-8),(x+1,-8)],.27)
    rim(-4,2.5,2.52,.26)
    for i in range(5):
        a = i*math.pi/5
        dx, dy = 2.4*math.cos(a), 2.4*math.sin(a)
        stroke([(-4-dx,2.5-dy),(-4+dx,2.5+dy)],.12,.76)
    for y in (6.5,8):
        r = 9 if y < 7 else 6
        stroke([(i,y+.33*math.sin(i*1.28+y*2)) for i in range(-r,r+1)],.18)

    # Keep just the square of the held pose that contains the coin.
    # The second byte clips the highlight to the unobstructed metal.
    stamp = bytearray(2*size*size)

    def gold(u,v, tilt=None, sample=None):
        # Sample the projected relief between texel centres. A fixed
        # quarter-unit step keeps the rim's contrast independent of scale.
        x, y = (20+u)*S-.5, (20+v)*S-.5
        a, b = x-int(x), y-int(y)
        at = int(y)*size+int(x)
        def field(k):
            return ((1-a)*relief[k]+a*relief[k+1])*(1-b) + ((1-a)*relief[k+size]+a*relief[k+size+1])*b
        step = S//4
        h = field(at)
        if sample is not None:
            stamp[sample] = min(255,round(255*h))
        edge = .49*(field(at+step)-field(at-step))+.71*(field(at+size*step)-field(at-size*step))
        sheen = math.exp(-((u+.46*v+8)/5)**2)
        energy = .42+.17*h+.64*edge+.19*sheen-.005*(u+v)
        if tilt is not None:
            # Follow the reflection across the raised relief. A broader
            # secondary highlight rolls over the opposite side of the rim.
            band = math.exp(-((u+.43*v-19*tilt+5)/3.9)**2)
            opposite = math.exp(-((u-.27*v-21*tilt+18)/7.5)**2)
            energy += .06 + .29*band + .19*opposite + .19*edge - .09*tilt
        return tuple(round(min(255,max(0,base+slope*energy)))
                     for base,slope in ((35,241),(-3,198),(-46,144)))

    # Flat die for the spinning tip, indexed in exactly Doom's palette.
    lookup = {}
    tip = bytearray()
    for j in range(128):
        for i in range(128):
            u, v = (i-63.5)*17.4/64, (j-63.5)*17.4/64
            if u*u+v*v >= 17.4**2:
                tip.append(164)
                continue
            color = gold(u,v)
            if color not in lookup:
                lookup[color] = min(range(255), key=lambda n: sum((a-b)**2 for a,b in zip(color,rgba[n])))
            tip.append(lookup[color])
    (OUT/"tip.idx").write_bytes(tip)
    mint(gold)

    # Oblique face, lit from the upper left. Preserve the original milled
    # edge, the thumb and the artist's silhouette in both poses.
    for j in range(42*S):
        y = (j+.5)/S-20.6
        for i in range(20*S,65*S):
            x = (i+.5)/S-43-.13*y
            u, v = x*1.053, y*.955
            r = math.hypot(u,v)
            if r > 17.7 or y > 11.1+.075*x*x:
                continue
            p = j*S*W*4+i*4
            if image[p+3] == 0:
                continue
            amount = min(1,(17.7-r)*2, (11.1+.075*x*x-y)*2)
            k0 = 2*(size*j+i-23*S)
            assert 0 <= i-23*S < size and 0 <= j < size
            stamp[k0+1] = round(image[p+3]*amount)
            for k,c in enumerate(gold(u,v,sample=k0)):
                image[p+k] = round(c*amount+image[p+k]*(1-amount))

    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"relief", Path(work)/"normals"
        src.write_bytes(b"HGM\1" + stamp)
        subprocess.run([BAKER, src, dst], check=True)
        plate = dst.read_bytes()
    assert len(plate) == 3*size*size
    path = OUT/"relief.webp"
    subprocess.run(["magick", "-size", f"{size}x{size}", "-depth", "8", "rgb:-",
                    "-define", "webp:lossless=true", "-strip", str(path)], input=plate, check=True)
    if subprocess.check_output(["magick", path, "-depth", "8", "rgb:-"]) != plate:
        raise ValueError("The codec changed the normals of the coin")


def tailor(image, tossed):
    """A linen weave, chain stitches at the wrist and a fluted cufflink."""
    thread = random.Random(1878)
    src = image[:]
    row = S*W*4
    for j in range(S*H):
        y = (j+.5)/S
        for i in range(S*W):
            p = j*row+4*i
            if not src[p+3]:
                continue
            x = (i+.5)/S
            if not tossed and y < min(40, 11.1+.075*(x-43)**2+20.6):
                continue
            # Lift the creases without outlining the silhouette.
            along = x-y*.88
            across = x*.79+y
            warp = math.sin(4.31*along+.24*math.sin(.5*y))
            weft = math.cos(5.03*across+.31*math.sin(.7*x))
            gain = 1+.028*(warp+weft)+thread.uniform(-.034,.034)
            taps = (p-4*S,p+4*S,p-row*S,p+row*S)
            if S <= j < S*H-S and S <= i < S*W-S and all(src[q+3] > 240 for q in taps):
                diff = src[p+1]-.25*sum(src[q+1] for q in taps)
                gain *= 1+max(-.21,min(.21,diff*.0038))
            # The shirt cuff and coat do not change between poses.
            if y > 87:
                u, v = x-84.4, y-124.2
                a, b = (u*.92+v*.39)/5.28, (v*.92-u*.39)/7.66
                r = math.hypot(a,b)
                if r < 1.03:
                    t = math.atan2(b,a)
                    value = .56-.12*a-.23*b
                    if r > .66:
                        value += .22*math.cos(29*(r-.86))+.09*math.sin(t*22)
                    else:
                        value += .14*math.cos(21*r)+.20*math.cos(6*t)
                    for k,(base,slope) in enumerate(((25,245),(0,202),(-31,140))):
                        image[p+k] = max(0,min(255,round(base+slope*value)))
                    continue
                if 73 < x < 117:
                    d = (y-91.9)-.021*(113-x)**2
                    if abs(d) < .68:
                        gain += .2*math.sin(d*5.)*(.56+.44*math.cos(.33*along*6))
            for k in range(3):
                image[p+k] = min(255,round(src[p+k]*gain))


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    rgba = palette()
    second_line()
    held, tossed = glove(rgba)
    strike(held, rgba)
    tailor(held, False)
    tailor(tossed, True)
    subprocess.run(["magick", "-size", f"{S*W}x{2*S*H}", "-depth", "8", "rgba:-",
                    "-define", "webp:lossless=true", "-strip", str(OUT/"gratuity.webp")],
                   input=held+tossed, check=True)
