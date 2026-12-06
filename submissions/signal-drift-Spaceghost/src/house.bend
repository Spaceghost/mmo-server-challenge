import Base
import ./wire.bend as Wire
import ./poker.bend as Poker
import ./tables.bend as Cash

type Table is Data:
  Table{kind: U32, foe: U32, side: U32, hand: Poker.Hand}
type Fort is Data:
  Fort{wave: U32, chips: U32, towers: U32, lane: U32}
type Street is Data:
  Street{phase: U32, pot: U32, action: U32, until: U32, outcome: U32, rank: U32, other: U32}
type Seat is Data:
  Idle{}
  Waiting{kind: U32, seed: U32, since: U32}
  Playing{table: Table, fort: Fort, street: Street}

type Update is Data:
  Update{seat: Seat, chips: U32, frames: List<&2,Wire.Block>}

def rest(s: Seat, n: U32) -> Update:
  Update{s,n,[]}

def clip(xs: Poker.Cards, n: U32) -> Poker.Cards:
  List.take(&2,U32,xs,U32.to_nat(n))

def counted(+xs: Poker.Cards, tail: Wire.Bytes) -> Wire.Bytes:
  Wire.size(xs) <> Wire.append(xs,tail)

def visible(+kind: U32, +phase: U32, +side: U32, hand: Poker.Hand) -> Wire.Bytes:
  Poker.Hand{+a,+b,board,_} = hand
  +mine = Bool.pick(Poker.Cards,U32.is_eq(side,0),a,b)
  +foe = Bool.pick(Poker.Cards,U32.is_eq(side,0),b,a)
  +stud_count = U32.min((phase + 2 : U32),5)
  +show = U32.is_eq(phase,4)
  open = Bool.pick(U32,U32.is_eq(phase,0),0,U32.min((phase + 2 : U32),5))
  own = Bool.pick(Poker.Cards,U32.is_eq(kind,0),mine,clip(mine,stud_count))
  seen = Bool.pick(Poker.Cards,U32.is_eq(kind,0),Bool.pick(Poker.Cards,show,foe,[255,255]),
    Bool.pick(Poker.Cards,show,foe,255 <> clip(List.drop(&2,U32,foe,1n),(stud_count - 1 : U32))))
  counted(own,counted(clip(board,open),counted(seen,[])))

def frame(status: U32, kind: U32, foe: U32, fort: Fort, street: Street, cards: Wire.Bytes) -> Wire.Block:
  Fort{wave,stack,towers,lane} = fort
  Street{phase,pot,choice,_,result,rank,other} = street
  +data = {status <> kind <> phase <> choice <> result <> rank <> other <> 0 <>
    Wire.u32(foe,Wire.u32(stack,Wire.u16(towers,Wire.u16(wave,Wire.u32(pot,Wire.u32(lane,cards)))))) : Wire.Bytes}
  Wire.frame(165,Wire.size(data),data)

def plain(status: U32, kind: U32, stack: U32) -> Wire.Block:
  frame(status,kind,0,Fort{0,stack,0,0},Street{0,0,0,0,0,255,255},[0,0,0])

def emit(+seat: Seat, bank: U32) -> Update:
  match seat:
    case Playing{Table{+kind,foe,side,h},fort,Street{+phase,pot,choice,t,result,rank,other}}:
      f = frame(2,kind,foe,fort,Street{phase,pot,choice,t,result,rank,other},visible(kind,phase,side,h))
      Update{seat,bank,[f]}
    case Waiting{kind,_,_}: Update{seat,bank,[plain(1,kind,20)]}
    case Idle{}: rest(Idle{},bank)

def close(kind: U32, +stack: U32, bank: U32, status: U32) -> Update:
  +credit = Cash.credit(bank,stack)
  Update{Idle{},credit,[plain(status,kind,stack),Cash.bank(credit)]}

def begin(kind: U32, foe: U32, side: U32, h: Poker.Hand, fort: Fort, tick: U32, bank: U32) -> Update:
  Fort{w,s,t,l} = fort
  emit(Playing{Table{kind,foe,side,h},Fort{w,(s - 1 : U32),t,l},Street{0,2,0,(tick + 600 : U32),0,255,255}},bank)

