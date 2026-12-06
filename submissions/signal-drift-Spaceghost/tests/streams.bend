import Base
import ../src/words.bend as W64
import ../src/wire.bend as Wire
import ../src/transport.bend as Net
import ../src/client.bend as Client

# Published SipHash-2-4 vector for the sixteen bytes 00 through 0f,
# keyed by those same sixteen bytes.
def cookie_vector() -> Bool:
  +k0 = {W64.W{50462976,117835012} : W64.Wide}
  +k1 = {W64.W{185207048,252579084} : W64.Wide}
  W64.equal(W64.cookie(k0,k1,k0,k1),W64.W{1472371675,1059769471})

def queued(b: Wire.Block, n: U32) -> Net.Message:
  Net.Msg{n,Client.payload(b)}

def once(inbox: Net.Inbox) -> Bool:
  match inbox:
    case Net.Received{Net.Rx{3,Nil{}},Wire.Use{21} <> Wire.Use{22} <> []}: True{}
    case _: False{}

def close_gap(first: Net.Inbox, msg: Net.Message) -> Bool:
  match first:
    case Net.Received{rx,Nil{}}: once(Net.receive(rx,[msg]))
    case _: False{}

def ordering() -> Bool:
  +second = queued(Wire.frame(3,4,Wire.u32(22,[])),2)
  close_gap(Net.receive(Net.Rx{1,[]},[second,second]),queued(Wire.frame(3,4,Wire.u32(21,[])),1))

def status(c: Client.Client) -> Bool:
  match c:
    case Client.Client{Client.Model{Client.ShipStatus{7,52,x,y,1},Client.Signal{_,_,25,_,_,_,_},_},Nil{}}:
      F32.is_eq(x,10.5) && F32.is_eq(y,77.0)
    case _: False{}

def fragmented() -> Bool:
  a = Client.payload(Wire.welcome(7,51,0.0,2.0,"Pilot7"))
  b = Client.payload(Wire.end(52,3,10.5,77.0,1))
  c = Client.payload(Wire.frame(160,4,Wire.u32(25,[])))
  +all = Wire.append(a,Wire.append(b,c))
  # Split inside the length prefix and inside WELCOME. The final fragment
  # also contains two complete frames.
  +rest = List.drop(&2,U32,all,1n)
  one = Client.feed(Client.start(),List.take(&2,U32,all,1n))
  two = Client.feed(one,List.take(&2,U32,rest,7n))
  status(Client.feed(two,List.drop(&2,U32,rest,7n)))

def main() -> IO(Unit):
  Bool.pick(IO(Unit),cookie_vector() && ordering() && fragmented(),IO.print("PASS stream and cookie vectors"),
    IO.die(Unit,1,"stream or cookie vector failed"))

