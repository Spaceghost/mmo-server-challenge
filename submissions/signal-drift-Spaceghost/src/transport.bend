import Base
import ./words.bend as WideOps
import ./wire.bend as Wire

type Message is Data:
  Msg{seq: U32, body: Wire.Bytes}

type Datagram is Data:
  Knock{nonce: WideOps.Wide}
  Connect{nonce: WideOps.Wide, cookie: WideOps.Wide}
  DataPacket{id: U32, ack: U32, messages: List<&2, Message>}
  BadPacket{id: U32}
  Bye{id: U32}
  Ignore{}

def padding(xs: Wire.Bytes) -> Bool:
  match xs:
    case []: True{}
    case 0 <> rest: padding(rest)
    case _: False{}

def sections(n: Nat, data: Wire.Bytes) -> Maybe<&2, List<&2, Message>>:
  match n data:
    case 0n tail:
      Bool.pick(Maybe<&2, List<&2, Message>>, padding(tail), Some{[]}, None{})
    case 1n+k a <> b <> c <> d <> l <> h <> +tail:
      +len = Wire.le16(l,h)
      +count = U32.to_nat(len)
      valid = (len > 0 : U32) && (len <= 1300 : U32) && (len <= Wire.size(tail) : U32)
      do Maybe<&2, List<&2, Message>>:
        _ : Unit <- Bool.pick(Maybe<&2, Unit>,valid,Some{Unit{}},None{})
        rest : List<&2, Message> <- sections(k,List.drop(&2,U32,tail,count))
        return Msg{Wire.le32(a,b,c,d), List.take(&2,U32,tail,count)} <> rest
    case _ _: None{}

def data_packet(+id: U32, ack: U32, parsed: Maybe<&2, List<&2, Message>>) -> Datagram:
  match parsed:
    case Some{msgs}: DataPacket{id, ack, msgs}
    case None{}: BadPacket{id}

def parse(xs: Wire.Bytes) -> Datagram:
  match xs:
    case 1 <> a <> b <> c <> d <> e <> f <> g <> h <> tail:
      nonce = {WideOps.W{Wire.le32(a,b,c,d), Wire.le32(e,f,g,h)} : WideOps.Wide}
      Bool.pick(Datagram, (Wire.size(tail) >= 23 : U32), Knock{nonce}, Ignore{})
    case 3 <> a <> b <> c <> d <> e <> f <> g <> h <> i <> j <> k <> l <> m <> n <> o <> p <> []:
      Connect{WideOps.W{Wire.le32(a,b,c,d),Wire.le32(e,f,g,h)}, WideOps.W{Wire.le32(i,j,k,l),Wire.le32(m,n,o,p)}}
    case 6 <> a <> b <> c <> d <> []: Bye{Wire.le32(a,b,c,d)}
    case 5 <> a <> b <> c <> d <> e <> f <> g <> h <> _ <> _ <> _ <> _ <> _ <> _ <> _ <> _ <> _ <> _ <> l <> m <> tail:
      data_packet(Wire.le32(a,b,c,d),Wire.le32(e,f,g,h),sections(U32.to_nat(Wire.le16(l,m)),tail))
    case _: Ignore{}

def challenge(n: WideOps.Wide, cookie: WideOps.Wide) -> Wire.Bytes:
  2 <> Wire.u64(n,Wire.u64(cookie,[]))

def accept(n: WideOps.Wide, id: U32) -> Wire.Bytes:
  4 <> Wire.u64(n,Wire.u32(id,[]))

def bye(id: U32) -> Wire.Bytes:
  6 <> Wire.u32(id,[])

# Maintain a small ordered receive window. A missing sequence blocks delivery.
type Receiver is Data:
  Rx{expect: U32, future: List<&2, Message>}

def insert_order(c: Cmp, n: U32, b: Wire.Bytes, rest: List<&2, Message>, seq: U32,
  body: Wire.Bytes, later: Unit -> List<&2, Message>) -> List<&2, Message>:
  match c:
    case LT{}: Msg{seq,body} <> Msg{n,b} <> rest
    case EQ{}: Msg{n,b} <> rest
    case GT{}: Msg{n,b} <> later(Unit{})

