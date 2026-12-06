import Base

type Expr is Data:
  V{s: String}
  Num{x: F32}
  Add{x: Expr, y: Expr}
  Sub{x: Expr, y: Expr}
  Mul{x: Expr, y: Expr}
  Div{x: Expr, y: Expr}
  Sin{x: Expr}
  Abs{x: Expr}
  Flr{x: Expr}
  Frac{x: Expr}
  Expo{x: Expr}
  Small{x: Expr, y: Expr}
  Dist{x: Expr, y: Expr}
  Ramp{a: Expr, b: Expr, x: Expr}

def gl(e: Expr) -> String:
  match e:
    case V{s}: s
    case Num{x}: F32.show.dot(F32.show(x))
    case Add{a,b}: "(" ++ gl(a) ++ "+" ++ gl(b) ++ ")"
    case Sub{a,b}: "(" ++ gl(a) ++ "-" ++ gl(b) ++ ")"
    case Mul{a,b}: "(" ++ gl(a) ++ "*" ++ gl(b) ++ ")"
    case Div{a,b}: "(" ++ gl(a) ++ "/" ++ gl(b) ++ ")"
    case Sin{x}: "sin(" ++ gl(x) ++ ")"
    case Abs{x}: "abs(" ++ gl(x) ++ ")"
    case Flr{x}: "floor(" ++ gl(x) ++ ")"
    case Frac{x}: "fract(" ++ gl(x) ++ ")"
    case Expo{x}: "exp(" ++ gl(x) ++ ")"
    case Small{a,b}: "min(" ++ gl(a) ++ "," ++ gl(b) ++ ")"
    case Dist{a,b}: "length(vec2(" ++ gl(a) ++ "," ++ gl(b) ++ "))"
    case Ramp{a,b,x}: "smoothstep(" ++ gl(a) ++ "," ++ gl(b) ++ "," ++ gl(x) ++ ")"

def letf(name: String, e: Expr) -> String:
  "float " ++ name ++ "=" ++ gl(e) ++ ";\n"


def vertex() -> String:
  "#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}"

def fragment() -> String:
  "#version 300 es\nprecision highp float; uniform vec2 eye,res,beacon;uniform float zoom;out vec4 ink;\nvoid main(){vec2 p=eye+(gl_FragCoord.xy-res*.5)*vec2(1.,-1.)/zoom;vec2 tile=abs(fract(p/52.)-.5);float diamond=1.-smoothstep(.008,.033,abs(tile.x+tile.y-.48));float d=length(p-beacon);vec3 c=mix(vec3(.027,.16,.125),vec3(.17,.27,.17),diamond*.46);c+=vec3(.38,.23,.07)*(1.-smoothstep(.7,2.,abs(d-200.)));ink=vec4(c,1.);}"

def patron_vertex() -> String:
  "#version 300 es\nlayout(location=0) in vec4 patron;uniform vec2 eye,res;uniform float zoom,dpr;flat out vec2 style;void main(){gl_Position=vec4((patron.xy-eye)*zoom*vec2(2.,-2.)/res,0.,1.);gl_PointSize=(patron.z>.5?19.:14.)*dpr;style=patron.zw;}"

def patron_fragment() -> String:
  "#version 300 es\nprecision highp float;flat in vec2 style;out vec4 ink;void main(){vec2 p=gl_PointCoord*2.-1.;float head=length(p-vec2(0.,-.42))-.31;float coat=length((p-vec2(0.,.62))*vec2(1.,1.35))-.77;float d=min(head,coat);if(d>.03)discard;vec3 c=style.x>.5?vec3(1.,.84,.52):mix(vec3(.89,.45,.53),vec3(.56,.82,.73),style.y);ink=vec4(c,1.-smoothstep(-.06,.04,d));}"

# Each moving counter follows a Bend expression compiled to a GPU scalar.
def path(+index: U32) -> Expr:
  Sub{Num{0.76},Mul{Num{1.48},Frac{Add{Mul{V{"clock"},Num{0.32}},Num{(U32.to_f32(index) * 0.195 : F32)}}}}}

def raiders(n: Nat) -> String:
  match n:
    case 0n: ""
    case 1n+k:
      +i = U32.from_nat(k)
      raiders(k) ++ "if(hostile>" ++ U32.show(i) ++ ".){vec2 mob=p-vec2(" ++ gl(path(i)) ++
        ",(mod(" ++ U32.show(i) ++ ".,3.)-1.)*.225);float d=abs(mob.x)+abs(mob.y);c=mix(c,vec3(.85,.35,.29),1.-smoothstep(.046,.06,d));}\n"

def dealer_fragment() -> String:
  "#version 300 es\nprecision highp float;uniform vec2 res;uniform float clock,towers,hostile,lane,mode;out vec4 ink;\n" ++
  "float square(vec2 p,vec2 sz){vec2 q=abs(p)-sz;return length(max(q,0.))+min(max(q.x,q.y),0.);}" ++
  "void main(){vec2 p=(gl_FragCoord.xy/res-.5)*vec2(2.,1.1);float grain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*4375.54);vec3 c=vec3(.035,.21,.155)*(.84+.17*grain);float rail=abs(abs(p.y)-.41);c+=vec3(.38,.29,.12)*(1.-smoothstep(.003,.009,rail));" ++
  "float rows=abs(fract(p.y/.225+.5)-.5);c+=vec3(.08,.11,.07)*(1.-smoothstep(.015,.032,rows));float border=abs(abs(p.x)-.81);c+=vec3(.17,.12,.045)*(1.-smoothstep(.003,.012,border));" ++
  "for(int i=0;i<6;i++){if(float(i)>towers)break;vec2 q=p-vec2(-.78+.085*mod(float(i),2.),(floor(float(i)/2.)-1.)*.22);float base=square(q,vec2(.038,.056));float barrel=square(q-vec2(.045,0.),vec2(.036,.013));c=mix(c,vec3(.94,.74,.40),1.-smoothstep(.0,.006,min(base,barrel)));} " ++
  raiders(6n) ++
  "if(mode>.5){float advance=-.74+lane*.246;float flag=square(p-vec2(advance,.33),vec2(.02,.045));c=mix(c,vec3(.75,.92,.67),1.-smoothstep(0.,.008,flag));}ink=vec4(c,1.);}"