def fund(out: Update) -> Update:
  Update{s,+n,fs} = out
  Update{s,n,Cash.bank(n) <> fs}

def error(s: Seat, n: U32, code: U32) -> Update:
  Update{s,n,[Wire.frame(166,1,[code])]}

def enter(valid: Bool, mode: U32, +kind: U32, seed: U32, tick: U32, +bank: U32) -> Update:
  match valid mode:
    case False{} _: error(Idle{},bank,1)
    case True{} 0: fund(begin(kind,0,0,Poker.shuffled(kind,seed),Fort{1,20,0,0},tick,(bank - 20 : U32)))
    case True{} _: fund(emit(Waiting{kind,seed,tick},(bank - 20 : U32)))

def price(action: U32) -> U32:
  match action:
    case 3: 2
    case 4: 3
    case 5: 1
    case _: 0

def queue(valid: Bool, table: Table, fort: Fort, phase: U32, pot: U32, old: U32, until: U32,
  won: U32, rank: U32, other: U32, cmd: U32, bank: U32) -> Update:
  match valid:
    case True{}: emit(Playing{table,fort,Street{phase,pot,cmd,until,won,rank,other}},bank)
    case False{}: error(Playing{table,fort,Street{phase,pot,old,until,won,rank,other}},bank,2)

def command(seat: Seat, +kind: U32, +cmd: U32, seed: U32, tick: U32, +bank: U32) -> Update:
  match seat cmd:
    case Idle{} 0: enter((kind < 2 : U32) && (bank >= 20 : U32),0,kind,seed,tick,bank)
    case Idle{} 1: enter((kind < 2 : U32) && (bank >= 20 : U32),1,kind,seed,tick,bank)
    case Waiting{k,_,_} 7: close(k,20,bank,4)
    case Playing{Table{k,_,_,_},Fort{_,s,_,_},_} 7: close(k,s,bank,4)
    case Playing{table,Fort{w,+s,t,l},Street{+p,pot,+old,u,r,a,b}} +act:
      allowed = ((p < 4 : U32) && (act >= 2 : U32) && (act <= 6 : U32)) || (U32.is_eq(p,4) && U32.is_eq(act,8))
      queue(allowed && U32.is_eq(old,0) && (price(act) <= s : U32),table,Fort{w,s,t,l},p,pot,old,u,r,a,b,act,bank)
    case s _: error(s,bank,2)

# Only occupied PvP seats enter the transient index. Waiting patrons pair
# across all sixteen ports from the same immutable, pre-tick snapshot.
def Index() -> Data:
  Map<&2,Seat>
def Pairs() -> Data:
  Map<&2,U32>
type Hall is Data:
  Hall{seats: Index, pairs: Pairs, hold: U32, stud: U32}

def empty() -> Hall:
  Hall{MTip{},MTip{},0,0}

def pair(+id: U32, other: U32, +kind: U32, seats: Index, pairs: Pairs, hold: U32, stud: U32) -> Hall:
  match other:
    case 0: Hall{seats,pairs,Bool.pick(U32,U32.is_eq(kind,0),id,hold),Bool.pick(U32,U32.is_eq(kind,1),id,stud)}
    case +foe:
      next = Map.set(&2,U32,Map.set(&2,U32,pairs,U32.show(id),foe),U32.show(foe),id)
      Hall{seats,next,Bool.pick(U32,U32.is_eq(kind,0),0,hold),Bool.pick(U32,U32.is_eq(kind,1),0,stud)}

def note(+id: U32, +seat: Seat, hall: Hall) -> Hall:
  match seat hall:
    case Idle{} h: h
    case Playing{Table{_,0,_,_},_,_} h: h
    case Waiting{+kind,_,_} Hall{seats,pairs,+hold,+stud}:
      pair(id,Bool.pick(U32,U32.is_eq(kind,0),hold,stud),kind,Map.set(&2,Seat,seats,U32.show(id),seat),pairs,hold,stud)
    case s Hall{seats,pairs,hold,stud}: Hall{Map.set(&2,Seat,seats,U32.show(id),s),pairs,hold,stud}

