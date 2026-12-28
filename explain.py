import math as m, json,gzip,sys,cairo,os,random,statistics
D=json.load(gzip.open(os.environ['HC']+'/research/scaling/load.json.gz'))
seeds=[121010970,718494030,148577804,627183023]
lines={}
for j in seeds:
 for order in ['before','after']:
  run=D[f'{j}-gradual-{order}']
  cpu=[(c-i-d)/1e6 for _,c,i,d in run['nanoseconds']]
  p=[(a+28*b)*8e-9 for a,b in run['traffic']]
  traffic=[sum(p[i-19:i+1]) for i in range(19,len(p))]
  lines[j,order]=[statistics.mean(cpu),max(traffic),traffic]
print([(key,v[:2]) for key,v in lines.items()],file=sys.stderr,flush=True)
w,h=1280,720
bg='101E21';ink='FBF2D8';muted='B3C8C4';gold='FFCA77';mint='68E4C4';red='FF987B';slate='34494C'
def color(code,a=1):
 c.set_source_rgba(*[int(code[j:j+2],16)/255 for j in (0,2,4)],a)
def text(x,y,msg,size,col=ink,bold=False,serif=False,align=0):
 c.select_font_face('Liberation Serif' if serif else 'Liberation Sans',0,1 if bold else 0);c.set_font_size(size)
 ww=c.text_extents(msg)[2]
 if x+ww*(1-align)>1274 or x-ww*align<0:raise ValueError((msg,ww))
 color(col);c.move_to(x-ww*align,y);c.show_text(msg)
def box(x,y,w,h,col,alpha=1):
 color(col,alpha);c.rectangle(x,y,w,h);c.fill()
def line(x,y,x2,y2,col,width=2):
 color(col);c.set_line_width(width);c.move_to(x,y);c.line_to(x2,y2);c.stroke()
def circle(x,y,r,col,alpha=1):
 color(col,alpha);c.arc(x,y,r,0,2*m.pi);c.fill()
def title(i,heading,sub):
 text(60,55,'HELL CASINO    /    SERVER NOTES',18,gold,True)
 text(1220,55,'0%d    /    04'%i,18,muted,True,align=1)
 text(58,123,heading,51,ink,True,True)
 text(60,167,sub,24,muted)
def foot(s):
 line(60,620,1220,620,slate);text(60,665,s,24,ink)
 box(60,695,1160,3,slate);box(60,695,1160*t/33,3,gold)
