"""Make the four silent previews for PR 3. Run in a separate output directory."""
import gzip
import json
import math
import os
from pathlib import Path
import subprocess as sp
import sys

import cairo
from PIL import Image

ff = os.getenv("FF", "ffmpeg")
hc = Path(os.environ["HC"])
gold, sand, dim, white = "e9ba68", "ffde96", "986938", "fff1c7"
coal, sea, velvet = "0b191a", "123135", "411d15"
tau = math.tau


def rgb(code):
    return [int(code[i:i+2], 16) / 255 for i in (0, 2, 4)]


def paint(code, opacity=1.):
    if isinstance(code, str):
        c.set_source_rgba(*rgb(code), opacity)
    else:
        c.set_source(code)


def grad(x, y, u, v, *stops):
    pat = cairo.LinearGradient(x,y,u,v)
    for t,col,alpha in stops:
        pat.add_color_stop_rgba(t,*rgb(col),alpha)
    return pat


def line(pts, color, w=1, opacity=1):
    paint(color,opacity)
    c.set_line_width(w)
    for x,y in pts:
        c.line_to(x,y)
    c.stroke()


def rect(x, y, w, h, fill, a=1):
    paint(fill,a)
    c.rectangle(x,y,w,h)
    c.fill()


def dot(x,y,r,color,w=0):
    paint(color)
    c.arc(x,y,r,0,tau)
    if w:
        c.set_line_width(w)
        c.stroke()
    else:
        c.fill()


def diamond(x,y,w,h,col):
    paint(col)
    for dx,dy in [(w,0),(0,h),(-w,0),(0,-h)]:
        c.line_to(x+dx,y+dy)
    c.fill()


def words(x,y,phrase,size,col,gap=0,family="Liberation Sans",bold=True,side=0,emboss=False):
    c.save()
    c.select_font_face(family,0,int(bold))
    c.set_font_size(size)
    spans=[c.text_extents(ch).x_advance for ch in phrase]
    x-=(sum(spans)+(len(spans)-1)*gap)*(side+1)/2
    for off in ([4,2,0] if emboss else [0]):
        xx=x
        for i,ch in enumerate(phrase):
            c.move_to(xx,y+off)
            c.text_path(ch)
            xx+=spans[i]+gap
        paint({4:"451d12",2:"966330",0:col}[off])
        c.fill()
    c.restore()


def frame(w,h,cut=14,margin=8):
    for q,r,col,weight in [(margin,cut,gold,1.5),(margin+4,cut-2,dim,.8)]:
        line([(q+r,q),(w-q-r,q),(w-q,q+r),(w-q,h-q-r),(w-q-r,h-q),(q+r,h-q),(q,h-q-r),(q,q+r),(q+r,q)],col,weight)
    for x in (margin+2,w-margin-2):
        for y in (margin+2,h-margin-2):
            diamond(x,y,2.7,2.7,sand)


def gleam(x,y,s):
    if s <= 0: return
    c.save()
    c.translate(x,y)
    bloom=cairo.RadialGradient(0,0,0,0,0,s*2)
    bloom.add_color_stop_rgba(0,1,.85,.55,.63)
    bloom.add_color_stop_rgba(1,1,.65,.18,0)
    rect(-2*s,-2*s,4*s,4*s,bloom)
    for axis in range(4):
        c.rotate(tau/8)
        diamond(0,0,(s if axis%2 else s*.55),s*.09,white)
    c.restore()


def wheel(x,y,r,t):
    c.save()
    c.translate(x,y)
    c.rotate(t*tau/12)
    for i in range(12):
        c.rotate(tau/12)
        line([(0,0),(0,-r-5)],gold,1.8)
        diamond(0,-r-5,1.8,3.4,sand)
    for radius,col,width in [(r, gold,2.2),(r-4,dim,1),(6,coal,0),(5,sand,1.8),(1.8,gold,0)]:
        dot(0,0,radius,col,width)
    c.restore()


def flourishes(x,y,d):
    for side in [-1,1]:
        c.save()
        c.translate(x,y)
        c.scale(side,1)
        line([(37,0),(d,0)],dim)
        c.move_to(44,-4)
        c.curve_to(72,-19,82,6,106,-6)
        c.curve_to(87,13,62,-12,44,-4)
        paint(gold)
        c.fill()
        for dx,dy in [(46,7),(62,4),(d-4,0)]:
            diamond(dx,dy,3,2.5,sand)
        c.restore()


