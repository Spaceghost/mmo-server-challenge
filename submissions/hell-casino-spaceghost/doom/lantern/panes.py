"""Fit the original indexed triptych to the screens and the curved fanlight."""
from functools import cache
import gzip
import math
from pathlib import Path
import struct
import subprocess
import tempfile

import optics

HERE = Path(__file__).resolve().parent
WIDTH, HEIGHT = 384, 128


@cache
def triptych():
    glass = (HERE.parent / "pilot-glass.idx").read_bytes()
    base = gzip.decompress((HERE.parents[1]/"web"/"doom"/"freedoom-base.gz").read_bytes())
    _, count, directory = struct.unpack_from("<4sII", base)
    if len(glass) != WIDTH*HEIGHT:
        raise ValueError("unexpected transom size")
    palette = next(offset for offset, _, name in struct.iter_unpack("<II8s", base[directory:directory+16*count])
                   if name.rstrip(b"\0") == b"PLAYPAL")
    colors = [base[palette+i*3:palette+i*3+3] for i in glass]
    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"picture", Path(work)/"axes"
        src.write_bytes(struct.pack("<4sII", b"HGP\1", WIDTH, HEIGHT) +
                        b"".join(rgb+b"\xff" for rgb in colors))
        subprocess.run([optics.BAKER, src, dst], check=True)
        axes = dst.read_bytes()
        if len(axes) != 2*WIDTH*HEIGHT:
            raise ValueError("incomplete glass tensor")
    # The dark tracery stands proud of the coloured panes.
    relief = [.42*min(1, max(0, (46-max(rgb))/28)) for rgb in colors]
    return colors, axes, relief


def ellipse(c, s, width, shear, height):
    """Push the Gaussian covariance through a local arch or panel transform."""
    m = math.hypot(c, s)
    amount = min(1, m)
    across, along = (.65-.19*amount)**2, (.65+.27*amount)**2
    avg = (across+along)/2
    k = (across-along)/(2*m) if m else 0
    a, b, d = avg+k*c, k*s, avg-k*c
    # J C Jᵀ for J = [[width, 0], [shear, height]].
    xx = width*width*a
    xy = width*(shear*a+height*b)
    yy = shear*shear*a+2*shear*height*b+height*height*d
    spread = math.hypot(xx-yy, 2*xy)
    # Half of the principal axis angle gives the quaternion.
    q = math.sin(.25*math.atan2(2*xy, xx-yy))
    return (math.sqrt((xx+yy+spread)/2), math.sqrt((xx+yy-spread)/2), .18), (0, 0, q)


def panel(cloud, start, z, opening=None):
    colors, axes, relief = triptych()
    pitch = 436/WIDTH if opening else 1
    for col in range(WIDTH):
        x = start+(col+.5)*pitch
        if opening:
            # Parameterise the arch by source column. No rows are lost to
            # nearest-neighbour lookup in the narrow crown of the window.
            lift = opening(x)
            top = 127+49*lift
            height = (67-14*lift)/HEIGHT
            slope = opening(x+pitch/2)-opening(x-pitch/2)
        else:
            top, height, slope = HEIGHT, 1, 0
        for row in range(HEIGHT):
            i = row*WIDTH+col
            h = top-(row+.5)*height
            shear = slope*(49+14*(row+.5)/HEIGHT)
            shape, q = ellipse((axes[2*i]-128)/127, (axes[2*i+1]-128)/127, pitch, shear, height)
            # Transform the bevel gradient with the inverse transpose.
            left = i-1 if col else i
            right = i+1 if col+1 < WIDTH else i
            above = i-WIDTH if row else i
            below = i+WIDTH if row+1 < HEIGHT else i
            du = (relief[right]-relief[left])/2
            dv = (relief[above]-relief[below])/2
            dy = dv/height
            dx = (du-shear*dy)/pitch
            length = math.hypot(dx, dy, 1)
            normal = (-dx/length, -dy/length, -1/length)
            finish = optics.LEAD if relief[i] > .2 else optics.STAIN
            dye = colors[i] if opening else tuple(1.09*v for v in colors[i])
            cloud.dot((x, h, z-relief[i]), shape, dye, .99, q, finish, normal)
