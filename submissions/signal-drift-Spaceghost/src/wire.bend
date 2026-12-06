import Base
import ./words.bend as WideOps

def Bytes() -> Data:
  List<&2, U32>

# Packet fields stay numeric until the socket adapter writes them into the
# datagram. Concatenation shares both spans, including retransmission bodies.
type Span is Data:
  Stop{}
  Literal{bytes: Bytes}
  Chain{left: Span, right: Span}
  Little{width: U32, value: U32, tail: Span}
  Words{a: U32, b: U32, c: U32, d: U32, tail: Span}
  TripleByte{a: U32, b: U32, c: U32, d: U32, tail: Span}

type Block is Data:
  B{size: U32, span: Span}

type Delivery is Data:
  To{ip: U32, port: U32, packets: List<&2,Span>}

def send_batch(socket: Socket, deliveries: List<&2,Delivery>) -> IO(Socket):
  import "./send_batch.c"
  import "./send_batch.js"

type Datagram is Data:
  From{ip: U32, port: U32, bytes: Bytes}

def read_batch(socket: Socket) -> IO(Socket & List<&2,Datagram>):
  import "./read_batch.c"
  import "./read_batch.js"

def tune(socket: Socket) -> IO(Socket):
  import "./read_batch.c"
  import "./read_batch.js"

def u16(+v: U32, tail: Bytes) -> Bytes:
  U32.and(v, 255) <> U32.and(WideOps.right(v, 8), 255) <> tail

def u32(+v: U32, tail: Bytes) -> Bytes:
  u16(v, u16(WideOps.right(v, 16), tail))

def u64(v: WideOps.Wide, tail: Bytes) -> Bytes:
  WideOps.W{lo, hi} = v
  u32(lo, u32(hi, tail))

def f32(v: F32, tail: Bytes) -> Bytes:
  u32(F32.bits(v), tail)

def le16(a: U32, b: U32) -> U32:
  (a + WideOps.left(b, 8) : U32)

def le32(a: U32, b: U32, c: U32, d: U32) -> U32:
  (le16(a, b) + WideOps.left(le16(c, d), 16) : U32)

def float(bits: U32) -> F32:
  U32{w} = bits
  F32{w}

def size(bytes: Bytes) -> U32:
  U32.from_nat(List.length(&2, U32, bytes))

def append(xs: Bytes, ys: Bytes) -> Bytes:
  List.append(&2, U32, xs, ys)

def expand(span: Span, tail: Bytes) -> Bytes:
  match span:
    case Stop{}: tail
    case Literal{bytes}: append(bytes,tail)
    case Chain{left,right}: expand(left,expand(right,tail))
    case Little{1,v,rest}: v <> expand(rest,tail)
    case Little{2,v,rest}: u16(v,expand(rest,tail))
    case Little{_,v,rest}: u32(v,expand(rest,tail))
    case Words{a,b,c,d,rest}: u32(a,u32(b,u32(c,u32(d,expand(rest,tail)))))
    case TripleByte{a,b,c,d,rest}: u32(a,u32(b,u32(c,d <> expand(rest,tail))))

def frame(op: U32, +len: U32, payload: Bytes) -> Block:
  B{(len + 3 : U32),Literal{u16((len + 1 : U32),op <> payload)}}

def ascii(s: String) -> Bytes:
  match s:
    case SNil{}: []
    case SCon{Chr{v}, t}: v <> ascii(t)

def str(+s: String, tail: Bytes) -> Bytes:
  U32.from_nat(String.length(s)) <> append(ascii(s), tail)

def allowed(+c: U32) -> Bool:
  ((c >= 48 : U32) && (c <= 57 : U32)) || ((c >= 65 : U32) && (c <= 90 : U32)) ||
    ((c >= 97 : U32) && (c <= 122 : U32)) || U32.is_eq(c, 32) || U32.is_eq(c, 45) ||
    U32.is_eq(c, 46) || U32.is_eq(c, 95)

