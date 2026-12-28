"""Additional PR illustrations. Put this file beside previews.py and run in scratch."""
import gzip
import json
import math
import os
import subprocess as sp
import sys
from pathlib import Path

from PIL import Image
import previews as p
from previews import (hc, ff, tau, grad, dot, line, rect, words, diamond,
                      frame, gleam, card, gold, sand, dim, white, coal)

leaf, rose, subtle, grid = "75e4cd", "ff9882", "b5cbc6", "345655"
stats = hc/"research/scaling"


def ease(t):
    x=max(0,min(1,t))
    return x*x*(3-2*x)


def composited(a,b,xy=(0,0)):
    a.paste(b,xy,b.getchannel("A"))


def ground(h):
    rect(0,0,840,h,grad(0,0,840,h,(0,"153b3b",1),(.46,"0d272a",1),(1,"091c20",1)))
    frame(840,h,15,7)


def chip_panel(t):
    x,y=692,151
    rect(548,0,292,328,grad(548,0,840,328,(0,"0c2427",1),(.61,"1b4642",1),(1,"091f20",1)))
    for k in range(-310,291,16):
        start=max(0,-k)
        end=min(322,292-k)
        line([(548+k+start,start),(548+k+end,end)],gold,.6,.085)
        line([(548+k+start,328-start),(548+k+end,328-end)],gold,.6,.085)
    for i in [545,549,553]:line([(i,10),(i,316)],dim if i!=549 else gold,1.4)
    for v in [44,164,284]:diamond(549,v,4.6,7.5,sand)
    for r,w,ink in [(112,1,dim),(103,1,gold),(99,0,coal),(98,1,dim)]:
        dot(x,y,r,ink,w)
    c=p.c
    c.save()
    c.translate(x,y)
    for i in range(60):
        c.rotate(tau/60)
        line([(0,105),(0,111 if i%5==4 else 108)],sand if i%5==4 else dim,1.2)
    c.restore()
    for side in [-1,1]:
        diamond(x+side*112,y,5,9,sand)
        diamond(x,y+side*112,4,7,gold)
    words(x,299,"House coin",30,white,0,"P052")
    for side in [-1,1]:
        line([(x+side*90,291),(x+side*115,291)],gold)
        diamond(x+side*112,291,4,2.4,sand)
    frame(840,328,14,7)