def sorted(xs: List<&2, Message>, +seq: U32, +body: Wire.Bytes) -> List<&2, Message>:
  match xs:
    case []: [Msg{seq,body}]
    case Msg{+n,+b} <> +rest:
      insert_order(U32.cmp(seq,n),n,b,rest,seq,body,_ => sorted(rest,seq,body))

def collect(msgs: List<&2, Message>, +expect: U32, +future: List<&2, Message>) -> List<&2, Message>:
  match msgs:
    case []: future
    case Msg{+seq,b} <> rest:
      within = ((seq - expect : U32) < 128 : U32)
      collect(rest,expect,Bool.pick(List<&2, Message>,within,sorted(future,seq,b),future))

type Inbox is Data:
  Received{rx: Receiver, cmds: List<&2, Wire.Input>}

def prepend(xs: List<&2, Wire.Input>, r: Inbox) -> Inbox:
  Received{rx,tail} = r
  Received{rx,List.append(&2,Wire.Input,xs,tail)}

def gap(ok: Bool, expect: U32, +future: List<&2, Message>, data: Wire.Bytes, rest: Unit -> Inbox) -> Inbox:
  match ok:
    case True{}: prepend(Wire.decode_frames(512n,data),rest(Unit{}))
    case False{}: Received{Rx{expect,future},[]}

def deliver(future: List<&2, Message>, +expect: U32) -> Inbox:
  match future:
    case []: Received{Rx{expect,[]},[]}
    case Msg{+seq,+data} <> +tail:
      gap(U32.is_eq(seq,expect),expect,Msg{seq,data} <> tail,data,
        _ => deliver(tail,(expect + 1 : U32)))

def receive(rx: Receiver, msgs: List<&2, Message>) -> Inbox:
  Rx{+expect,future} = rx
  deliver(collect(msgs,expect,future),expect)

# Group whole frames in linear time by accumulating them in reverse.
def flatten(rev: List<&2, Wire.Block>, tail: Wire.Span) -> Wire.Span:
  match rev tail:
    case [] bytes: bytes
    case Wire.B{_,xs} <> rest Wire.Stop{}: flatten(rest,xs)
    case Wire.B{_,xs} <> rest bytes: flatten(rest,Wire.Chain{xs,bytes})

type Groups is Data:
  Grouped{size: U32, partial: List<&2, Wire.Block>, full: List<&2, Wire.Block>}

def add_frame(fits: Bool, +n: U32, +f: Wire.Block, +size: U32, partial: List<&2, Wire.Block>,
  full: List<&2, Wire.Block>) -> Groups:
  match fits:
    case True{}: Grouped{(size + n : U32),f <> partial,full}
    case False{}: Grouped{n,[f],Wire.B{size,flatten(partial,Wire.Stop{})} <> full}

def groups(xs: List<&2, Wire.Block>, +limit: U32, state: Groups) -> List<&2, Wire.Block>:
  match xs state:
    case [] Grouped{0,_,full}: List.reverse(&2,Wire.Block,full)
    case [] Grouped{n,partial,full}: List.reverse(&2,Wire.Block,Wire.B{n,flatten(partial,Wire.Stop{})} <> full)
    case Wire.B{+n,bytes} <> rest Grouped{+size,partial,full}:
      groups(rest,limit,add_frame(((size + n : U32) <= limit : U32),n,Wire.B{n,bytes},size,partial,full))

type Pending is Data:
  Held{seq: U32, sent: U32, body: Wire.Block}

type Sender is Data:
  Tx{next: U32, pending: List<&2, Pending>}

def keep(ok: Bool, h: Pending, t: List<&2, Pending>, later: Unit -> List<&2, Pending>) -> List<&2, Pending>:
  match ok:
    case True{}: h <> t
    case False{}: later(Unit{})

