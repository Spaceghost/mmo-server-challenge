"""Tileable Gaussian finishes and the angular response of the real MAP01 deck."""
import struct
import subprocess
import tempfile
from pathlib import Path

import optics
from carve import Cloud
from promenade import FLOORS, SIZE, wall_pages
from stage import BAY, fixtures, palace

# Same names, in the same order, as the material IDs in doom/engine/facets.h.
FLATS = ("HCPLANK", "HCPARQ", "HCTILE", "HCRUNNER", "HCDAMASK", "HCIRON")
FINISHES = FLATS + ("MAHOGANY", "ROSEWOOD", "HCCOFF", "HCGLASS")


def lossless(path, w, h, data):
    # No premultiplication. Alpha holds angles or components of a sample position.
    assert len(data) == w*h*4 and min(data[3::4]) > 0
    subprocess.run(["magick", "-size", f"{w}x{h}", "-depth", "8", "rgba:-",
                    "-strip", "-define", "webp:lossless=true", path], input=data, check=True)
    if subprocess.check_output(["magick", path, "-depth", "8", "rgba:-"]) != data:
        raise ValueError(f"The codec changed the splats in {path.name}")


def field():
    # Neutral grey measures the response of the material under the ship's
    # own lights. Bake all three orientations in the same pass per tile.
    ship = palace()
    grid = {p:s for p,s in ship.grid.items() if p not in ship.district_cells}
    lights = list(fixtures(ship))
    left = min(x for x,_ in grid)
    bottom = min(z for _,z in grid)
    across = 2*(max(x for x,_ in grid)+1-left)
    height = 2*(max(z for _,z in grid)+1-bottom)
    width = 5*across//2
    clouds = {}
    slots = {}

    def sample(i, j, x, h, z, normal, material):
        assert 0 <= i < width and 0 <= j < height
        key = ((x+SIZE//2)//SIZE,(z+SIZE//2)//SIZE)
        if key not in clouds:
            clouds[key] = Cloud(1875,"promenade",(key[0]*SIZE,key[1]*SIZE))
            slots[key] = []
        # Store the position in spare alpha channels. Two base-128 digits
        # per axis cover the full ship. Keep every alpha nonzero so even a
        # black coefficient is preserved by the lossless WebP encoder.
        digits = []
        for p in (x,z,h):
            high,low = divmod(round(p)+8192,128)
            assert 0 <= high < 128
            digits.extend((high+1,low+1))
        slots[key].append((j*width+i, digits))
        nx,ny,nz = normal
        clouds[key].surfaces.extend(struct.pack(
            "<6f4B", x+.32*nx, h+.32*ny, -z-.32*nz, nx,ny,-nz, 128,128,128,material))

    # Ground and ceiling occupy two equally sized grids with a 16-unit
    # step. Extend the edge response into adjacent cells for filtering.
    extend = {(x+i,z+j) for (x,z),s in grid.items() if s.walk
              for i in (-1,0,1) for j in (-1,0,1)}
    for j in range(height):
        for i in range(across):
            x = left*BAY + i*(BAY//2)+BAY//4
            z = bottom*BAY + j*(BAY//2)+BAY//4
            cell = x//BAY,z//BAY
            if cell not in extend:
                continue
            s = grid.get(cell)
            floor = s.step if s and s.walk else 0
            material = FLOORS[s.floor][1] if s and s.floor in FLATS else optics.PLANK
            sample(i,j,x,floor,z,(0,1,0),material)
            if s and s.height > s.step and s.top != "F_SKY1":
                overhead = {"HCIRON":optics.IRON,"HCGLASS":optics.STAIN}.get(s.top,optics.WALNUT)
                sample(i+across,j,x,s.height,z,(0,-1,0),overhead)

    count_walls = 0
    for nx,nz,k,foot,head,wood,a,b,u,v in wall_pages(grid):
        material = optics.IRON if wood in ("METAL2","CEMENT6") else optics.WALNUT
        steps = (head-foot+15)//16
        for i in range(steps):
            h = foot + (head-foot)*(i+.5)/steps
            for j,along in enumerate(range(a+8,b,16)):
                x,z = (k,along) if nx else (along,k)
                sample(u+i,v+j,x,h,z,(nx,0,nz),material)
                count_walls += 1

    # 25 layers, one RGB plane for the mean plus 24 for view dependence.
    count = width*height
    lut = bytearray([128,128,128,255])*(25*count)
    for key,tile in clouds.items():
        x,z = tile.origin
        tile.lights = [p for p in lights if abs(p[0]-x) <= SIZE/2+p[6]
                       and abs(p[2]-z) <= SIZE/2+p[6]]
        dc, sh = optics.bake("promenade", tile)
        for n,(index,digits) in enumerate(slots[key]):
            assert lut[4*index+3] == 255, "Overlapping light charts"
            data = dc[3*n:3*n+3]+sh[72*n:72*n+72]
            for k in range(25):
                row = 4*(index+k*count)
                lut[row:row+3] = data[3*k:3*k+3]
                if k < len(digits):
                    lut[row+3] = digits[k]
    target = optics.OUT/"footlights.webp"
    lossless(target,width,height*25,bytes(lut))
    samples = sum(map(len,slots.values()))
    print(f"{width}x{height}, {samples:,} degree-four samples ({count_walls:,} on walls), "
          f"{target.stat().st_size:,} bytes", flush=True)


def fabrics():
    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"plane", Path(work)/"twill"
        side = 1024
        src.write_bytes(struct.pack("<4sI",b"HCF\1",side))
        subprocess.run([optics.BAKER,src,dst], check=True)
        result = dst.read_bytes()
        layer = side*side*4
        assert len(result) == layer*len(FINISHES)
        total = 0
        for i,k in enumerate(FINISHES):
            target = optics.OUT/(k+".webp")
            lossless(target,side,side,result[i*layer:(i+1)*layer])
            total += target.stat().st_size
        print(f"{side*side*len(FINISHES):,} surface splats, {total:,} bytes", flush=True)


if __name__=="__main__":
    optics.OUT.mkdir(exist_ok=True,parents=True)
    fabrics()
    field()