def curve(x):return min(1,max(0,x))**2*(3-2*min(1,max(0,x)))
rng=random.Random(3)
dots=[(rng.random(),rng.random(),rng.uniform(0,6)) for _ in range(380)]
for n in range(660):
 t=n/20
 surface=cairo.ImageSurface(cairo.FORMAT_RGB24,w,h);c=cairo.Context(surface);box(0,0,w,h,bg)
 if t<6:
  title(1,'Where do the crowds go?', 'A new hotspot sends thousands of players towards the same cashier.')
  for a in range(4):
   line(115,235+111*a,655,235+111*a,slate)
   line(115+180*a,235,115+180*a,568,slate)
   for b in range(4):box(108+180*a,228+111*b,14,14,gold)
  f=curve((t-.5)/5)
  for i,(u,v,r) in enumerate(dots[:170]):
   x=115+180*f+16*m.cos(r)+41*(u-.5)
   y=346+55*(v-.5)+13*m.sin(r)
   circle(x,y,3,mint,.85)
  circle(295,346,45+5*m.sin(t*4),gold,.15)
  text(760,255,'16 cashier exchanges',32,gold,True)
  text(760,308,'A jump between neighbours',25)
  text(760,342,'runs along a straight aisle.',25)
  text(760,435,'Spacing the boarding parties',25)
  text(760,469,'helps keep the starting crowd',25)
  text(760,503,'away from the cart.',25)
  foot('Illustration of a single jump. Every exchange belongs to the same world.')
 elif t<13:
  title(2,'Who needs an update?', 'The server looks up nearby rows and checks the exact distance at the edges.')
  cx,cy=350,392
  for i in range(13):box(63,195+i*31,573,29,slate,.48)
  for j in range(-5,6):
   dx=m.sqrt(max(0,175**2-(abs(j)*31+15)**2));box(cx-dx,cy+j*31-14,dx*2,28,mint,.10)
  for r,col in [(175,gold),(58,mint)]:
   color(col);c.arc(cx,cy,r,0,2*m.pi);c.set_line_width(2);c.stroke()
  for u,v,r in dots:
   x=85+530*u+16*m.sin(t+r);y=213+361*v+12*m.cos(t+r)
   d=m.hypot(x-cx,y-cy)
   circle(x,y,3.7,mint if d<=58 else gold if d<=175 else muted,1 if d<=58 else .72+.27*m.cos(4*t) if d<=175 else .26)
  circle(cx,cy,8,ink)
  for j,(msg,desc,col) in enumerate([('Within 50 units','Every tick   /   20 updates per second',mint),('Out to 150 units','Every fourth tick   /   5 per second',gold),('Shared rows','Encode once for nearby viewers.',ink)]):
   text(710,260+125*j,msg,33,col,True);text(710,301+125*j,desc,25,muted)
  foot('Illustration of one viewer. All players still get a tick marker on every tick.')
 elif t<26:
  title(3,'Five minutes at 28,000 players','Local replay   /   PR #18 route   /   seed 718494030   /   rolling one-second IPv4 demand')
  f=min((t-13)/11,1)
  x0,y0=115,562
  for i in range(0,51,10):
   y=y0-6.1*i;line(x0,y,1210,y,slate if i!=40 else gold,1)
   text(92,y+7,str(i),19,muted,align=1)
  text(65,225,'Gbit/s',18,muted)
  for i in range(6):text(x0+219*i,596,'%d min'%i,18,muted,align=.5)
  for i,(key,col,label) in enumerate([('before',red,'Original'),('after',mint,'Revised')]):
   data=lines[718494030,key][2];hi=int((len(data)-1)*f)
   xx=500+350*i;box(xx,207,27,5,col);text(xx+42,218,label+'   %.2f peak'%max(data[:hi+1]),23,col,True)
   color(col);c.set_line_width(2.8)
   for k in range(0,hi+1,3):
    x=x0+k*1095/(len(data)-1);y=y0-data[k]*6.1
    if k==0:c.move_to(x,y)
    else:c.line_to(x,y)
   c.stroke();circle(x,y,5,col)
  foot('The gold line marks 40 Gbit/s. On this route the revised peak stays below it.')
 else:
  title(4,'What changed across four routes?', 'Each build delivered 168 million tick markers in each five-minute replay.')
  for j,(name,unit,k,top) in enumerate([('Estimated server CPU','ms per tick',0,60),('Mean of peak rates','Gbit/s',1,50)]):
   x=62+j*600
   text(x,252,name,33,ink,True);text(x,290,unit,22,muted)
   means=[]
   for i,(key,col,label) in enumerate([('before',red,'Original'),('after',mint,'Revised')]):
    val=statistics.mean(lines[seed,key][k] for seed in seeds);means.append(val)
    y=350+i*86;text(x,y,label,22,col);text(x+502,y,'%.2f'%val,27,col,True,align=1)
    box(x,y+18,500,14,slate);box(x,y+18,500*val/top*curve((t-26-i*.4)/1.3),14,col)
   text(x,550,'%.1f%% lower'%((1-means[1]/means[0])*100),42,mint,True,True)
  foot('Three revised peaks exceeded 40 Gbit/s. The official result remains 22,000 players.')
 if n in (80,180,486,580):surface.write_to_png('chart%d.png'%n)
 sys.stdout.buffer.write(surface.get_data())