def get(seats: Index, id: U32) -> Seat:
  Pair.snd(Index,Seat,Map.get(Seat,Idle{},seats,U32.show(id)))

def matched(other: Seat, id: U32, +foe: U32, +kind: U32, seed: U32, since: U32, +tick: U32, bank: U32) -> Update:
  match other:
    case Waiting{_,rng,_}:
      begin(kind,foe,Bool.to_u32((id > foe : U32)),Poker.shuffled(kind,U32.max(1,U32.xor(seed,rng))),Fort{1,20,0,0},tick,bank)
    case _: rest(Waiting{kind,seed,since},bank)

def wait(expired: Bool, kind: U32, since: U32, seed: U32, +id: U32, tick: U32, bank: U32, h: Hall) -> Update:
  match expired h:
    case True{} _: close(kind,20,bank,5)
    case False{} Hall{seats,pairs,_,_}:
      +foe = Pair.snd(Pairs,U32,Map.get(U32,0,pairs,U32.show(id)))
      matched(get(seats,foe),id,foe,kind,seed,since,tick,bank)

def sub(+a: U32, b: U32) -> U32:
  (a - U32.min(a,b) : U32)

def threat(+wave: U32, +phase: U32) -> U32:
  (1 + U32.min(U32.div(wave,2),8) + U32.and(phase,1) : U32)

def pressure(act: U32) -> U32:
  match act:
    case 3: 1
    case 5: 3
    case _: 0

def raise_chips(a: U32) -> U32:
  Bool.pick(U32,U32.is_eq(a,3),2,0)

def result(+a: U32, +b: U32, mine: U32, theirs: U32) -> U32:
  match mine theirs:
    case 6 6: 3
    case 6 _: 2
    case _ 6: 1
    case _ _: Bool.pick(U32,(a > b : U32),1,Bool.pick(U32,U32.is_eq(a,b),3,2))

def prize(+result: U32, +pot: U32, side: U32) -> U32:
  Bool.pick(U32,U32.is_eq(result,1),pot,Bool.pick(U32,U32.is_eq(result,3),U32.div((pot + Bool.to_u32(U32.is_eq(side,0)) : U32),2),0))

def showdown(table: Table, fort: Fort, +pot: U32, mine: U32, theirs: U32, +tick: U32, bank: U32) -> Update:
  Table{k,f,+side,Poker.Hand{+a,+b,+board,next}} = table
  Fort{w,chips,towers,lane} = fort
  +x = Poker.rank(Wire.append(Bool.pick(Poker.Cards,U32.is_eq(side,0),a,b),board))
  +y = Poker.rank(Wire.append(Bool.pick(Poker.Cards,U32.is_eq(side,0),b,a),board))
  +out = result(x,y,mine,theirs)
  emit(Playing{Table{k,f,side,Poker.Hand{a,b,board,next}},Fort{w,Cash.credit(chips,prize(out,pot,side)),towers,lane},
    Street{4,pot,0,(tick + 600 : U32),out,U32.div(x,1048576),U32.div(y,1048576)}},bank)

def after(done: Bool, table: Table, fort: Fort, phase: U32, pot: U32, mine: U32, theirs: U32, tick: U32, bank: U32) -> Update:
  match done:
    case True{}: showdown(table,fort,pot,mine,theirs,tick,bank)
    case False{}: emit(Playing{table,fort,Street{(phase + 1 : U32),pot,0,(tick + 600 : U32),0,255,255}},bank)

# The fortress absorbs every survivor. In stud, pushing a sixth lane segment
# also breaches the rival tower. Building invests three stack chips for an
# extra persistent turret, and checking braces for two damage on this street.
def fight(+kind: U32, foe: U32, side: U32, h: Poker.Hand, fort: Fort, +phase: U32, pot: U32,
  +mine: U32, +theirs: U32, enemy_lane: U32, tick: U32, bank: U32) -> Update:
  Fort{+w,chips,towers,lane} = fort
  +guns = U32.min(64,(towers + Bool.to_u32(U32.is_eq(mine,4)) : U32))
  +push = (lane + pressure(mine) : U32)
  breach = Bool.pick(U32,U32.is_eq(kind,1) && ((enemy_lane + pressure(theirs) : U32) >= 6 : U32),3,0)
  damage = sub((threat(w,phase) + pressure(theirs) + breach : U32),(guns + 2 * Bool.to_u32(U32.is_eq(mine,2)) : U32))
  hp = sub(sub(chips,price(mine)),damage)
  next = {Fort{w,hp,guns,Bool.pick(U32,U32.is_eq(kind,1),U32.mod(push,6),0)} : Fort}
  after(U32.is_eq(phase,3) || U32.is_eq(mine,6) || U32.is_eq(theirs,6),Table{kind,foe,side,h},next,phase,
    (pot + raise_chips(mine) + raise_chips(theirs) : U32),mine,theirs,tick,bank)

