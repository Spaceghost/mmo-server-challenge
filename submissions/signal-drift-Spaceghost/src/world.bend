import Base
import ./session.bend as Session
import ./game.bend as Game
import ./house.bend as House
import ./wire.bend as Wire
import ./transport.bend as Net
import ./visibility.bend as Vis

type Ports is Type:
  Lane{index: U32, socket: Socket, table: Session.Table}
  Lanes{low: Ports, high: Ports}

def unpack(~A: Type, ~B: Type, ~R: Type, pair: A & B, f: A -> B -> R) -> R:
  (a,b) = pair
  f(a,b)

def bind(+depth: Nat, +index: U32, +base: U32) -> IO(Ports):
  match depth:
    case 0n:
      do IO<Ports>:
        s : Socket <- IO.try(Socket,UDP.bind("0.0.0.0",(base + index : U32)))
        sock : Socket <- Wire.tune(s)
        return Lane{index,sock,Session.Table{(index + 1 : U32),MTip{}}}
    case 1n+d:
      do IO<Ports>:
        a : Ports <- bind(d,(index * 2 : U32),base)
        b : Ports <- bind(d,(index * 2 + 1 : U32),base)
        return Lanes{a,b}

def merge_map(-V: Data, bit: Nat, a: Map<&2,V>, b: Map<&2,V>) -> Map<&2,V>:
  match a b:
    case MTip{} other: other
    case other MTip{}: other
    case left right: MNode{bit,left,right}

def active(peer: Session.Peer, +now: U32) -> Bool:
  match peer:
    case Session.Peer{Session.Who{_,_,_,_,born,_},Session.Link{last,_,_},Game.Events{Game.Lobby{},_,_},_}:
      ((now - born : U32) < 100 : U32) && ((now - last : U32) < 100 : U32)
    case Session.Peer{_,Session.Link{last,_,_},_,_}: ((now - last : U32) < 100 : U32)
    case Session.Missing{}: False{}

def sweep(peers: Session.Roster, +tick: U32) -> Session.Roster:
  match peers:
    case MTip{}: MTip{}
    case MLeaf{k,+p}: Bool.pick(Session.Roster,active(p,tick),MLeaf{k,p},MTip{})
    case MNode{bit,a,b}: merge_map(Session.Peer,bit,sweep(a,tick),sweep(b,tick))

type Inbox is Data:
  Inbox{table: Session.Table, replies: List<&2,Wire.Delivery>}

def reply(changed: Session.Change, ip: U32, port: U32, replies: List<&2,Wire.Delivery>) -> Inbox:
  match changed:
    case Session.Changed{table,Nil{}}: Inbox{table,replies}
    case Session.Changed{table,h <> t}: Inbox{table,Wire.To{ip,port,[Wire.Literal{h <> t}]} <> replies}

def absorb(xs: List<&2,Wire.Datagram>, +index: U32, +tick: U32, +b: Game.Beacon,
  +keys: Session.Keys, state: Inbox) -> Inbox:
  match xs state:
    case [] done: done
    case Wire.From{+ip,+port,bytes} <> rest Inbox{table,replies}:
      changed = Session.handle(Net.parse(bytes),ip,port,index,tick,b,keys,table)
      absorb(rest,index,tick,b,keys,reply(changed,ip,port,replies))

type Queues is Type:
  Queue{index: U32, socket: Socket, table: Session.Table, messages: List<&2,Wire.Datagram>}
  Branch{low: Queues, high: Queues}

def queue(index: U32, t: Session.Table, result: Socket & List<&2,Wire.Datagram>) -> Queues:
  (s,messages) = result
  Queue{index,s,t,messages}

def pull(ports: Ports) -> IO(Queues):
  match ports:
    case Lane{i,s,t}:
      do IO<Queues>:
        values : Socket & List<&2,Wire.Datagram> <- Wire.read_batch(s)
        return queue(i,t,values)
    case Lanes{a,b}:
      do IO<Queues>:
        lo : Queues <- pull(a)
        hi : Queues <- pull(b)
        return Branch{lo,hi}

type Handled is Type:
  Handled{index: U32, socket: Socket, inbox: Inbox}
  Pairing{low: Handled, high: Handled}

