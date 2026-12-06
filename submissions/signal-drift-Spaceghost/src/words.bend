import Base

# Two little-endian limbs for wire balances, nonces and SplitMix64.
type Wide is Data:
  W{lo: U32, hi: U32}

def add(a: Wide, b: Wide) -> Wide:
  W{+al, ah} = a
  W{bl, bh} = b
  +lo = (al + bl : U32)
  W{lo, (ah + bh + Bool.to_u32(U32.is_lt(lo, al)) : U32)}

def xor(a: Wide, b: Wide) -> Wide:
  W{al, ah} = a
  W{bl, bh} = b
  W{U32.xor(al, bl), U32.xor(ah, bh)}

def right(v: U32, n: U32) -> U32:
  U32.shrn(v, U32.to_nat(n))

def left(v: U32, n: U32) -> U32:
  U32.shln(v, U32.to_nat(n))

def shr(a: Wide, +n: U32) -> Wide:
  W{lo, +hi} = a
  W{U32.or(right(lo, n), left(hi, (32 - n : U32))), right(hi, n)}

def rol(a: Wide, +n: U32) -> Wide:
  W{+lo, +hi} = a
  +m = (32 - n : U32)
  W{U32.or(left(lo, n), right(hi, m)), U32.or(left(hi, n), right(lo, m))}

def swap(a: Wide) -> Wide:
  W{lo, hi} = a
  W{hi, lo}

def equal(a: Wide, b: Wide) -> Bool:
  W{al, ah} = a
  W{bl, bh} = b
  U32.is_eq(al, bl) && U32.is_eq(ah, bh)

def high_mul(+a: U32, +b: U32) -> U32:
  +a0 = U32.and(a, 65535)
  +a1 = right(a, 16)
  +b0 = U32.and(b, 65535)
  +b1 = right(b, 16)
  +mid = (a1 * b0 + right((a0 * b0 : U32), 16) : U32)
  top = right((a0 * b1 + U32.and(mid, 65535) : U32), 16)
  (a1 * b1 + right(mid, 16) + top : U32)

def mul(a: Wide, b: Wide) -> Wide:
  W{+al, ah} = a
  W{+bl, bh} = b
  W{(al * bl : U32), (high_mul(al, bl) + ah * bl + al * bh : U32)}

def decimal(s: String, acc: Wide) -> Maybe<&2, Wide>:
  match s:
    case SNil{}:
      Some{acc}
    case SCon{Chr{+c}, t}:
      do Maybe<&2, Wide>:
        digit : U32 <- Bool.pick(Maybe<&2, U32>, (c >= 48 : U32) && (c <= 57 : U32), Some{(c - 48 : U32)}, None{})
        decimal(t, add(mul(acc, W{10, 0}), W{digit, 0}))

def draw(state: Wide) -> Wide & Wide:
  +next = add(state, W{2135587861, 2654435769})
  +a = mul(xor(next, shr(next, 30)), W{484763065, 3210233709})
  +b = mul(xor(a, shr(a, 27)), W{321982955, 2496678331})
  (next, xor(b, shr(b, 31)))

# SipHash-2-4 over two 64-bit message words followed by the length block.
type Sip is Data:
  S{a: Wide, b: Wide, c: Wide, d: Wide}

def sip_round(s: Sip) -> Sip:
  S{a, +b, c, +d} = s
  +ab = add(a, b)
  +cd = add(c, d)
  +bb = xor(rol(b, 13), ab)
  +dd = xor(rol(d, 16), cd)
  +ad = add(swap(ab), dd)
  +cb = add(cd, bb)
  S{ad, xor(rol(bb, 17), cb), swap(cb), xor(rol(dd, 21), ad)}

def fold_message(s: Sip, m: Wide) -> Sip:
  S{p, q, r, t} = s
  S{xor(p, m), q, r, t}

def digest(s: Sip) -> Wide:
  S{p, q, r, t} = s
  xor(xor(p, q), xor(r, t))

def end_hash(s: Sip) -> Wide:
  S{a, b, c, d} = s
  digest(sip_round(sip_round(sip_round(sip_round(S{a, b, xor(c, W{255, 0}), d})))))

def absorb(s: Sip, +m: Wide) -> Sip:
  S{a, b, c, d} = s
  fold_message(sip_round(sip_round(S{a, b, c, xor(d, m)})), m)

def cookie(+k0: Wide, +k1: Wide, address: Wide, nonce: Wide) -> Wide:
  init = {S{xor(k0, W{1886610805, 1936682341}), xor(k1, W{1852075885, 1685025377}),
           xor(k0, W{1852142177, 1819895653}), xor(k1, W{2037671283, 1952801890})} : Sip}
  end_hash(absorb(absorb(absorb(init, address), nonce), W{0, 268435456}))

def ipv4(s: String, +acc: U32, +octet: U32) -> U32:
  match s:
    case SNil{}:
      (acc + octet : U32)
    case SCon{Chr{+c}, t}:
      +dot = U32.is_eq(c, 46)
      ipv4(t, Bool.pick(U32, dot, left((acc + octet : U32), 8), acc),
        Bool.pick(U32, dot, 0, (octet * 10 + c - 48 : U32)))

