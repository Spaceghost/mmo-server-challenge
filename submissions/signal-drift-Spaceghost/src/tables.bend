import Base
import ./words.bend as WideOps
import ./wire.bend as Wire

type Wallet is Data:
  Wallet{chips: U32, last: U32, rng: U32}

def random(+v: U32) -> U32:
  +a = U32.xor(v,WideOps.left(v,13))
  +b = U32.xor(a,WideOps.right(a,17))
  U32.xor(b,WideOps.left(b,5))

def credit(+chips: U32, amount: U32) -> U32:
  U32.min((chips + amount : U32),1000000000)

def bank(chips: U32) -> Wire.Block:
  Wire.frame(163,4,Wire.u32(chips,[]))

