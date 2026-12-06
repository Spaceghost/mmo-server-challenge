import Base
import ./words.bend as WideOps
import ./wire.bend as Wire
import ./tables.bend as Tables
import ./house.bend as House

type Beacon is Data:
  At{x: F32, y: F32}

type Flight is Data:
  Ship{x: F32, y: F32, dx: F32, dy: F32, seq: U32}

type Radio is Data:
  Rig{used: Bool, last: U32, balance: WideOps.Wide, rng: U32, wallet: Tables.Wallet, seat: House.Seat}

type Pilot is Data:
  Lobby{}
  Flying{id: U32, name: String, flight: Flight, radio: Radio}
  Gone{}

type Turn is Data:
  Events{pilot: Pilot, reliable: List<&2, Wire.Block>, charge: U32}

def dist2(x: F32, y: F32, bx: F32, by: F32) -> F32:
  +dx = (x - bx : F32)
  +dy = (y - by : F32)
  (dx * dx + dy * dy : F32)

def in_range(b: Beacon, x: F32, y: F32) -> Bool:
  At{bx, by} = b
  (dist2(x, y, bx, by) <= 40000.0 : F32)

def unit(+dx: F32, +dy: F32, +len: F32) -> F32 & F32:
  ok = (len > 0.000001 : F32) && (F32.bits(len) < 2139095040 : U32)
  Bool.pick(F32 & F32, ok, ((dx / len : F32), (dy / len : F32)), (0.0, 0.0))

def steer(f: Flight, seq: U32, dir: F32 & F32) -> Flight:
  Ship{x, y, _, _, _} = f
  (dx, dy) = dir
  Ship{x, y, dx, dy, seq}

def step(f: Flight) -> Flight:
  Ship{x, y, +dx, +dy, seq} = f
  Ship{F32.clamp((x + dx * 5.0 : F32), 0.0, 10000.0),
       F32.clamp((y + dy * 5.0 : F32), 0.0, 10000.0), dx, dy, seq}

def rarity(+r: U32) -> U32:
  Bool.pick(U32, (r < 600 : U32), 0, Bool.pick(U32, (r < 850 : U32), 1,
    Bool.pick(U32, (r < 950 : U32), 2, Bool.pick(U32, (r < 990 : U32), 3,
    Bool.pick(U32, (r < 999 : U32), 4, 5)))))

def reward(r: U32) -> U32:
  match r:
    case 0: 1
    case 1: 5
    case 2: 25
    case 3: 100
    case 4: 1000
    case _: 10000

def scan(ok: Bool, id: U32, s: String, f: Flight, r: Radio, seq: U32, tick: U32, b: Beacon) -> Turn:
  match ok f r:
    case True{} Ship{+x, +y, dx, dy, ack} Rig{_, _, bal, rng,Tables.Wallet{chips,last,stream},seat}:
      +next = Tables.random(rng)
      +tier = rarity(WideOps.high_mul(next, 1000))
      +amount = reward(tier)
      +next_chips = Tables.credit(chips,amount)
      +total = WideOps.add(bal, WideOps.W{amount, 0})
      p = {Flying{id, s, Ship{x, y, dx, dy, ack}, Rig{True{},tick,total,next,Tables.Wallet{next_chips,last,stream},seat}} : Pilot}
      Events{p, [Wire.result(seq,tier,total),Tables.bank(next_chips)], Bool.pick(U32, in_range(b, x, y), (tier + 1 : U32), 0)}
    case False{} flight radio:
      Events{Flying{id, s, flight, radio}, [Wire.reject(3, 15)], 0}

def spawn_axis(v: U32, center: F32) -> F32:
  offset = (U32.to_f32(WideOps.high_mul(v, 4001)) - 2000.0 : F32)
  F32.clamp((center + offset : F32), 0.0, 10000.0)

def enter(+id: U32, s: String, +tick: U32, b: Beacon, +seed: U32) -> Turn:
  At{+bx, +by} = b
  +sx = Tables.random(seed)
  +sy = Tables.random(sx)
  +x = spawn_axis(sx, bx)
  +y = spawn_axis(sy, by)
  +label = Wire.name(s, id)
  Events{Flying{id, label, Ship{x, y, 0.0, 0.0, 0}, Rig{False{}, 0, WideOps.W{0,0},sy,Tables.Wallet{100,0,U32.max(1,U32.xor(seed,2654435769))},House.Idle{}}},
    [Wire.welcome(id, tick, x, y, label), Wire.hotspot(tick,bx,by),Tables.bank(100)],0}

