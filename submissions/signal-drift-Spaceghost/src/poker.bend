import Base
import ./words.bend as W
import ./tables.bend as Cash

def Cards() -> Data:
  List<&2,U32>

def deck(+n: Nat) -> Cards:
  match n:
    case 0n: []
    case 1n+k: U32.from_nat(k) <> deck(k)

type Pick is Data:
  Pick{card: U32, rest: Cards}

def replace(top: U32, p: Pick) -> Pick:
  Pick{c,rest} = p
  Pick{c,top <> rest}

def take(index: Nat, xs: Cards) -> Pick:
  match index xs:
    case 0n c <> rest: Pick{c,rest}
    case 1n+k c <> rest: replace(c,take(k,rest))
    case _ Nil{}: Pick{255,[]}

type Draw is Data:
  Draw{cards: Cards, next: U32}

def prepend(c: U32, d: Draw) -> Draw:
  Draw{xs,r} = d
  Draw{c <> xs,r}

def step(p: Pick, f: U32 -> Cards -> Draw) -> Draw:
  Pick{c,xs} = p
  f(c,xs)

def deal(n: Nat, xs: Cards, +size: U32, rng: U32) -> Draw:
  match n:
    case 0n: Draw{[],rng}
    case 1n+k:
      +r = Cash.random(rng)
      p = take(U32.to_nat(W.high_mul(r,size)),xs)
      step(p,c => rem => prepend(c,deal(k,rem,(size - 1 : U32),r)))

type Hand is Data:
  Hand{a: Cards, b: Cards, board: Cards, next: U32}

def layout(kind: U32, d: Draw) -> Hand:
  match kind d:
    case 0 Draw{+xs,rng}: Hand{List.take(&2,U32,xs,2n),List.take(&2,U32,List.drop(&2,U32,xs,2n),2n),
      List.take(&2,U32,List.drop(&2,U32,xs,4n),5n),rng}
    case _ Draw{+xs,rng}: Hand{List.take(&2,U32,xs,5n),List.drop(&2,U32,xs,5n),[],rng}

def shuffled(kind: U32, seed: U32) -> Hand:
  layout(kind,deal(10n,deck(52n),52,seed))

type Ranks is Data:
  Ranks{one: U32, two: U32, three: U32, four: U32, clubs: U32, diamonds: U32, hearts: U32, spades: U32}

def bit(n: U32) -> U32:
  W.left(1,n)

def suit(add: Bool, +prev: U32, b: U32) -> U32:
  Bool.pick(U32,add,U32.or(prev,b),prev)

def count(xs: Cards, r: Ranks) -> Ranks:
  match xs r:
    case [] stats: stats
    case +card <> rest Ranks{+one,+two,+three,four,c,d,h,s}:
      +b = bit((2 + U32.mod(card,13) : U32))
      +k = U32.div(card,13)
      count(rest,Ranks{U32.or(one,b),U32.or(two,U32.and(one,b)),U32.or(three,U32.and(two,b)),
        U32.or(four,U32.and(three,b)),suit(U32.is_eq(k,0),c,b),suit(U32.is_eq(k,1),d,b),
        suit(U32.is_eq(k,2),h,b),suit(U32.is_eq(k,3),s,b)})

def choose(yes: Bool, value: U32, rest: Unit -> U32) -> U32:
  match yes:
    case True{}: value
    case False{}: rest(Unit{})

def high(+fuel: Nat, +mask: U32) -> U32:
  match fuel:
    case 0n: 0
    case 1n+k:
      +at = U32.from_nat(k)
      choose(U32.is_ne(U32.and(mask,bit(at)),0),at,_ => high(k,mask))

def without(mask: U32, rank: U32) -> U32:
  U32.and(mask,U32.xor(4294967295,bit(rank)))

def top(n: Nat, +mask: U32, acc: U32) -> U32:
  match n:
    case 0n: acc
    case 1n+k:
      +r = high(15n,mask)
      top(k,without(mask,r),(acc * 16 + r : U32))

def straight(+mask: U32) -> U32:
  +m = U32.or(mask,Bool.pick(U32,U32.is_ne(U32.and(mask,16384),0),2,0))
  pairs = U32.and(W.left(m,1),W.left(m,2))
  ends = U32.and(W.left(m,3),W.left(m,4))
  high(15n,U32.and(m,U32.and(pairs,ends)))

def flush(+mask: U32) -> U32:
  # The fifth selected rank is zero if the suit has fewer than five cards.
  +k = top(5n,mask,0)
  Bool.pick(U32,U32.is_eq(U32.and(k,15),0),0,(5242880 + k : U32))

def score(r: Ranks) -> U32:
  Ranks{+one,+two,three,four,+c,+d,+h,+s} = r
  +quad = high(15n,four)
  +trip = high(15n,three)
  +pair = high(15n,two)
  +second = high(15n,without(two,pair))
  +full = high(15n,without(two,trip))
  +st = straight(one)
  +sf = U32.max(U32.max(straight(c),straight(d)),U32.max(straight(h),straight(s)))
  +fl = U32.max(U32.max(flush(c),flush(d)),U32.max(flush(h),flush(s)))
  +highcard = top(5n,one,0)
  +pairscore = Bool.pick(U32,U32.is_ne(pair,0),(1048576 + pair * 4096 + top(3n,without(one,pair),0) : U32),highcard)
  +two_score = Bool.pick(U32,U32.is_ne(second,0),(2097152 + pair * 256 + second * 16 + high(15n,without(without(one,pair),second)) : U32),pairscore)
  +three_score = Bool.pick(U32,U32.is_ne(trip,0),(3145728 + trip * 256 + top(2n,without(one,trip),0) : U32),two_score)
  +straight_score = Bool.pick(U32,U32.is_ne(st,0),(4194304 + st : U32),three_score)
  +house = Bool.pick(U32,U32.is_ne(trip,0) && U32.is_ne(full,0),(6291456 + trip * 16 + full : U32),U32.max(fl,straight_score))
  +quads = Bool.pick(U32,U32.is_ne(quad,0),(7340032 + quad * 16 + high(15n,without(one,quad)) : U32),house)
  Bool.pick(U32,U32.is_ne(sf,0),(8388608 + sf : U32),quads)

def rank(cards: Cards) -> U32:
  score(count(cards,Ranks{0,0,0,0,0,0,0,0}))

def category(v: U32) -> String:
  match v:
    case 0: "High card"
    case 1: "One pair"
    case 2: "Two pair"
    case 3: "Three of a kind"
    case 4: "Straight"
    case 5: "Flush"
    case 6: "Full house"
    case 7: "Four of a kind"
    case _: "Straight flush"

