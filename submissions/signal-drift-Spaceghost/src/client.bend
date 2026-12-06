import Base
import ./wire.bend as Wire
import ./game.bend as Game
import ./poker.bend as Poker

type Contact is Data:
  Unknown{}
  Contact{id: U32, name: String, x: F32, y: F32, visible: Bool, flags: U32}

def Book() -> Data:
  Map<&2,Contact>

type Cockpit is Data:
  ShipStatus{id: U32, tick: U32, x: F32, y: F32, inside: U32}

type Signal is Data:
  Signal{bx: F32, by: F32, charge: U32, tier: U32, low: U32, high: U32, last: U32}

type HandView is Data:
  HandView{status: U32, kind: U32, phase: U32, choice: U32, outcome: U32, rank: U32, other: U32,
    foe: U32, stack: U32, towers: U32, wave: U32, pot: U32, lane: U32, my: Wire.Bytes, board: Wire.Bytes, opp: Wire.Bytes}

type Ticket is Data:
  Ticket{chips: U32, hand: HandView, error: U32}

def foyer() -> HandView:
  HandView{0,0,0,0,0,255,255,0,0,0,0,0,0,[],[],[]}


type Model is Data:
  Model{ship: Cockpit, signal: Signal, book: Book, ticket: Ticket}

type Client is Data:
  Client{model: Model, consumed: U32}

def start() -> Client:
  Client{Model{ShipStatus{0,0,0.0,0.0,0},Signal{0.0,0.0,0,6,0,0,0},MTip{},Ticket{0,foyer,0}},0}

def positioned(found: Book & Contact, key: String, x: F32, y: F32, flags: U32) -> Book:
  match found:
    case Tuple{book,Contact{id,name,_,_,_,_}}: Map.set(&2,Contact,book,key,Contact{id,name,x,y,True{},flags})
    case Tuple{book,Unknown{}}: book

# Browser receives give this decoder a read-only Uint8Array. A complete frame
# and its record count are bounds-checked before any unchecked reads. The
# @unsafe annotations let independent reads borrow the same immutable array.
def byte(a: Array<U32>, i: U32) -> U32:
  Pair.snd(Array<U32>,U32,Array.get_unchecked(U32,a,i))

@unsafe
def half(+a: Array<U32>, +i: U32) -> U32:
  Wire.le16(byte(a,i),byte(a,(i + 1 : U32)))

@unsafe
def word(+a: Array<U32>, +i: U32) -> U32:
  Wire.le32(byte(a,i),byte(a,(i + 1 : U32)),byte(a,(i + 2 : U32)),byte(a,(i + 3 : U32)))

@unsafe
def positions(n: Nat, +a: Array<U32>, +i: U32, book: Book) -> Book:
  match n:
    case 0n: book
    case 1n+k:
      +key = U32.show(word(a,i))
      next = positioned(Map.get(Contact,Unknown{},book,key),key,Wire.float(word(a,(i + 4 : U32))),
        Wire.float(word(a,(i + 8 : U32))),byte(a,(i + 12 : U32)))
      positions(k,a,(i + 13 : U32),next)

@unsafe
def leaves(n: Nat, +a: Array<U32>, +i: U32, book: Book) -> Book:
  match n:
    case 0n: book
    case 1n+k: leaves(k,a,(i + 4 : U32),Map.del(&2,Contact,book,U32.show(word(a,i))))

@unsafe
def name(n: Nat, +a: Array<U32>, +i: U32) -> String:
  match n:
    case 0n: ""
    case 1n+k:
      +c = byte(a,i)
      +rest = name(k,a,(i + 1 : U32))
      Bool.pick(String,Wire.allowed(c),SCon{Chr{c},rest},rest)

def positioned_frame(valid: Bool, count: U32, a: Array<U32>, i: U32, model: Model) -> Model:
  match valid model:
    case True{} Model{me,sig,book,ticket}: Model{me,sig,positions(U32.to_nat(count),a,i,book),ticket}
    case False{} m: m

def leave_frame(valid: Bool, count: U32, a: Array<U32>, i: U32, model: Model) -> Model:
  match valid model:
    case True{} Model{me,sig,book,ticket}: Model{me,sig,leaves(U32.to_nat(count),a,i,book),ticket}
    case False{} m: m