def advance(again: Bool, table: Table, fort: Fort, tick: U32, bank: U32) -> Update:
  match again table fort:
    case True{} Table{+k,foe,side,Poker.Hand{_,_,_,next}} Fort{w,s,t,l}:
      begin(k,foe,side,Poker.shuffled(k,next),Fort{(w + 1 : U32),s,t,l},tick,bank)
    case False{} Table{k,_,_,_} Fort{_,s,_,_}: close(k,s,bank,3)

def play(ready: Bool, table: Table, fort: Fort, st: Street, +mine: U32, theirs: U32, lane: U32, tick: U32, bank: U32) -> Update:
  match ready table fort st:
    case False{} tb ft state: rest(Playing{tb,ft,state},bank)
    case True{} tb Fort{_,0,_,_} _: advance(False{},tb,Fort{0,0,0,0},tick,bank)
    case True{} tb ft Street{4,_,_,_,_,_,_}: advance(True{},tb,ft,tick,bank)
    case True{} Table{k,f,side,h} ft Street{phase,pot,_,_,_,_,_}: fight(k,f,side,h,ft,phase,pot,mine,theirs,lane,tick,bank)

def finish_or_play(done: Bool, ready: Bool, table: Table, fort: Fort, st: Street, mine: U32, theirs: U32, lane: U32, tick: U32, bank: U32) -> Update:
  match done table fort:
    case True{} Table{k,_,_,_} Fort{_,s,_,_}: close(k,s,bank,6)
    case False{} tb ft: play(ready,tb,ft,st,mine,theirs,lane,tick,bank)

def opponent(other: Seat, tb: Table, ft: Fort, +state: Street, +tick: U32, bank: U32) -> Update:
  match other tb ft state:
    case Playing{_,Fort{_,enemy_stack,_,lane},Street{_,_,+move,_,_,_,_}} table fort Street{phase,pot,+choice,+end,r,a,b}:
      +late = (tick >= end : U32)
      +ready = late || (U32.is_ne(choice,0) && U32.is_ne(move,0)) || U32.is_eq(choice,6) || U32.is_eq(move,6)
      finish = U32.is_eq(enemy_stack,0) && U32.is_ne(phase,4)
      finish_or_play(finish,ready,table,fort,Street{phase,pot,choice,end,r,a,b},U32.max(choice,2),U32.max(move,2),lane,tick,bank)
    case _ Table{k,_,_,_} Fort{_,s,_,_} Street{+p,pot,_,_,_,_,_}:
      close(k,(s + Bool.pick(U32,U32.is_eq(p,4),0,pot) : U32),bank,6)

def evolve(seat: Seat, id: U32, +tick: U32, +bank: U32, h: Hall) -> Update:
  match seat h:
    case Idle{} _: rest(Idle{},bank)
    case Waiting{k,seed,+since} hall: wait(((tick - since : U32) >= 1200 : U32),k,since,seed,id,tick,bank,hall)
    case Playing{Table{k,0,side,hand},ft,Street{+phase,pot,+choice,end,r,a,b}} _:
      npc = Bool.pick(U32,U32.is_eq(U32.and(phase,1),0),2,3)
      play(U32.is_ne(choice,0),Table{k,0,side,hand},ft,Street{phase,pot,choice,end,r,a,b},choice,npc,0,tick,bank)
    case Playing{Table{k,+foe,side,hand},ft,state} Hall{seats,_,_,_}:
      opponent(get(seats,foe),Table{k,foe,side,hand},ft,state,tick,bank)