def process(queues: Queues, +tick: U32, +b: Game.Beacon, +keys: Session.Keys) -> Handled:
  match queues:
    case Queue{+i,s,Session.Table{n,peers},xs}:
      Handled{i,s,absorb(xs,i,tick,b,keys,Inbox{Session.Table{n,sweep(peers,tick)},[]})}
    case Branch{a,h}:
      lo hi = process(a,tick,b,keys) process(h,tick,b,keys)
      Pairing{lo,hi}

def respond(handled: Handled) -> IO(Ports):
  match handled:
    case Handled{i,s,Inbox{table,replies}}:
      do IO<Ports>:
        sock : Socket <- Wire.send_batch(s,List.reverse(&2,Wire.Delivery,replies))
        return Lane{i,sock,table}
    case Pairing{a,b}:
      do IO<Ports>:
        lo : Ports <- respond(a)
        hi : Ports <- respond(b)
        return Lanes{lo,hi}

def read(ports: Ports, tick: U32, b: Game.Beacon, keys: Session.Keys) -> IO(Ports):
  do IO<Ports>:
    queues : Queues <- pull(ports)
    respond(process(queues,tick,b,keys))


# A movement job contains only numeric flight data. The shape maps its leaves
# back to sockets and players after all ports have consumed this tick's input.
type Motion is Data:
  Parked{}
  Moving{flight: Game.Flight}
  Wings{a: Motion, b: Motion}

def jobs(peers: Session.Roster) -> Motion:
  match peers:
    case MLeaf{_,Session.Peer{_,_,Game.Events{Game.Flying{_,_,f,_},_,_},_}}: Moving{f}
    case MNode{_,lo,hi}: Wings{jobs(lo),jobs(hi)}
    case _: Parked{}

def zip_ports(left: Ports & Motion, right: Ports & Motion) -> Ports & Motion:
  (lo,a) = left
  (hi,b) = right
  (Lanes{lo,hi},Wings{a,b})

def project(ports: Ports) -> Ports & Motion:
  match ports:
    case Lane{i,s,Session.Table{n,+peers}}: (Lane{i,s,Session.Table{n,peers}},jobs(peers))
    case Lanes{lo,hi}: zip_ports(project(lo),project(hi))

def advance(m: Motion) -> Motion:
  match m:
    case Parked{}: Parked{}
    case Moving{f}: Moving{Game.step(f)}
    case Wings{lo,hi}:
      a b = advance(lo) advance(hi)
      Wings{a,b}

type Census is Data:
  Census{grid: Vis.Grid, addition: U32, hall: House.Hall}

def surveyed(k: String, who: Session.Identity, link: Session.Link, +p: Game.Pilot,
  fs: List<&2,Wire.Block>, +added: U32, known: List<&2,U32>, c: Census, b: Game.Beacon) -> Session.Roster & Census:
  Census{g,total,hall} = c
  (MLeaf{k,Session.Peer{who,link,Game.Events{p,fs,added},known}},Census{Vis.place(p,g,b),(total + added : U32),Game.seated(p,hall)})

def survey(peers: Session.Roster, m: Motion, c: Census, +b: Game.Beacon) -> Session.Roster & Census:
  match peers m:
    case MLeaf{k,Session.Peer{who,l,Game.Events{Game.Flying{id,s,_,r},fs,add},known}} Moving{f}:
      surveyed(k,who,l,Game.Flying{id,s,f,r},fs,add,known,c,b)
    case MNode{bit,lo,hi} Wings{a,h}:
      unpack(~Session.Roster,~Census,~(Session.Roster & Census),survey(lo,a,c,b),
        left => middle => unpack(~Session.Roster,~Census,~(Session.Roster & Census),survey(hi,h,middle,b),
          right => last => (MNode{bit,left,right},last)))
    case other _: (other,c)

def install(ports: Ports, jobs: Motion, c: Census, +b: Game.Beacon) -> Ports & Census:
  match ports jobs:
    case Lane{i,s,Session.Table{n,peers}} job:
      unpack(~Session.Roster,~Census,~(Ports & Census),survey(peers,job,c,b),
        table => last => (Lane{i,s,Session.Table{n,table}},last))
    case Lanes{lo,hi} Wings{a,h}:
      unpack(~Ports,~Census,~(Ports & Census),install(lo,a,c,b),
        left => middle => unpack(~Ports,~Census,~(Ports & Census),install(hi,h,middle,b),
          right => last => (Lanes{left,right},last)))
    case other _: (other,c)