@unsafe
def cards(n: Nat, +a: Array<U32>, +i: U32) -> Wire.Bytes:
  match n:
    case 0n: []
    case 1n+k: byte(a,i) <> cards(k,a,(i + 1 : U32))

def length_at(inside: Bool, a: Array<U32>, i: U32) -> U32:
  match inside:
    case True{}: U32.min(byte(a,i),7)
    case False{}: 0

@unsafe
def field_len(+a: Array<U32>, +i: U32, +end: U32) -> U32:
  U32.min(length_at((i < end : U32),a,i),(end - U32.min(end,(i + 1 : U32)) : U32))

@unsafe
def sheet(+a: Array<U32>, +i: U32, len: U32) -> HandView:
  +end = (i + len : U32)
  +first = (i + 28 : U32)
  +x = field_len(a,first,end)
  +second = (first + x + 1 : U32)
  +y = field_len(a,second,end)
  +third = (second + y + 1 : U32)
  +z = field_len(a,third,end)
  HandView{byte(a,i),byte(a,(i + 1 : U32)),byte(a,(i + 2 : U32)),byte(a,(i + 3 : U32)),
    byte(a,(i + 4 : U32)),byte(a,(i + 5 : U32)),byte(a,(i + 6 : U32)),word(a,(i + 8 : U32)),
    word(a,(i + 12 : U32)),half(a,(i + 16 : U32)),half(a,(i + 18 : U32)),word(a,(i + 20 : U32)),
    word(a,(i + 24 : U32)),cards(U32.to_nat(x),a,(first + 1 : U32)),
    cards(U32.to_nat(y),a,(second + 1 : U32)),cards(U32.to_nat(z),a,(third + 1 : U32))}


@unsafe
def handle(op: U32, +a: Array<U32>, +i: U32, +len: U32, model: Model) -> Model:
  match op model:
    case 129 Model{_,sig,book,ticket}:
      Model{ShipStatus{word(a,i),word(a,(i + 4 : U32)),Wire.float(word(a,(i + 8 : U32))),
        Wire.float(word(a,(i + 12 : U32))),0},sig,book,ticket}
    case 130 m:
      +count = half(a,(i + 4 : U32))
      positioned_frame(U32.is_eq((6 + count * 13 : U32),len),count,a,(i + 6 : U32),m)
    case 131 m:
      +count = half(a,(i + 4 : U32))
      leave_frame(U32.is_eq((6 + count * 4 : U32),len),count,a,(i + 6 : U32),m)
    case 132 Model{me,sig,book,ticket}:
      +id = word(a,i)
      n = U32.min(byte(a,(i + 4 : U32)),(len - 5 : U32))
      who = name(U32.to_nat(n),a,(i + 5 : U32))
      Model{me,sig,Map.set(&2,Contact,book,U32.show(id),Contact{id,who,0.0,0.0,False{},0}),ticket}
    case 133 Model{ShipStatus{id,+tick,x,y,fi},Signal{bx,by,charge,_,_,_,_},book,ticket}:
      Model{ShipStatus{id,tick,x,y,fi},Signal{bx,by,charge,half(a,(i + 4 : U32)),
        word(a,(i + 6 : U32)),word(a,(i + 10 : U32)),tick},book,ticket}
    case 134 Model{me,Signal{_,_,charge,tier,lo,hi,last},book,ticket}:
      Model{me,Signal{Wire.float(word(a,(i + 4 : U32))),Wire.float(word(a,(i + 8 : U32))),charge,tier,lo,hi,last},book,ticket}
    case 135 Model{ShipStatus{id,_,_,_,_},sig,book,ticket}:
      Model{ShipStatus{id,word(a,i),Wire.float(word(a,(i + 8 : U32))),Wire.float(word(a,(i + 12 : U32))),
        byte(a,(i + 16 : U32))},sig,book,ticket}
    case 160 Model{me,Signal{bx,by,_,tier,lo,hi,last},book,ticket}:
      Model{me,Signal{bx,by,word(a,i),tier,lo,hi,last},book,ticket}
    case 163 Model{me,sig,book,Ticket{_,h,e}}: Model{me,sig,book,Ticket{word(a,i),h,e}}
    case 165 Model{me,sig,book,Ticket{n,_,_}}: Model{me,sig,book,Ticket{n,sheet(a,i,len),0}}
    case 166 Model{me,sig,book,Ticket{n,h,_}}: Model{me,sig,book,Ticket{n,h,byte(a,i)}}
    case _ m: m