def trim(xs: List<&2, Pending>, +ack: U32) -> List<&2, Pending>:
  match xs:
    case []: []
    case Held{+n,t,b} <> +rest:
      keep((n >= ack : U32),Held{n,t,b},rest,_ => trim(rest,ack))

def acknowledge(tx: Sender, +ack: U32) -> Sender:
  Tx{+n,xs} = tx
  Tx{n,trim(xs,Bool.pick(U32,(ack <= n : U32),ack,0))}

type Segment is Data:
  Part{reliable: U32, body: Wire.Span}

type Dispatch is Data:
  Sending{tx: Sender, segments: List<&2, Segment>}

def rel(seq: U32, b: Wire.Block) -> Segment:
  Wire.B{n,xs} = b
  Part{1,Wire.Little{4,seq,Wire.Little{2,n,xs}}}

def carry(p: Pending, seg: Maybe<&2, Segment>, out: Dispatch) -> Dispatch:
  match seg out:
    case Some{s} Sending{Tx{n,xs},ss}: Sending{Tx{n,p <> xs},s <> ss}
    case None{} Sending{Tx{n,xs},ss}: Sending{Tx{n,p <> xs},ss}

def fresh(xs: List<&2, Wire.Block>, +seq: U32, +tick: U32) -> Dispatch:
  match xs:
    case []: Sending{Tx{seq,[]},[]}
    case +b <> rest:
      carry(Held{seq,tick,b},Some{rel(seq,b)},fresh(rest,(seq + 1 : U32),tick))

def resend(due: Bool, +seq: U32, sent: U32, tick: U32, +b: Wire.Block, out: Dispatch) -> Dispatch:
  match due:
    case True{}: carry(Held{seq,tick,b},Some{rel(seq,b)},out)
    case False{}: carry(Held{seq,sent,b},None{},out)

def pending(xs: List<&2, Pending>, +tick: U32, out: Dispatch) -> Dispatch:
  match xs:
    case []: out
    case Held{n,+sent,b} <> rest:
      resend(((tick - sent : U32) >= 5 : U32),n,sent,tick,b,pending(rest,tick,out))

def dispatch(tx: Sender, events: List<&2, Wire.Block>, +tick: U32) -> Dispatch:
  Tx{next,xs} = tx
  pending(xs,tick,fresh(groups(events,1300,Grouped{0,[],[]}),next,tick))

def unreliable(xs: List<&2, Wire.Block>) -> List<&2, Segment>:
  match xs:
    case []: []
    case Wire.B{_,bytes} <> rest: Part{0,bytes} <> unreliable(rest)

def packets(ss: List<&2, Segment>, +id: U32, +ack: U32, +tick: U32, +next: U32,
  +index: U32, +count: U32) -> List<&2, Wire.Span>:
  match ss:
    case []: []
    case Part{nr,body} <> rest:
      fields = (index + count * 256 + nr * 65536 : U32)
      packet = {Wire.Little{1,5,Wire.Words{id,ack,tick,next,Wire.Little{4,fields,body}}} : Wire.Span}
      packet <> packets(rest,id,ack,tick,next,(index + 1 : U32),count)

type Output is Data:
  Sent{tx: Sender, packets: List<&2, Wire.Span>}
  Overloaded{}

def limited(ok: Bool, tx: Sender, make: Unit -> List<&2, Wire.Span>) -> Output:
  match ok:
    case True{}: Sent{tx,make(Unit{})}
    case False{}: Overloaded{}

def wrap(d: Dispatch, states: List<&2, Wire.Block>, id: U32, ack: U32, tick: U32) -> Output:
  Sending{Tx{+next,+held},reliable} = d
  snaps = unreliable(groups(states,1379,Grouped{0,[],[]}))
  +ss = List.append(&2,Segment,reliable,snaps)
  +len = U32.from_nat(List.length(&2,Segment,ss))
  limited((len <= 255 : U32) && (List.length(&2,Pending,held) <= 400n : Nat),
    Tx{next,held},_ => packets(ss,id,ack,tick,next,0,len))

