import Base
import ./game.bend as Game
import ./wire.bend as Wire

type Blip is Data:
  Dot{id: U32, name: String, x: F32, y: F32, flags: U32}

# 64 x 64 cells of 160 units, addressed by twelve low-order bits.
type Grid is Data:
  Vacant{}
  Fork{lo: Grid, hi: Grid}
  Cell{dots: List<&2, Blip>}

def axis(v: F32) -> U32:
  F32.to_u32((v / 160.0 : F32))

def slot(x: F32, y: F32) -> U32:
  (axis(x) + axis(y) * 64 : U32)

def child(g: Grid, hi: Bool) -> Grid:
  match g:
    case Fork{a,b}: Bool.pick(Grid, hi, b, a)
    case _: Vacant{}

def branch(a: Grid, b: Grid, flipped: Bool) -> Grid:
  match flipped:
    case True{}: Fork{b, a}
    case False{}: Fork{a, b}

def bucket(g: Grid) -> List<&2, Blip>:
  match g:
    case Cell{dots}: dots
    case _: []

def insert(depth: Nat, +key: U32, +g: Grid, dot: Blip) -> Grid:
  match depth:
    case 0n: Cell{dot <> bucket(g)}
    case 1n+d:
      +hi = U32.is_ne(U32.and(key,1), 0)
      branch(insert(d, U32.shr(key), child(g, hi), dot), child(g, Bool.not(hi)), hi)

def at(depth: Nat, +key: U32, g: Grid) -> List<&2, Blip>:
  match depth:
    case 0n: bucket(g)
    case 1n+d: at(d, U32.shr(key), child(g, U32.is_ne(U32.and(key,1), 0)))

def place(p: Game.Pilot, g: Grid, +beacon: Game.Beacon) -> Grid:
  match p:
    case Game.Flying{id, name, Game.Ship{+x, +y, _, _, _}, _}:
      insert(12n, slot(x,y), g, Dot{id, name, x, y, Bool.to_u32(Game.in_range(beacon,x,y))})
    case _: g

def id_of(dot: Blip) -> U32:
  Dot{id, _, _, _, _} = dot
  id

def before(a: Blip, b: Blip) -> Bool:
  (id_of(a) <= id_of(b) : U32)

def collect(+n: Nat, +gx: U32, +gy: U32, +g: Grid, acc: List<&2, Blip>) -> List<&2, Blip>:
  match n:
    case 0n: acc
    case 1n+k:
      +i = U32.from_nat(k)
      +cx = (gx + U32.mod(i,3) - 1 : U32)
      +cy = (gy + U32.div(i,3) - 1 : U32)
      near = Bool.pick(List<&2,Blip>, (cx < 64 : U32) && (cy < 64 : U32),
        at(12n,(cx + cy * 64 : U32),g), [])
      collect(k,gx,gy,g,List.append(&2,Blip,near,acc))

# Observers in a cell share the same nine candidate buckets. Order them once
# per occupied cell so each observer can merge-diff against its previous IDs.
def cache(node: Grid, +all: Grid, +key: U32, +bit: U32) -> Grid:
  match node:
    case Vacant{}: Vacant{}
    case Cell{_}: Cell{List.sort(~Blip,~before,collect(9n,U32.and(key,63),U32.div(key,64),all,[]))}
    case Fork{a,b}:
      Fork{cache(a,all,key,U32.shl(bit)),cache(b,all,U32.or(key,bit),U32.shl(bit))}

def candidates(+grid: Grid) -> Grid:
  cache(grid,grid,0,1)

type Batch is Data:
  Records{count: U32, bytes: Wire.Span, frames: List<&2, Wire.Block>}

def push_full(full: Bool, +tick: U32, count: U32, bytes: Wire.Span, frames: List<&2, Wire.Block>) -> Batch:
  match full:
    case True{}: Records{0, Wire.Stop{}, Wire.state(tick,count,bytes) <> frames}
    case False{}: Records{count,bytes,frames}

