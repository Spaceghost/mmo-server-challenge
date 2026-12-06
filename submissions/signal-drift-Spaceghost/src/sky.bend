import Base

# A scalar shader expression. Bend constructs the material once at build time;
# WebGL2 evaluates the emitted GLSL for each pixel of the flight display.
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

def hash(+x: Expr, +y: Expr, offset: F32) -> Expr:
  Frac{Mul{Num{4375.5453},Sin{Add{Add{Mul{x,Num{12.9898}},Mul{y,Num{78.233}}},Num{offset}}}}}

def stars() -> String:
  letf("cx",Flr{Div{V{"x"},Num{13.0}}}) ++ letf("cy",Flr{Div{V{"y"},Num{13.0}}}) ++
  letf("rx",hash(V{"cx"},V{"cy"},4.3)) ++ letf("ry",hash(V{"cx"},V{"cy"},9.1)) ++
  letf("sx",Sub{Frac{Div{V{"x"},Num{13.0}}},Add{Num{0.14},Mul{Num{0.72},V{"rx"}}}}) ++
  letf("sy",Sub{Frac{Div{V{"y"},Num{13.0}}},Add{Num{0.14},Mul{Num{0.72},V{"ry"}}}}) ++
  letf("star",Mul{Sub{Num{1.0},Ramp{Num{0.018},Num{0.072},Dist{V{"sx"},V{"sy"}}}},
    Mul{V{"ry"},Add{Num{0.35},Mul{Num{0.65},V{"rx"}}}}})

def surface() -> String:
  letf("x",V{"pos.x"}) ++ letf("y",V{"pos.y"}) ++ stars() ++
  letf("fold",Add{Sin{Mul{V{"x"},Num{0.024}}},Sin{Add{Mul{V{"y"},Num{0.018}},Sin{Mul{V{"x"},Num{0.011}}}}}}) ++
  letf("mist",Expo{Mul{Num{F32.neg(1.7)},Abs{Add{V{"fold"},Sin{Mul{Add{V{"x"},V{"y"}},Num{0.006}}}}}}}) ++
  letf("gridD",Small{Abs{Sub{Frac{Div{V{"x"},Num{50.0}}},Num{0.5}}},
                      Abs{Sub{Frac{Div{V{"y"},Num{50.0}}},Num{0.5}}}}) ++
  letf("grid",Sub{Num{1.0},Ramp{Num{0.001},Num{0.012},V{"gridD"}}}) ++
  letf("r",Dist{Sub{V{"x"},V{"beacon.x"}},Sub{V{"y"},V{"beacon.y"}}}) ++
  letf("ring",Sub{Num{1.0},Ramp{Num{0.3},Num{1.9},Abs{Sub{V{"r"},Num{200.0}}}}}) ++
  letf("phase",Frac{Sub{Div{V{"r"},Num{48.0}},Mul{V{"clock"},Num{0.35}}}}) ++
  letf("halo",Mul{Expo{Div{V{"r"},Num{F32.neg(110.0)}}},
    Add{Num{0.25},Mul{Num{0.75},Sub{Num{1.0},Ramp{Num{0.0},Num{0.09},V{"phase"}}}}}}) ++
  letf("core",Expo{Div{V{"r"},Num{F32.neg(6.0)}}}) ++
  letf("pulse",Mul{Sub{Num{1.0},Ramp{Num{0.0},Num{2.0},
    Abs{Sub{Dist{Sub{V{"x"},V{"eye.x"}},Sub{V{"y"},V{"eye.y"}}},Mul{V{"scanAge"},Num{140.0}}}}}},
    Sub{Num{1.0},Ramp{Num{0.0},Num{1.0},V{"scanAge"}}}})

def vertex() -> String:
  "#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}"

def fragment() -> String:
  "#version 300 es\nprecision highp float;\nuniform vec2 eye,beacon,res; uniform float zoom,clock,scanAge; out vec4 ink;\nvoid main(){vec2 pos=eye+(gl_FragCoord.xy-res*.5)*vec2(1.,-1.)/zoom;\n" ++
  surface() ++
  "vec3 sky=vec3(.082,.029,.096)+mist*vec3(.14,.045,.11)+grid*vec3(.12,.075,.08);\n" ++
  "sky+=star*vec3(.76,.87,1.)+(ring*.68+halo*.40+core)*vec3(1.,.59,.24)+pulse*vec3(.15,.64,.61);\n" ++
  "float a=atan(pos.y-beacon.y,pos.x-beacon.x)/6.2831853+.5;float pocket=floor(a*37.);float band=1.-smoothstep(15.,17.,abs(r-182.));vec3 felt=pocket<1.?vec3(.05,.39,.26):mix(vec3(.11,.065,.12),vec3(.59,.115,.21),mod(pocket,2.));sky=mix(sky,felt,band*.86);ink=vec4(sky,1.);}"

# One point sprite per visible ship. Rotation only changes the local pilot's
# silhouette. The positions in this batch are authoritative STATE positions.
def ship_vertex() -> String:
  "#version 300 es\nlayout(location=0) in vec4 ship; uniform vec2 eye,res; uniform float zoom,dpr; flat out vec2 style; void main(){gl_Position=vec4((ship.xy-eye)*zoom*vec2(2.,-2.)/res,0.,1.);gl_PointSize=(ship.z>.5?29.:16.)*dpr;style=ship.zw;}"

def ship_fragment() -> String:
  "#version 300 es\nprecision highp float; flat in vec2 style; uniform float angle; out vec4 ink; void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>.94)discard;float t=atan(p.y,p.x);vec3 chip=style.x>.5?vec3(1.,.78,.40):mix(vec3(.96,.39,.60),vec3(.42,.92,.78),style.y);float stripe=step(0.,sin(t*8.))*step(.66,r);chip=mix(chip,vec3(.24,.09,.23),stripe*.85);chip*=1.-.45*(1.-smoothstep(.015,.045,abs(r-.55)));ink=vec4(chip,1.-smoothstep(.86,.94,r));}"