def title(t):
    rect(0,0,960,360,grad(0,0,600,0,(0,"09181b",1),(.22,"102b2c",1),(.633,"102426",1),(.705,coal,.8),(.85,coal,.18),(1,coal,0)))
    for i in range(-350,405,19):
        line([(i,0),(i+352,352)],gold,.5,.07)
        line([(i,352),(i+352,0)],gold,.5,.07)
    x=201
    wheel(x,61,19,t)
    flourishes(x,61,131)
    for ty,letters,sz in [(166,"HELL",96),(246,"CASINO",74)]:
        foil=grad(0,ty-sz*.74,0,ty+2,(0,white,1),(.4,"f4d890",1),(.53,"d6a456",1),(.88,"f4d28c",1),(1,"fdedb1",1))
        words(x,ty,letters,sz,foil,2.6,"P052",emboss=True)
    for dx in [-1,1]:
        diamond(x+151*dx,136,4.5,9,gold)
        line([(x+151*dx,117),(x+151*dx,155)],gold,.8)
    for dx in [-1,1]:
        line([(x+dx*11,274),(x+dx*154,274)],dim)
        diamond(x+dx*149,274,5,2.4,sand)
    diamond(x,274,4.8,6,sand)
    words(x,309,"MISSISSIPPI   •   1878",16,sand,3.3)
    rect(0,0,960,360,grad(0,0,0,360,(0,coal,.6),(.17,coal,0),(.8,coal,0),(1,coal,.54)))
    frame(960,360,17,10)
    for x,y,q in [(224,102,.15),(310,233,.57),(54,274,.86),(873,10,.35)]:
        gleam(x,y,max(0,1-abs(q-t)*10)**2*14)


def panel(t):
    rect(0,245,840,55,grad(0,245,0,300,(0,coal,0),(.45,coal,.85),(1,coal,1)))
    rect(417,0,6,300,coal)
    line([(420,4),(420,296)],gold,1)
    for x,label in [(210,"AT THE TABLE"),(630,"IN THE RING")]:
        words(x,281,label,16,sand,3.)
        for dx in [-1,1]:
            diamond(x+dx*110,275,3.6,4.4,gold)
    for y in [24,150,276]:diamond(420,y,3.3,6.5,sand)
    frame(840,300,11,6)


def river(t):
    frame(840,314,12,7)
    for side in [-1,1]:
        line([(420+side*14,11),(420+side*68,11)],gold,1.5)
    diamond(420,11,5,7,sand)


def card(draw, t, dims):
    global c
    w,h=dims
    surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,w*2,h*2)
    c=cairo.Context(surf)
    c.scale(2,2)
    draw(t)
    return Image.frombuffer("RGBa", (2*w,2*h), surf.get_data(),"raw","BGRa",0,1).convert("RGBA").resize(dims,Image.Resampling.LANCZOS)


def shot(num):
    return Image.open(f"frames/{num:03}.jpg").convert("RGB")


def compose(name,i,count):
    t=i/count
    if name=="saloon":
        bg=Image.new("RGB",(960,360),"#"+coal)
        scene=shot(min(i,38)).resize((576,360),Image.Resampling.LANCZOS)
        if i>=39:
            if i>41:
                scene=shot(0).resize(scene.size,Image.Resampling.LANCZOS)
            scene=Image.blend(scene,Image.new("RGB",scene.size,"#"+coal),math.sin(math.pi*(i-38)/6)**2)
        bg.paste(scene,(384,0))
        layer=card(title,t,bg.size)
    elif name=="tables":
        bg=Image.new("RGB",(840,300),"#"+coal)
        section=i//24
        for x,index in [(0,[71,237][section]),(420,[135,266][section])]:
            v=shot(index+i%24).resize((480,300),Image.Resampling.LANCZOS)
            bg.paste(v.crop((30,0,450,300)),(x,0))
        layer=card(panel,t,bg.size)
    elif name=="crossing":
        bg=shot(294+i).resize((840,525),Image.Resampling.LANCZOS)
        y=round(41*(1-math.cos(math.pi*t))/2)
        bg=bg.crop((0,y,840,314+y))
        layer=card(river,t,bg.size)
    bg.paste(layer,mask=layer.getchannel("A"))
    return bg


def encode(name, count, rate):
    frames=Path(name)
    frames.mkdir(exist_ok=True)
    for i in range(count):
        compose(name,i,count).save(frames/f"{i:03}.png",compress_level=1)
    export(name,rate)


