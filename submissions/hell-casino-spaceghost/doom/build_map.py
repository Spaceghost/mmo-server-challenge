#!/usr/bin/env python3
"""Build our original, editable Doom II MAP01. Requires zdbsp when rebuilding the asset."""
import argparse
import math
from pathlib import Path
import struct
import subprocess
import tempfile

def name(value):
    return value.encode("ascii").ljust(8, b"\0")

def records(fmt, rows):
    return b"".join(struct.pack("<" + fmt, *row) for row in rows)

def write_wad(path, lumps):
    body = bytearray(12)
    directory = []
    for key, data in lumps:
        directory.append((len(body), len(data), name(key)))
        body.extend(data)
    body[:12] = struct.pack("<4sii", b"PWAD", len(lumps), len(body))
    path.write_bytes(body + records("ii8s", directory))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--builder",default="zdbsp")
    parser.add_argument("--output",type=Path,default=Path(__file__).resolve().parents[1]/"web/maps/hellcasino.wad")
    args=parser.parse_args()
    xs=[-1200,-1040,-900,-780,-700,-580,-472,-380,-250,-160,-100,-56,56,100,160,250,380,472,580,700,780,900,1040,1200]
    ys=[-445,-350,-250,-145,-94,94,145,215,290,370,450]
    # tag, floor, ceiling, light, floor flat, ceiling flat
    sectors=[(1,0,320,196,"HCPLANK","F_SKY1"),(101,40,320,216,"HCFELT","F_SKY1"),(102,40,320,208,"HCVELVET","F_SKY1"),
             (201,8,140,200,"HCPLANK","CEIL5_2"),(202,8,132,176,"HCBRASS","CEIL5_2"),(203,8,148,224,"HCPLANK","CEIL5_2"),(2,0,146,176,"HCPLANK","CEIL5_2")]
    def zone(x,y):
        if abs(x)>1040 and abs(y)>250 or abs(x)>900 and abs(y)>350:return None
        if -472<x<-160 and abs(y)<94:return 1
        if 160<x<472 and abs(y)<94:return 2
        if y>215:
            if -780<x<-580:return 3
            if 580<x<780:return 4
            if abs(x)<100:return 5
            return 6
        return 0
    cells={(i,j):zone((x+xs[i+1])/2,(y+ys[j+1])/2) for i,x in enumerate(xs[:-1]) for j,y in enumerate(ys[:-1])}
    verts={};sides=[];lines=[]
    def vertex(pt):
        if pt not in verts:verts[pt]=len(verts)
        return verts[pt]
    def side(sector,middle):
        sides.append((0,0,name("WOOD1"),name("METAL2"),name(middle),sector));return len(sides)-1
    # Clockwise edges place each occupied sector on the front/right side.
    for (i,j),sector in cells.items():
        if sector is None:continue
        x0,x1=xs[i:i+2];y0,y1=ys[j:j+2]
        edges=[((i-1,j),(x0,y0),(x0,y1)),((i,j+1),(x0,y1),(x1,y1)),((i+1,j),(x1,y1),(x1,y0)),((i,j-1),(x1,y0),(x0,y0))]
        for near,a,b in edges:
            other=cells.get(near)
            if other==sector or (other is not None and near<(i,j)):continue
            exit_switch=sector==5 and a[1]==450 and b[1]==450
            front=side(sector,"SW1WOOD" if exit_switch else "WOOD1" if other is None else "-")
            back=65535 if other is None else side(other,"-")
            lines.append((vertex(a),vertex(b),1 if other is None else 4,11 if exit_switch else 0,0,front,back))
    things=[(0,-165,150,1,7),(-40,-190,115,2,7),(50,-180,110,3,7),(90,-180,115,4,7),(0,-240,90,11,7)]
    for x in [-850,-560,-100,100,560,850]:
        for y in [-312,180]:things.append((x,y,90,2028,7))
    for x in [-680,0,680]:things.append((x,315,270,35,7))
    lumps=[("MAP01",b""),("THINGS",records("hhhhh",things)),("LINEDEFS",records("7H",lines)),
           ("SIDEDEFS",records("hh8s8s8sH",sides)),("VERTEXES",records("hh",verts)),
           ("SEGS",b""),("SSECTORS",b""),("NODES",b""),
           ("SECTORS",records("hh8s8shhh",[(floor,ceil,name(flat),name(top),light,0,tag) for tag,floor,ceil,light,flat,top in sectors])),
           ("REJECT",b""),("BLOCKMAP",b"")]
    lumps.extend([("UMAPINFO",b'map MAP01 { levelname = "Hell Casino - The Promenade" next = "MAP01" }\n'),("F_START",b"")])
    for key in ["HCPLANK","HCFELT","HCVELVET","HCBRASS"]:
        flat=bytearray()
        for y in range(64):
            for x in range(64):
                grain=(x*29+y*71+x*y*3)%7
                if key=="HCPLANK":color=53 if y%12==0 or (x+y//12*19)%63==0 else 62+grain
                elif key=="HCBRASS":color=163+grain
                else:color=(112 if key=="HCFELT" else 178)+grain
                flat.append(color)
        lumps.append((key,flat))
    lumps.append(("F_END",b""))
    with tempfile.TemporaryDirectory() as tmp:
        raw=Path(tmp)/"raw.wad";write_wad(raw,lumps)
        subprocess.run([args.builder,"-R","-o",str(args.output),str(raw)],check=True)
if __name__=="__main__":main()
