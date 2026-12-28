"""Tileable Gaussian finishes and the angular response of the real MAP01 deck."""
import struct
import subprocess
import tempfile
from pathlib import Path

import optics
from carve import Cloud
from promenade import FLOORS, SIZE
from stage import BAY, fixtures, palace

# Same names, in the same order, as casino_finish in doom/engine/casino.c.
FLATS = ("HCPLANK", "HCPARQ", "HCTILE", "HCRUNNER", "HCDAMASK", "HCIRON")


def lossless(path, w, h, data):
    # No premultiplication. Alpha holds angles, or a signed floor elevation.
    assert len(data) == w*h*4 and min(data[3::4]) > 0
    subprocess.run(["magick", "-size", f"{w}x{h}", "-depth", "8", "rgba:-",
                    "-strip", "-define", "webp:lossless=true", path], input=data, check=True)
    if subprocess.check_output(["magick", path, "-depth", "8", "rgba:-"]) != data:
        raise ValueError(f"The codec changed the splats in {path.name}")


def field():
    # The static deck is lit in 1,024-unit tiles. Query the same Glassworks
    # material response at each of four sample sites per 32-unit Doom bay.
    ship = palace()
    grid = {p:s for p,s in ship.grid.items() if p not in ship.district_cells}
    lights = list(fixtures(ship))
    left = min(x for x,_ in grid)
    bottom = min(y for _,y in grid)
    width = 2*(max(x for x,_ in grid)+1-left)
    height = 2*(max(y for _,y in grid)+1-bottom)
    extend = {(x+i,z+j) for (x,z),s in grid.items() if s.floor in FLATS and s.walk
              for i in (-1,0,1) for j in (-1,0,1)}
    clouds = {}
    slots = {}
    for j in range(height):
        for i in range(width):
            x = left*BAY + i*(BAY//2)+BAY//4
            z = bottom*BAY + j*(BAY//2)+BAY//4
            if (x//BAY,z//BAY) not in extend:
                continue
            s = grid.get((x//BAY,z//BAY))
            # Extend the neutral response over the borders of walls so the
            # bilinear fetch cannot pick up a black or bright fringe.
            floor = s.step if s and s.walk else 0
            material = FLOORS[s.floor][1] if s and s.floor in FLATS else optics.PLANK
            key = ((x+SIZE//2)//SIZE,(z+SIZE//2)//SIZE)
            if key not in clouds:
                clouds[key] = Cloud(1875,"promenade",(key[0]*SIZE,key[1]*SIZE))
                slots[key] = []
            slots[key].append((j*width+i,floor))
            clouds[key].surfaces.extend(struct.pack("<6f4B",x,floor+.32,-z,0,1,0,128,128,128,material))
    # 25 layers, one RGB plane for the mean plus 24 for the view dependence.
    count = width*height
    lut = bytearray([128,128,128,128])*count + bytearray([128,128,128,255])*(24*count)
    for key,tile in clouds.items():
        x,z = tile.origin
        tile.lights = [p for p in lights if abs(p[0]-x) <= SIZE/2+p[6]
                       and abs(p[2]-z) <= SIZE/2+p[6]]
        dc, sh = optics.bake("promenade", tile)
        for n,(index,floor) in enumerate(slots[key]):
            data = dc[3*n:3*n+3]+sh[72*n:72*n+72]
            for k in range(25):
                row = 4*(index+k*count)
                lut[row:row+3] = data[3*k:3*k+3]
                lut[row+3] = 128+floor if k==0 else 255
    target = optics.OUT/"footlights.webp"
    lossless(target,width,height*25,bytes(lut))
    print(f"{width}x{height}, {count:,} degree-four floor samples, {target.stat().st_size:,} bytes", flush=True)


def fabrics():
    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"plane", Path(work)/"twill"
        side = 1024
        src.write_bytes(struct.pack("<4sI",b"HCF\1",side))
        subprocess.run([optics.BAKER,src,dst], check=True)
        result = dst.read_bytes()
        layer = side*side*4
        assert len(result) == layer*len(FLATS)
        total = 0
        for i,k in enumerate(FLATS):
            target = optics.OUT/(k+".webp")
            lossless(target,side,side,result[i*layer:(i+1)*layer])
            total += target.stat().st_size
        print(f"{side*side*len(FLATS):,} floor splats, {total:,} bytes", flush=True)


if __name__=="__main__":
    optics.OUT.mkdir(exist_ok=True,parents=True)
    fabrics()
    field()
