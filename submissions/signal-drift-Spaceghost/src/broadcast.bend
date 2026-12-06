import Base
import ./world.bend as World
import ./session.bend as Session
import ./game.bend as Game
import ./house.bend as House
import ./visibility.bend as Vis
import ./transport.bend as Net
import ./wire.bend as Wire

type Clock is Data:
  Clock{tick: U32, beacon: Game.Beacon, jumped: Bool, total: U32, changed: Bool, hall: House.Hall}

def events(c: Clock, +first: Bool, fs: List<&2,Wire.Block>, +changes: List<&2,Wire.Block>) -> List<&2,Wire.Block>:
  Clock{tick,Game.At{x,y},jump,total,changed,_} = c
  +with_score = Bool.pick(List<&2,Wire.Block>,first || changed,Game.progress(total) <> changes,changes)
  with_beacon = Bool.pick(List<&2,Wire.Block>,jump && Bool.not(first),Wire.hotspot(tick,x,y) <> with_score,with_score)
  List.append(&2,Wire.Block,fs,with_beacon)

def outbound(v: Vis.Snapshot, tx: Net.Sender, fs: List<&2,Wire.Block>, +id: U32, ack: U32,
  +tick: U32, end: Wire.Block, c: Clock) -> List<&2,U32> & Net.Output:
  Vis.View{known,changes,states} = v
  Net.Tx{+n,pending} = tx
  reliable = events(c,U32.is_eq(n,1),fs,changes)
  all_states = List.append(&2,Wire.Block,states,[end])
  (known,Net.wrap(Net.dispatch(Net.Tx{n,pending},reliable,tick),all_states,id,ack,tick))

# Build snapshots on independent CPU workers. The sockets stay linear and are
# touched by the event loop only after all workers finish the shared tick.
type ReadyPeers is Data:
  ReadyPeers{table: Session.Roster, sends: List<&2,Wire.Delivery>}

def finish(out: List<&2,U32> & Net.Output, k: String, who: Session.Identity, last: U32,
  rx: Net.Receiver, p: Game.Pilot, rest: List<&2,Wire.Delivery>) -> ReadyPeers:
  match out who:
    case Tuple{known,Net.Sent{tx,packets}} Session.Who{id,n,+ip,+port,born,seed}:
      peer = {Session.Peer{Session.Who{id,n,ip,port,born,seed},Session.Link{last,rx,tx},
        Game.Events{p,[],0},known} : Session.Peer}
      ReadyPeers{MLeaf{k,peer},Wire.To{ip,port,packets} <> rest}
    case Tuple{_,Net.Overloaded{}} Session.Who{id,_,ip,port,_,_}:
      ReadyPeers{MTip{},Wire.To{ip,port,[Wire.Literal{Net.bye(id)}]} <> rest}

def table_done(turn: Game.Turn, fs: List<&2,Wire.Block>, k: String, who: Session.Identity, last: U32,
  +ack: U32, future: List<&2,Net.Message>, tx: Net.Sender, known: List<&2,U32>, grid: Vis.Grid, clock: Clock,
  rest: List<&2,Wire.Delivery>) -> ReadyPeers:
  match turn clock:
    case Game.Events{Game.Flying{+id,name,Game.Ship{+x,+y,dx,dy,+seq},r},new,_} Clock{+tick,+b,jump,total,changed,hall}:
      flags = Bool.to_u32(Game.in_range(b,x,y))
      out = outbound(Vis.view(grid,id,x,y,tick,known),tx,List.append(&2,Wire.Block,fs,new),id,ack,tick,Wire.end(tick,seq,x,y,flags),
        Clock{tick,b,jump,total,changed,hall})
      finish(out,k,who,last,Net.Rx{ack,future},Game.Flying{id,name,Game.Ship{x,y,dx,dy,seq},r},rest)
    case _ _: ReadyPeers{MTip{},rest}

def leaf(key: String, peer: Session.Peer, grid: Vis.Grid, +clock: Clock, rest: List<&2,Wire.Delivery>) -> ReadyPeers:
  match peer clock:
    case Session.Peer{who,Session.Link{last,Net.Rx{ack,future},tx},Game.Events{Game.Flying{id,name,fly,r},fs,_},known}
      Clock{+tick,b,j,t,changed,+hall}:
      table_done(Game.table_tick(id,name,fly,r,tick,hall),fs,key,who,last,ack,future,tx,known,grid,Clock{tick,b,j,t,changed,hall},rest)
    case p _: ReadyPeers{MLeaf{key,p},rest}

def stitch(bit: Nat, left: Session.Roster, right: ReadyPeers) -> ReadyPeers:
  ReadyPeers{r,sends} = right
  ReadyPeers{World.merge_map(Session.Peer,bit,left,r),sends}

def across(left: ReadyPeers, bit: Nat, next: List<&2,Wire.Delivery> -> ReadyPeers) -> ReadyPeers:
  ReadyPeers{table,rest} = left
  stitch(bit,table,next(rest))

def peers(table: Session.Roster, +grid: Vis.Grid, +clock: Clock, rest: List<&2,Wire.Delivery>) -> ReadyPeers:
  match table:
    case MTip{}: ReadyPeers{MTip{},rest}
    case MLeaf{k,p}: leaf(k,p,grid,clock,rest)
    case MNode{bit,lo,hi}: across(peers(lo,grid,clock,rest),bit,xs => peers(hi,grid,clock,xs))

type ReadyPorts is Type:
  ReadyPort{index: U32, socket: Socket, next: U32, ready: ReadyPeers}
  ReadyPair{low: ReadyPorts, high: ReadyPorts}

def prepare(ports: World.Ports, +grid: Vis.Grid, +clock: Clock) -> ReadyPorts:
  match ports:
    case World.Lane{i,s,Session.Table{n,table}}: ReadyPort{i,s,n,peers(table,grid,clock,[])}
    case World.Lanes{lo,hi}:
      a b = prepare(lo,grid,clock) prepare(hi,grid,clock)
      ReadyPair{a,b}

def flush(ports: ReadyPorts) -> IO(World.Ports):
  match ports:
    case ReadyPort{i,s,n,ReadyPeers{table,sends}}:
      do IO<World.Ports>:
        sock : Socket <- Wire.send_batch(s,sends)
        return World.Lane{i,sock,Session.Table{n,table}}
    case ReadyPair{lo,hi}:
      do IO<World.Ports>:
        a : World.Ports <- flush(lo)
        b : World.Ports <- flush(hi)
        return World.Lanes{a,b}

def send(ports: World.Ports, grid: Vis.Grid, clock: Clock) -> IO(World.Ports):
  flush(prepare(ports,grid,clock))