def minimum(op: U32) -> U32:
  match op:
    case 129: 17
    case 130: 6
    case 131: 6
    case 132: 5
    case 133: 14
    case 134: 16
    case 135: 18
    case 160: 4
    case 163: 4
    case 165: 31
    case 166: 1
    case _: 0

def checked(ok: Bool, op: U32, a: Array<U32>, i: U32, len: U32, model: Model) -> Model:
  match ok:
    case True{}: handle(op,a,i,len,model)
    case False{}: model

def complete(ok: Bool, i: U32, model: Model, resume: Model -> Client) -> Client:
  match ok:
    case True{}: resume(model)
    case False{}: Client{model,i}

def prefix(present: Bool, a: Array<U32>, i: U32) -> U32:
  match present:
    case True{}: half(a,i)
    case False{}: 0

@unsafe
def apply_frame(+a: Array<U32>, +i: U32, +n: U32, model: Model) -> Model:
  +op = byte(a,(i + 2 : U32))
  +len = (n - 1 : U32)
  checked((n > 0 : U32) && (len >= minimum(op) : U32),op,a,(i + 3 : U32),len,model)

@unsafe
def frames(fuel: Nat, +a: Array<U32>, +i: U32, +left: U32, model: Model) -> Client:
  match fuel:
    case 0n: Client{model,i}
    case 1n+k:
      +present = (left >= 3 : U32)
      +len = prefix(present,a,i)
      +stride = (len + 2 : U32)
      complete(present && (stride <= left : U32),i,model,m =>
        frames(k,a,(i + stride : U32),(left - stride : U32),apply_frame(a,i,len,m)))

def feed(c: Client, a: Array<U32>, size: U32) -> Client:
  Client{model,_} = c
  +n = size
  frames(U32.to_nat(n),a,0,n,model)


def contacts(s: Client) -> List<&2,Contact>:
  Client{Model{_,_,book,_},_} = s
  Map.values(&2,Contact,book)

def payload(b: Wire.Block) -> Wire.Bytes:
  Wire.B{_,span} = b
  Wire.expand(span,[])

def hello(name: String) -> Wire.Bytes:
  +s = String.take(Wire.clean(Wire.ascii(name)),16n)
  payload(Wire.frame(1,(1 + U32.from_nat(String.length(s)) : U32),Wire.str(s,[])))

def move(seq: U32, dx: F32, dy: F32) -> Wire.Bytes:
  payload(Wire.frame(2,12,Wire.u32(seq,Wire.f32(dx,Wire.f32(dy,[])))))

def scan(seq: U32) -> Wire.Bytes:
  payload(Wire.frame(3,4,Wire.u32(seq,[])))

def action(seq: U32, kind: U32, cmd: U32) -> Wire.Bytes:
  payload(Wire.frame(164,6,Wire.u32(seq,[kind,cmd])))

def rank_name(v: U32) -> String:
  Poker.category(v)

def street(kind: U32, +phase: U32) -> String:
  match kind phase:
    case _ 4: "Showdown"
    case 0 0: "Preflop"
    case 0 1: "Flop"
    case 0 2: "Turn"
    case 0 _: "River"
    case _ _: "Street " ++ U32.show((phase + 2 : U32))

def artifact(tier: U32) -> String:
  match tier:
    case 0: "Single cherry"
    case 1: "Twin lemons"
    case 2: "Triple bells"
    case 3: "Golden goose"
    case 4: "Velvet crown"
    case 5: "Own the chandelier"
    case _: "Give the wheel a spin"

def range(s: Client) -> U32:
  Client{Model{ShipStatus{_,_,x,y,_},Signal{bx,by,_,_,_,_,_},_,_},_} = s
  F32.to_u32(F32.sqrt(Game.dist2(x,y,bx,by)))

def restored(n: U32) -> U32:
  U32.div(n,24)

def charge(n: U32) -> U32:
  U32.mod(n,24)