def push(send: Bool, dot: Blip, b: Batch, tick: U32) -> Batch:
  match send dot b:
    case True{} Dot{n,_,x,y,f} Records{+count,bytes,fs}:
      push_full(U32.is_eq(count,95),tick,(count + 1 : U32),Wire.record(n,x,y,f,bytes),fs)
    case False{} _ batch: batch

type Match is Data:
  Matched{rest: List<&2,U32>, events: List<&2,Wire.Block>}

def enter_or_stay(cmp: Cmp, +id: U32, name: String, old: U32, rest: List<&2,U32>,
  tick: U32, events: List<&2,Wire.Block>, advance: List<&2,Wire.Block> -> Match) -> Match:
  match cmp:
    case LT{}: Matched{old <> rest,Wire.info(id,name) <> events}
    case EQ{}: Matched{rest,events}
    case GT{}: advance(Wire.leave(tick,old) <> events)

def match_id(old: List<&2,U32>, +id: U32, +name: String, +tick: U32, events: List<&2,Wire.Block>) -> Match:
  match old:
    case []: Matched{[],Wire.info(id,name) <> events}
    case +head <> +rest:
      enter_or_stay(U32.cmp(id,head),id,name,head,rest,tick,events,
        ev => match_id(rest,id,name,tick,ev))

def left(old: List<&2,U32>, +tick: U32, events: List<&2,Wire.Block>) -> List<&2,Wire.Block>:
  match old:
    case []: events
    case head <> rest: left(rest,tick,Wire.leave(tick,head) <> events)

type Scan is Data:
  Seen{old: List<&2,U32>, ids: List<&2,U32>, events: List<&2,Wire.Block>, batch: Batch}

def merged(m: Match, id: U32, ids: List<&2,U32>, batch: Batch) -> Scan:
  Matched{rest,ev} = m
  Seen{rest,id <> ids,ev,batch}

def observe(visible: Bool, transmit: Bool, dot: Blip, +tick: U32, scan: Scan) -> Scan:
  match visible dot scan:
    case True{} Dot{+n,name,px,py,f} Seen{old,ids,events,batch}:
      merged(match_id(old,n,name,tick,events),n,ids,push(transmit,Dot{n,"",px,py,f},batch,tick))
    case False{} _ s: s

type Snapshot is Data:
  View{known: List<&2,U32>, reliable: List<&2,Wire.Block>, states: List<&2,Wire.Block>}

def final_frames(b: Batch, tick: U32) -> List<&2,Wire.Block>:
  match b:
    case Records{0,_,fs}: fs
    case Records{n,bytes,fs}: Wire.state(tick,n,bytes) <> fs

# Candidates and prior memberships are both sorted. Visit each candidate
# once for distance, membership transitions, cadence and the wire record.
def scan(xs: List<&2,Blip>, +id: U32, +x: F32, +y: F32, +tick: U32, state: Scan) -> Snapshot:
  match xs state:
    case [] Seen{old,ids,changes,batch}:
      View{List.reverse(&2,U32,ids),left(old,tick,changes),final_frames(batch,tick)}
    case Dot{+n,name,+px,+py,f} <> tail seen:
      +d2 = Game.dist2(x,y,px,py)
      visible = U32.is_ne(n,id) && (d2 <= 24025.0 : F32)
      transmit = (d2 <= 2500.0 : F32) || U32.is_eq(U32.and((tick + n : U32),3),0)
      scan(tail,id,x,y,tick,observe(visible,transmit,Dot{n,name,px,py,f},tick,seen))

def view(g: Grid, +id: U32, +x: F32, +y: F32, +tick: U32, old: List<&2,U32>) -> Snapshot:
  scan(at(12n,slot(x,y),g),id,x,y,tick,Seen{old,[],[],Records{0,Wire.Stop{},[]}})