def played(update: House.Update, id: U32, name: String, f: Flight, used: Bool, last: U32, bal: WideOps.Wide, rng: U32, seq: U32, stream: U32) -> Turn:
  House.Update{seat,chips,receipts} = update
  Events{Flying{id,name,f,Rig{used,last,bal,rng,Tables.Wallet{chips,seq,stream},seat}},receipts,0}

def table_action(fresh: Bool, kind: U32, cmd: U32, +seq: U32, tick: U32, pid: U32, name: String, flight: Flight, r: Radio) -> Turn:
  match fresh r:
    case True{} Rig{used,last,bal,rng,Tables.Wallet{chips,_,stream},seat}:
      +next = Tables.random(stream)
      played(House.command(seat,kind,cmd,next,tick,chips),pid,name,flight,used,last,bal,rng,seq,next)
    case False{} rig: Events{Flying{pid,name,flight,rig},[],0}

def table_tick(+id: U32, name: String, flight: Flight, r: Radio, tick: U32, hall: House.Hall) -> Turn:
  match r:
    case Rig{used,last,bal,rng,w,House.Idle{}}:
      Events{Flying{id,name,flight,Rig{used,last,bal,rng,w,House.Idle{}}},[],0}
    case Rig{used,last,bal,rng,Tables.Wallet{+n,seq,stream},seat}:
      played(House.evolve(seat,id,tick,n,hall),id,name,flight,used,last,bal,rng,seq,stream)

def seated(p: Pilot, h: House.Hall) -> House.Hall:
  match p:
    case Flying{id,_,_,Rig{_,_,_,_,_,seat}}: House.note(id,seat,h)
    case _: h

def action(cmd: Wire.Input, p: Pilot, +id: U32, +tick: U32, b: Beacon, seed: U32) -> Turn:
  match cmd p:
    case Wire.Hello{s} Lobby{}: enter(id, s, tick, b, seed)
    case Wire.Steer{seq, +dx, +dy} Flying{pid, s, f, r}:
      len = F32.sqrt((dx * dx + dy * dy : F32))
      Events{Flying{pid, s, steer(f, seq, unit(dx, dy, len)), r}, [], 0}
    case Wire.Use{seq} Flying{pid, s, f, Rig{+used,+last,bal,rng,wallet,seat}}:
      scan(Bool.not(used) || ((tick - last : U32) >= 20 : U32), pid, s, f,
        Rig{used,last,bal,rng,wallet,seat}, seq, tick, b)
    case Wire.Layer{layer} Flying{pid, s, f, r}:
      Events{Flying{pid, s, f, r}, Bool.pick(List<&2, Wire.Block>, U32.is_eq(layer, 0), [], [Wire.reject(4,16)]), 0}
    case Wire.TableAction{+seq,k,cmd} Flying{pid,s,f,Rig{used,last,bal,rng,Tables.Wallet{n,+prev,stream},seat}}:
      table_action((seq > prev : U32),k,cmd,seq,tick,pid,s,f,Rig{used,last,bal,rng,Tables.Wallet{n,prev,stream},seat})
    case Wire.Extension{} Flying{pid, s, f, r}: Events{Flying{pid, s, f, r}, [], 0}
    case _ _: Events{Gone{}, [], 0}

def combine(prev: Turn, next: Turn) -> Turn:
  Events{_, before, a} = prev
  Events{p, after, b} = next
  Events{p, List.append(&2, Wire.Block, before, after), (a + b : U32)}

def apply(cmds: List<&2, Wire.Input>, turn: Turn, +id: U32, +tick: U32, +b: Beacon, +seed: U32) -> Turn:
  match cmds turn:
    case [] t: t
    case cmd <> rest Events{p, old, charge}:
      next = action(cmd, p, id, tick, b, seed)
      apply(rest, combine(Events{Lobby{}, old, charge}, next), id, tick, b, seed)

# The moving high-roller room shares one bell counter across the casino floor.
def progress(charge: U32) -> Wire.Block:
  Wire.frame(160, 4, Wire.u32(charge, []))