def clean(bytes: Bytes) -> String:
  match bytes:
    case []: ""
    case +c <> rest:
      +t = clean(rest)
      Bool.pick(String, allowed(c), SCon{Chr{c}, t}, t)

def name(+s: String, id: U32) -> String:
  +n = U32.from_nat(String.length(s))
  Bool.pick(String, (n > 0 : U32) && (n <= 16 : U32), s, "Pilot" ++ U32.show(id))

type Input is Data:
  Hello{name: String}
  Steer{seq: U32, dx: F32, dy: F32}
  Use{seq: U32}
  Layer{layer: U32}
  TableAction{seq: U32, kind: U32, command: U32}
  Extension{}
  Invalid{}

def check_name(ok: Bool, bytes: Bytes) -> Input:
  match ok:
    case True{}: Hello{clean(bytes)}
    case False{}: Invalid{}

def decode(op: U32, data: Bytes) -> Input:
  match op data:
    case 1 n <> +rest: check_name(U32.is_eq(n, size(rest)), rest)
    case 2 a <> b <> c <> d <> e <> f <> g <> h <> i <> j <> k <> l <> []:
      Steer{le32(a,b,c,d), float(le32(e,f,g,h)), float(le32(i,j,k,l))}
    case 3 a <> b <> c <> d <> []: Use{le32(a,b,c,d)}
    case 4 _ <> _ <> _ <> _ <> layer <> []: Layer{layer}
    case 164 a <> b <> c <> d <> kind <> cmd <> []: TableAction{le32(a,b,c,d),kind,cmd}
    case code _: Bool.pick(Input, (code >= 160 : U32), Extension{}, Invalid{})

# Split only complete frames. Zero length and any trailing bytes are invalid.
def decode_frames(fuel: Nat, data: Bytes) -> List<&2, Input>:
  match fuel data:
    case _ Nil{}: []
    case 1n+more a <> b <> op <> +rest:
      +n = le16(a,b)
      +payload = U32.to_nat((n - 1 : U32))
      ok = (n > 0 : U32) && ((n - 1 : U32) <= size(rest) : U32)
      cmd = Bool.pick(Input, ok, decode(op, List.take(&2, U32, rest, payload)), Invalid{})
      cmd <> decode_frames(more, List.drop(&2, U32, rest, payload))
    case _ _: [Invalid{}]

def welcome(id: U32, tick: U32, x: F32, y: F32, +s: String) -> Block:
  frame(129, (17 + U32.from_nat(String.length(s)) : U32), u32(id, u32(tick, f32(x, f32(y, str(s, []))))))

def info(id: U32, +s: String) -> Block:
  frame(132, (5 + U32.from_nat(String.length(s)) : U32), u32(id, str(s, [])))

def leave(tick: U32, id: U32) -> Block:
  frame(131, 10, u32(tick, u16(1, u32(id, []))))

def result(seq: U32, outcome: U32, balance: WideOps.Wide) -> Block:
  frame(133, 14, u32(seq, u16(outcome, u64(balance, []))))

def hotspot(tick: U32, x: F32, y: F32) -> Block:
  frame(134, 16, u32(tick, f32(x, f32(y, f32(200.0, [])))))

def end(tick: U32, seq: U32, x: F32, y: F32, flags: U32) -> Block:
  B{21,Little{2,19,Little{1,135,Words{tick,seq,F32.bits(x),F32.bits(y),Little{2,flags,Stop{}}}}}}

def reject(op: U32, reason: U32) -> Block:
  frame(136, 2, [op, reason])

def record(id: U32, x: F32, y: F32, flags: U32, tail: Span) -> Span:
  TripleByte{id,F32.bits(x),F32.bits(y),flags,tail}

def state(tick: U32, +count: U32, records: Span) -> Block:
  +len = (7 + count * 13 : U32)
  B{(len + 2 : U32),Little{2,len,Little{1,130,Little{4,tick,Little{2,count,records}}}}}
