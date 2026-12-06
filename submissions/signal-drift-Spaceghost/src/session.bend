import Base
import ./game.bend as Game
import ./transport.bend as Net
import ./wire.bend as Wire
import ./words.bend as WideOps

type Keys is Data:
  Secret{k0: WideOps.Wide, k1: WideOps.Wide}

type Identity is Data:
  Who{id: U32, nonce: WideOps.Wide, ip: U32, port: U32, born: U32, seed: U32}

type Link is Data:
  Link{last: U32, rx: Net.Receiver, tx: Net.Sender}

type Peer is Data:
  Missing{}
  Peer{who: Identity, link: Link, turn: Game.Turn, known: List<&2, U32>}

def Roster() -> Data:
  Map<&2, Peer>

type Table is Data:
  Table{next: U32, peers: Roster}

type Change is Data:
  Changed{table: Table, reply: Wire.Bytes}

def authenticate(keys: Keys, ip: U32, port: U32, lane: U32, nonce: WideOps.Wide) -> WideOps.Wide:
  Secret{k0,k1} = keys
  addr = {WideOps.W{ip,(port + lane * 65536 : U32)} : WideOps.Wide}
  WideOps.cookie(k0,k1,addr,nonce)

def key(+ip: U32, +port: U32) -> String:
  SCon{Chr{U32.and(port,255)},SCon{Chr{WideOps.right(port,8)},
    SCon{Chr{U32.and(ip,255)},SCon{Chr{U32.and(WideOps.right(ip,8),255)},
    SCon{Chr{U32.and(WideOps.right(ip,16),255)},SCon{Chr{WideOps.right(ip,24)},SNil{}}}}}}}

def connect(duplicate: Bool, oldid: U32, +nonce: WideOps.Wide, +ip: U32, +port: U32, +tick: U32,
  seed: U32, table: Table) -> Change:
  match duplicate table:
    case True{} t: Changed{t,Net.accept(nonce,oldid)}
    case False{} Table{+id,peers}:
      who = {Who{id,nonce,ip,port,tick,U32.max(seed,1)} : Identity}
      slot = {Peer{who,Link{tick,Net.Rx{1,[]},Net.Tx{1,[]}},Game.Events{Game.Lobby{},[],0},[]} : Peer}
      Changed{Table{(id + 16 : U32),Map.set(&2,Peer,peers,key(ip,port),slot)},Net.accept(nonce,id)}

def connected(old: Peer, +nonce: WideOps.Wide, ip: U32, port: U32, tick: U32, seed: U32, table: Table) -> Change:
  match old:
    case Peer{Who{id,prev,_,_,_,_},_,_,_}:
      connect(WideOps.equal(prev,nonce),id,nonce,ip,port,tick,seed,table)
    case Missing{}: connect(False{},0,nonce,ip,port,tick,seed,table)

def with_old(found: Roster & Peer, nonce: WideOps.Wide, ip: U32, port: U32, tick: U32, seed: U32, n: U32) -> Change:
  (roster,old) = found
  connected(old,nonce,ip,port,tick,seed,Table{n,roster})

def verified(ok: Bool, +nonce: WideOps.Wide, +ip: U32, +port: U32, tick: U32, tag: WideOps.Wide, table: Table) -> Change:
  match ok tag table:
    case True{} WideOps.W{lo,_} Table{n,roster}:
      found = Map.get(Peer,Missing{},roster,key(ip,port))
      with_old(found,nonce,ip,port,tick,lo,n)
    case False{} _ t: Changed{t,[]}

def patch(k: String, old: Peer, n: U32, table: Roster) -> Change:
  Changed{Table{n,Map.set(&2,Peer,table,k,old)},[]}

def acted(turn: Game.Turn, who: Identity, link: Link, known: List<&2, U32>, k: String,
  id: U32, n: U32, table: Roster) -> Change:
  match turn:
    case Game.Events{Game.Gone{},_,_}: Changed{Table{n,table},Net.bye(id)}
    case t: patch(k,Peer{who,link,t,known},n,table)

def input(inbox: Net.Inbox, who: Identity, tx: Net.Sender, turn: Game.Turn, known: List<&2,U32>,
  k: String, +tick: U32, b: Game.Beacon, n: U32, table: Roster) -> Change:
  Net.Received{rx,cmds} = inbox
  Who{+id,nonce,ip,port,born,+seed} = who
  acted(Game.apply(cmds,turn,id,tick,b,seed),Who{id,nonce,ip,port,born,seed},Link{tick,rx,tx},known,k,id,n,table)

def addressed(ok: Bool, d: Net.Datagram, +who: Identity, link: Link, turn: Game.Turn, known: List<&2,U32>,
  k: String, tick: U32, b: Game.Beacon, n: U32, table: Roster) -> Change:
  match ok d link:
    case True{} Net.DataPacket{_,ack,msgs} Link{_,rx,tx}:
      input(Net.receive(rx,msgs),who,Net.acknowledge(tx,ack),turn,known,k,tick,b,n,table)
    case True{} Net.BadPacket{id} _: Changed{Table{n,table},Net.bye(id)}
    case True{} Net.Bye{_} _: Changed{Table{n,table},[]}
    case _ _ l: patch(k,Peer{who,l,turn,known},n,table)

def routed(found: Roster & Maybe<&2,Peer>, d: Net.Datagram, id: U32, k: String,
  tick: U32, b: Game.Beacon, n: U32) -> Change:
  match found:
    case Tuple{table,Some{Peer{Who{+pid,nonce,ip,port,born,seed},l,t,known}}}:
      addressed(U32.is_eq(id,pid),d,Who{pid,nonce,ip,port,born,seed},l,t,known,k,tick,b,n,table)
    case Tuple{table,_}: Changed{Table{n,table},[]}

def route(d: Net.Datagram, id: U32, +k: String, tick: U32, b: Game.Beacon, table: Table) -> Change:
  Table{n,peers} = table
  routed(Map.pop(&2,Peer,peers,k),d,id,k,tick,b,n)

def handle(d: Net.Datagram, +ip: U32, +port: U32, lane: U32, tick: U32,
  b: Game.Beacon, keys: Keys, table: Table) -> Change:
  match d:
    case Net.Knock{+nonce}:
      Changed{table,Net.challenge(nonce,authenticate(keys,ip,port,lane,nonce))}
    case Net.Connect{+nonce,cookie}:
      +tag = authenticate(keys,ip,port,lane,nonce)
      verified(WideOps.equal(tag,cookie),nonce,ip,port,tick,tag,table)
    case Net.DataPacket{+id,ack,msgs}: route(Net.DataPacket{id,ack,msgs},id,key(ip,port),tick,b,table)
    case Net.BadPacket{+id}: route(Net.BadPacket{id},id,key(ip,port),tick,b,table)
    case Net.Bye{+id}: route(Net.Bye{id},id,key(ip,port),tick,b,table)
    case Net.Ignore{}: Changed{table,[]}