def tip():
    source=hc/"build/riverboat-4k.mp4"
    if not Path('reel/51.png').is_file():
        Path('reel').mkdir(exist_ok=True)
        sp.run([ff,'-v','error','-nostdin','-threads','3','-ss','4.166667','-i',str(source),'-filter_threads','2','-vf','scale=560:350:flags=lanczos','-frames:v','52','-start_number','0','-threads','2','-y','reel/%02d.png'],check=True)
    minted=Image.open(hc/"web/lantern/mint.webp").convert("RGBA")
    notes=Image.open(hc/"web/lantern/second-line.webp").convert("RGBA")
    layer=card(chip_panel,0,(840,328))
    for i in range(40):
        j=i+12
        bg=Image.new("RGB",layer.size,"#"+coal)
        bg.paste(Image.open(f"reel/{j:02}.png").crop((6,11,555,339)))
        composited(bg,layer)
        pose=(i//2)%8 if i<32 else 0
        x,y=pose%4*640,pose//4*640
        coin=minted.crop((x,y,x+640,y+640)).resize((166,166),Image.Resampling.LANCZOS)
        composited(bg,coin,(609,68))
        for k in range(5):
            phase=(i-22-k*1.4)/18
            if not 0<phase<1:continue
            size=round(30*min(1,math.sin(phase*math.pi)*2))
            if size<=0:continue
            u=k%2*256
            glyph=notes.crop((u,0,u+256,256)).resize((size,size),Image.Resampling.LANCZOS)
            x=round(672+(k-2)*44+12*math.sin(phase*tau+k))
            y=round(97-73*phase-12*math.sin(k))
            composited(bg,glyph,(x,y))
        yield bg


def reveal_label(t):
    name,x=t
    rect(0,0,840,48,grad(0,0,0,48,(0,"081c1f",1),(1,"102f30",1)))
    rect(0,46,840,2,gold)
    words(34,32,"ORIGINAL",16,sand,1.5,side=-1)
    words(420,33,name,24,white,0,"P052")
    words(806,32,"REVISED",16,leaf,1.5,side=1)
    for k in [214,626]:
        diamond(k,26,4,5,gold)
        line([(k-36,26),(k+36,26)],dim,.7)
    if 15<=x<=825:
        line([(x,48),(x,379)],coal,5)
        line([(x,48),(x,379)],sand,2)
        diamond(x,213,15,19,coal)
        line([(x,195),(x+14,213),(x,231),(x-14,213),(x,195)],gold,1.7)
        for sign in [-1,1]:
            line([(x+sign*3,209),(x+sign*7,213),(x+sign*3,217)],white,1.8)
    frame(840,390,12,6)


def glass():
    for name,slug,y in [("The Grand Saloon","grand-saloon",46),("Signal Yard","signal-yard",60),("Moonwake Ring","moonwake-ring",45)]:
        def shot(tag):
            img=Image.open(hc/f"web/comparison/{slug}-{tag}.webp").convert("RGB")
            return img.resize((840,525),Image.Resampling.LANCZOS).crop((0,y,840,342+y))
        before,after=shot("first"),shot("now")
        for i in range(60):
            # Start halfway across so the poster works even when animation is blocked.
            a=0.5+0.5*ease(i/10) - ease((i-14)/27) + 0.5*ease((i-49)/11)
            x=round(a*840)
            img=Image.new("RGB",(840,390),"#"+coal)
            img.paste(before,(0,48))
            img.paste(after.crop((x,0,840,342)),(x,48))
            composited(img,card(reveal_label,(name,x),img.size))
            yield img


def windows(_):
    c=p.c
    ground(366)
    # A sequence of inset, round-headed windows matching the packet's portals.
    for i,(slug,label) in enumerate([("I","Paddlewheel Gallery"),("II","Bonded Freight"),("III","Dead Letter Quay")]):
        x=154+i*266
        def arch(r,bottom):
            c.move_to(x-r,bottom)
            c.line_to(x-r,152)
            c.arc(x,152,r,math.pi,tau)
            c.line_to(x+r,bottom)
            c.close_path()
        c.save()
        c.set_operator(p.cairo.OPERATOR_CLEAR)
        arch(119,287)
        c.fill()
        c.restore()
        for width,r,ink in [(1.6,119,gold),(1.1,123,dim),(.9,127,gold)]:
            arch(r,287+r-119)
            p.paint(ink)
            c.set_line_width(width)
            c.stroke()
        for side in (-1,1):
            a=x+side*113
            for m in range(4):
                line([(a-side*m*4,26),(a-side*m*4,76-7*m)],dim,1,.8)
            diamond(a,78,2,5,sand)
            diamond(a-side*12,49,2,4,sand)
        dot(x,36,16,coal)
        dot(x,36,16,gold,1.5)
        dot(x,36,13,dim,1)
        words(x,42,slug,14,sand,0,"P052")
        for dx in (-1,1):
            line([(x+dx*17,36),(x+dx*40,36)],gold)
            diamond(x+dx*41,36,4,2,gold)
        words(x,328,label,21.5,white,0,"P052")
        line([(x-42,340),(x+42,340)],dim)
        diamond(x,340,5,2.6,sand)
    for x in (287,553):
        for y in (70,84,98,305,319,333):
            diamond(x,y,2.5,5,gold if y in (84,319) else dim)


def ports():
    overlay=card(windows,0,(840,366))
    for i in range(24):
        out=Image.new("RGB",overlay.size,"#"+coal)
        for j,k in enumerate([110,186,211]):
            scene=Image.open(f"frames/{i+k:03}.jpg")
            # Keep the purser in the first window as the camera pans.
            scene=scene.resize((496,310) if j==0 else (416,260),Image.Resampling.LANCZOS)
            left,top=(round(113-86*ease(i/23)),24) if j==0 else (89,0)
            out.paste(scene.crop((left,top,left+242,top+260)),(33+266*j,28))
        composited(out,overlay)
        yield out

def series(run):
    raw=[(a+28*b)*8e-9 for a,b in run["traffic"]]
    cpu=[(c-i-d)/1e6 for _,c,i,d in run["nanoseconds"]]
    assert len(cpu)==len(raw)==6000 and min(raw)>0
    return sum(cpu)/6000,[sum(raw[k-19:k+1]) for k in range(19,6000)],raw


def markers(x,y,kind,col,sz=6):
    if kind==0: diamond(x,y,sz,sz,col)
    elif kind==1: dot(x,y,sz,col)
    else:
        dot(x,y,sz,col,1.7)
        line([(x-sz*.6,y+sz*.6),(x+sz*.6,y-sz*.6)],col,1.6)


def num(x,y,s,col=white,size=20,side=1):
    words(x,y,s,size,col,0,"Liberation Mono",True,side)


def atlas():
    data=json.load(gzip.open(stats/"load.json.gz"))
    rows=[]
    for ref,seed in [("#3",121010970),("#18",718494030),("#20",148577804),("#20",627183023)]:
        old,new=[series(data[f"{seed}-gradual-{k}"]) for k in ('before','after')]
        rows.append((ref,seed,old[0],new[0],max(old[1]),max(new[1])))
    cpu=1-sum(r[3] for r in rows)/sum(r[2] for r in rows)
    peak=1-sum(r[5] for r in rows)/sum(r[4] for r in rows)
    assert round(cpu*100,1)==36.0 and round(peak*100,1)==7.3
    def draw(i):
        ground(426)
        words(36,51,"Four routes at 28,000 players",30,white,0,"P052",side=-1)
        for k,(label,col) in enumerate([("Original",rose),("Revised",leaf)]):
            x=568+k*129
            markers(x,42,k,col)
            words(x+14,49,label,18,col,side=-1)
        line([(32,70),(808,70)],dim)
        words(38,102,"ROUTE SEED",15,sand,1.5,side=-1)
        words(195,102,"CPU per tick",21,sand,side=-1)
        words(464,102,"ms",16,subtle,side=1)
        words(505,102,"Peak IPv4",21,sand,side=-1)
        words(798,102,"Gbit/s",16,subtle,side=1)
        line([(485,83),(485,351)],grid)
        for x in (195,505):
            for m in (0,.25,.50,.75,1):
                line([(x+m*205,118),(x+m*205,345)],grid,1,.6)
        for j,(ref,s,c0,c1,b0,b1) in enumerate(rows):
            y=145+j*58
            if j:line([(35,y-30),(804,y-30)],grid,1,.72)
            phase=abs(i-j*20-10)
            glow=1-ease((phase-6)/5)
            if glow>0:
                rect(29,y-27,783,54,leaf,.07*glow)
                rect(29,y-24,3.5,48,gold,glow)
            num(43,y+6,str(s),white,19,-1)
            for x,right,a,b,limit in [(195,464,c0,c1,60),(505,798,b0,b1,50)]:
                for k,(v,col,yy) in enumerate([(a,rose,y-11),(b,leaf,y+11)]):
                    end=x+205*v/limit
                    rect(x,yy-4,end-x,8,col,.75)
                    markers(end,yy,k,col,5.5)
                    num(right,yy+6,f"{v:.2f}",col,18)
        line([(32,361),(808,361)],dim)
        words(41,399,"MEAN CHANGE",14,sand,1.2,side=-1)
        words(196,401,f"{cpu:.1%} less CPU",23,leaf,0,"P052",side=-1)
        words(506,401,f"{peak:.1%} lower peak",23,leaf,0,"P052",side=-1)
    for i in range(80):
        yield card(draw,i,(840,426)).convert('RGB')


def trials():
    data=json.load(open(stats/"local-holds.json"))
    assert data['seconds']==300
    holds=[r["report"]["steps"][0] for r in data["trials"]]
    verdicts=['fail','pass','void']
    colors=[rose,leaf,sand]
    assert len(holds)==17 and [sum(s["verdict"]==v for s in holds) for v in verdicts]==[10,4,3]
    sizes=sorted({h["players"] for h in holds})
    # A logarithmic scale leaves the full 2,001 ms outlier on the axis.
    def pos(x):return 140+500*math.log(x/32)/math.log(2400/32)
    dots=[]
    for j,n in enumerate(sizes):
        occupied=[]
        for r in [h for h in holds if h["players"]==n]:
            x=pos(r['tick_p99'])
            y=143+j*47
            dy=next(d for d in [0,-15,15] if all((x-u)**2+(d-v)**2>=15**2 for u,v in occupied))
            occupied.append((x,dy))
            dots.append((x,y+dy,r))
    def draw(i):
        ground(436)
        words(36,51,"17 local UDP trials",30,white,0,"P052",side=-1)
        for k,label in enumerate(['Failed','Passed','Void']):
            x=504+111*k
            markers(x,43,k,colors[k],6)
            words(x+14,49,label,16,colors[k],side=-1)
        line([(32,69),(808,69)],dim)
        words(38,103,'PLAYERS',14,sand,1.2,side=-1)
        words(390,101,'p99 tick jitter in ms   ·   log scale',18,white)
        words(804,103,'PASSED / TOTAL',14,sand,.6,side=1)
        rect(140,118,pos(100)-140,235,leaf,.065)
        for j,n in enumerate(sizes):
            group=[h for h in holds if h['players']==n]
            y=143+j*47
            line([(34,y+22),(806,y+22)],grid,.8)
            num(111,y+7,f"{n:,}",white,20)
            num(739,y+7,f"{sum(h['verdict']=='pass' for h in group)} / {len(group)}",white,20,0)
        for v in [50,100,200,500,1000,2000]:
            x=pos(v)
            line([(x,118),(x,353)],gold if v==100 else grid,2 if v==100 else 1)
            num(x,375,f'{v:,}',gold if v==100 else subtle,15,0)
        for k,(x,y,r) in enumerate(dots):
            j=verdicts.index(r["verdict"])
            if i//8==k:
                dot(x,y,12+1.5*math.sin(i*tau/8),colors[j],1.6)
            markers(x,y,j,colors[j],6.2)
        focus=dots[i//8][2]
        words(34,407,"100 ms limit",19,gold,side=-1)
        words(802,407,f"{focus['players']:,} players    /    {focus['tick_p99']:,} ms    /    {focus['verdict'].upper()}",19,colors[verdicts.index(focus['verdict'])],side=1)
    for i in range(8*len(dots)):
        yield card(draw,i,(840,436)).convert('RGB')


def burst():
    data=json.load(gzip.open(stats/'openwater.json.gz'))
    rows=[]
    for n in [26000,27000,28000]:
        _,rolling,raw=series(data[f'{n}-452b788'])
        delay=worst=0.
        for tick in raw:
            delay=max(0.,delay+tick/40*1000-50)
            worst=max(worst,delay)
        rows.append((n,rolling,max(rolling),worst))
    assert [round(r[2],2) for r in rows]==[34.50,39.79,42.70]
    assert [round(r[3],2) for r in rows]==[0.,1.04,172.]
    def draw(i):
        ground(402)
        words(36,51,"The same route at three loads",29,white,0,"P052",side=-1)
        words(804,49,"40 Gbit/s model",19,gold,side=1)
        line([(32,69),(808,69)],dim)
        for x,val in [(81,'PLAYERS'),(355,'FIVE MINUTES'),(646,'PEAK'),(757,'QUEUE')]:
            words(x,101,val,14,sand,1.15)
        cursor=round(5980*i/120)
        for j,(n,values,peak,queue) in enumerate(rows):
            y=182+76*j
            if j:line([(32,y-72),(808,y-72)],grid,.9)
            num(119,y-24,f"{n:,}",white,20)
            def xy(t):return 144+425*t/5980,y-values[t]*1.4
            line([(144,y-56),(569,y-56)],gold,1.4)
            col=leaf if peak<=40 else rose
            line([xy(t) for t in range(0,len(values),3)],col,2.2)
            x,v=xy(cursor)
            line([(x,y-64),(x,y-1)],white,.8)
            dot(x,v,5,coal)
            dot(x,v,3.5,white)
            num(646,y-29,f"{peak:.2f}",col,20,0)
            num(757,y-29,f"{queue:.2f}",white,20,0)
            words(646,y-10,"Gbit/s",14,subtle)
            words(757,y-10,"ms",14,subtle)
        line([(32,343),(808,343)],dim)
        s=round((cursor+20)/20)
        words(36,377,f"Replay   {s//60}:{s%60:02d}",19,white,side=-1)
        words(804,377,"Peak rate over 1 s   /   Longest modeled wait",18,sand,side=1)
    for i in range(121):
        yield card(draw,i,(840,402)).convert('RGB')

def render(name,func,rate,loss,poster):
    d=Path(name)
    d.mkdir(exist_ok=True)
    for i,img in enumerate(func()):
        img.save(d/f"{i:03}.png",compress_level=1)
        if i==poster:
            img.save(name+".jpg",quality=96,subsampling=0)
    pipeline="split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=dither=none:diff_mode=rectangle"
    sp.run([ff,"-v","error","-nostdin","-y","-framerate",str(rate),"-threads","2","-i",str(d/"%03d.png"),"-frames:v",str(i+1),"-filter_complex_threads","2","-filter_complex",pipeline,"-loop","0",name+".gif"],check=True)
    if loss:
        sp.run([os.environ.get("GIFSICLE","gifsicle"),"-O3","--lossy="+str(loss),name+".gif","-o",name+".opt.gif"],check=True)
        os.replace(name+".opt.gif",name+".gif")
    print(name,i+1,Path(name+".gif").stat().st_size,flush=True)


if __name__=="__main__":
    if "tip" in sys.argv:render("tip",tip,12,28,18)
    if "glass" in sys.argv:render("glass",glass,18,0,0)
    if "atlas" in sys.argv:render("atlas",atlas,10,0,30)
    if "burst" in sys.argv:render("burst",burst,10,0,81)
    if "trials" in sys.argv:render("trials",trials,8,0,90)
    if "ports" in sys.argv:render("ports",ports,10,24,6)