def export(name,rate):
    rate_filter = "fps=10," if name in ("tables","crossing") else ""
    sp.run([ff,"-nostdin","-v","error","-y","-framerate",str(rate),"-threads","2","-i",f"{name}/%03d.png","-filter_complex_threads","2","-filter_complex",rate_filter+"split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=dither=none:diff_mode=rectangle","-loop","0",f"{name}.gif"],check=True)
    if name!="logbook":
        quality={"saloon":25,"tables":30,"crossing":48}[name]
        sp.run([os.getenv("GIFSICLE","gifsicle"),"-O3",f"--lossy={quality}",name+".gif","-o",name+".optimized.gif"],check=True)
        os.replace(name+".optimized.gif",name+".gif")
    print(name,Path(name+".gif").stat().st_size,flush=True)



def replay():
    path=hc/"research/scaling/load.json.gz"
    data=json.load(gzip.open(path))
    series=[]
    for edition in ("before","after"):
        run=data["718494030-gradual-"+edition]
        bins=[(payload+28*packets)*8e-9 for payload,packets in run['traffic']]
        assert len(bins)==6000
        series.append([sum(bins[j-19:j+1]) for j in range(19,6000)])
    assert [round(max(s),2) for s in series]==[45.73,38.76]
    return series


def chart(t):
    # Trace the whole curve. Show the rolling rate at the cursor.
    leaf,coral,rule="72E0C1","FFA080","325453"
    rect(0,0,840,340,grad(0,0,0,340,(0,"0f2b2b",1),(1,coal,1)))
    frame(840,340,14,7)
    words(36,53,"28,000 players",32,white,0,"P052",side=-1)
    words(38,81,"LOCAL REPLAY   /   SEED 718494030",13,sand,1,side=-1)
    words(800,53,"Five minutes of traffic",26,sand,0,"P052",side=1)
    words(800,81,"IPv4 demand in Gbit/s",16,"c3d8cd",.2,side=1,bold=False)
    def xy(k,v):
        return 80+714*k/5980,267-3.13*v
    for v in [0,10,20,30,40,50]:
        x,y=xy(0,v)
        words(65,y+5,str(v),14,muted if v!=40 else gold,side=1)
        if v==40:c.set_dash([7,6])
        line([(x,y),(794,y)],gold if v==40 else rule,1)
        c.set_dash([])
    for k in range(1,5):
        x,y=xy(k*1200-20,0)
        line([(x,y),(x,110)],rule,.85)
    n=round(t*5980)
    x,_=xy(n,0)
    line([(x,107),(x,269)],white,1.3)
    for s,col in zip(traces,[coral,leaf]):
        line([xy(k,s[k]) for k in range(0,5981,2)],col,2.4)
        u,v=xy(n,s[n])
        dot(u,v,5.5,coal)
        dot(u,v,4.1,col)
    for i,(s,col,label) in enumerate(zip(traces,[coral,leaf],["ORIGINAL","REVISED"])):
        x=51+276*i
        if i==0:diamond(x,302,6,6,col)
        else:dot(x,302,5,col)
        words(x+16,308,label,16,col,1,side=-1)
        words(x+218,310,f"{s[n]:.2f}",25,white,0,"Liberation Mono",side=1)
    secs=round((n+20)/20)
    words(789,309,f"{secs//60}:{secs%60:02d}",25,sand,1,"Liberation Mono",side=1)


def logbook():
    global traces,muted
    muted="a4bfbc"
    traces=replay()
    Path("logbook").mkdir(exist_ok=True)
    for k in range(121):
        card(chart,k/120,(840,340)).convert("RGB").save(f"logbook/{k:03}.png",compress_level=1)
    export("logbook",10)

if __name__=="__main__":
    if "logbook" in sys.argv: logbook()
    if "extract" in sys.argv:
        Path("frames").mkdir(exist_ok=True)
        sp.run([ff,"-v","error","-y","-nostdin","-threads","3","-i",str(hc/"build/riverboat-4k.mp4"),"-filter_threads","2","-vf","fps=12,scale=864:540:flags=lanczos","-q:v","2","-pix_fmt","yuvj444p","-start_number","0","-threads","2","frames/%03d.jpg"],check=True)
    for name,count in [("saloon",44),("tables",48),("crossing",78)]:
        if name in sys.argv:
            encode(name,count,12)
        elif 'sample' in sys.argv:
            compose(name,0,count).save(name+".png")
