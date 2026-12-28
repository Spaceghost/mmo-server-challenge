"""Validate the linear-light bake, without requiring a GPU or Retina."""
from pathlib import Path
import gzip
import json
import math
import sys

LANTERN = Path(__file__).resolve().parents[1] / "doom" / "lantern"
sys.path.insert(0, str(LANTERN))
from carve import panorama
from optics import pack_cloud
from panes import ellipse
from probes import AXES, BAY, RESOLUTION, SAMPLES, irradiance, palace, scene


def test_integral(n=32):
    # A hemisphere under constant radiance integrates to that same colour.
    gray = [.17, .43, .81]
    for rgb in irradiance(lambda axis: gray * (n*n), n):
        assert all(abs(a-b) < 1e-8 for a,b in zip(rgb,gray))

    # Check the signed basis, the projected solid angle and the two pole
    # rotations with an analytic sky. Its diffuse average is 1/2 + N/3.
    def gradient(axis):
        pixels = []
        for row in range(n):
            for col in range(n):
                u, v = (2*col+1)/n-1, 1-(2*row+1)/n
                faces = [(1,v,u), (-1,v,-u), (u,1,v), (-u,-1,v), (-u,v,1), (u,v,-1)]
                d = faces[AXES.index(axis)]
                pixels.extend(.5 + .5*x/math.hypot(*d) for x in d)
        return pixels

    for axis, rgb in zip(AXES,irradiance(gradient,n)):
        for component, value in zip(axis,rgb):
            assert abs(.5+component/3-value) < .0003, (axis,rgb)


def test_panorama():
    # Count and orientation of Gaussian ellipses around two sharp edges,
    # one small enough to share a row and the other to share a column.
    class Samples:
        def dot(self, pos, radii, color, **kwargs):
            dots.append((radii, color[0]))

    def field(pixels, h=2):
        dots.clear()
        panorama(Samples(), bytes(v for v in pixels for _ in range(3)),
                 2, h, 2/math.pi, 180, 0, 0, 1)
        return [v for _,v in dots]

    dots = []
    assert field([24,28,26,30]) == [27]
    assert field([7,9,100,102]) == [8,101]
    assert all(r[0] > r[1] for r,_ in dots)
    assert field([7,100,9,102]) == [8,101]
    assert all(r[0] < r[1] for r,_ in dots)
    assert field([0,255,255,0,63,65],3) == [0,255,255,0,63,65]


def test_windows():
    # Rebuild each 2D covariance from the two stored radii and the SPZ
    # quaternion. The arch transform includes a large shear at the ends.
    for angle in (0, math.pi/4, -math.pi/3, math.pi/2):
        c, s = math.cos(angle), math.sin(angle)
        for width, shear, height in ((1, 0, 1), (436/384, 4.9, .51), (436/384, -1.2, .42)):
            (r, t, _), (qx, qy, qz) = ellipse(c*c-s*s, 2*c*s, width, shear, height)
            assert qx == qy == 0 and 0 < t <= r
            a = 2*math.asin(qz)
            u, v = math.cos(a), math.sin(a)
            for x, y in ((1, 0), (0, 1), (1, -1)):
                # Along the edge and across it in the original image.
                i, j = width*x + shear*y, height*y
                expected = (.46*(i*c+j*s))**2 + (.92*(j*c-i*s))**2
                actual = (r*(x*u+y*v))**2 + (t*(y*u-x*v))**2
                assert abs(expected-actual) < 1.e-9
    assert ellipse(0, 0, 1, 0, 1)[0] == (.65, .65, .18)


def test_shutters():
    from shadows import shutters
    # The private ring's iron cover blocks the overhead lamp. The wall
    # marked at the same coordinates on the public deck stays independent.
    rings = shutters("boiler-ring", 0, 122, 0, 263)
    cover = (0, 66, 0, 64, -15, 15)
    assert cover in rings
    assert (0, -366, 0, 64, 2353, 2383) not in shutters("promenade", -432, 122, -2368, 263)
    assert cover not in shutters("boiler-ring", 0, 122, 0, 40)
    # The winter garden's top panes emit light. The top of its table
    # casts a shadow, with north and south reversed for SPZ coordinates.
    table = shutters("winter-garden", 0, 132, 0, 280)
    assert (1, 26, -91, 91, -61, 61) in table
    assert all(axis != 1 or plane != 164 for axis, plane, *_ in table)
    assert (2, -61, -91, 91, 0, 26) in table
    assert all(a < b and c < d for _, _, a, b, c, d in (*table, *rings))


def test_probes():
    stored = json.loads((LANTERN / "irradiance.json").read_text())
    layout = scene(True)[1] | scene(False)[1]
    assert stored.keys() == layout.keys()
    ship = palace()
    for name, (origin, samples) in layout.items():
        data = stored[name]
        assert len(data) == len(samples), name
        assert len({tuple(p[:3]) for p in data}) == len(data)
        for p, eye in zip(data, samples):
            assert p[:3] == [a-b for a,b in zip(eye,origin)], (name,p[:3])
            if origin[0] < 9000:  # Table pavilions are outside MAP01.
                x,h,z = eye
                sector = ship.grid[x//BAY,z//BAY]
                assert sector.walk and sector.step < h < sector.height, (name, eye)
            assert len(p) == 9
            for face in p[3:]:
                assert len(face) == 3 and all(.31 <= x < 1.15 for x in face)
        assert len({tuple(p[3]) for p in data}) > 1, name
    count = sum(map(len, stored.values()))
    print(f"{count} ambient cubes, {count*6*RESOLUTION**2*SAMPLES:,} primary paths")


if __name__ == "__main__":
    # The optional compressor must leave the entire SPZ byte stream intact.
    for raw in (b"", bytes(range(256)), bytes(range(256))*512):
        encoded = pack_cloud(raw)
        assert gzip.decompress(encoded) == raw
        assert len(encoded) <= len(gzip.compress(raw, compresslevel=9, mtime=0))
    test_integral()
    test_panorama()
    test_windows()
    test_probes()
    test_shutters()
