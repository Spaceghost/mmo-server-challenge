import Base
import ./world.bend as World
import ./broadcast.bend as Broadcast
import ./session.bend as Session
import ./words.bend as WideOps
import ./visibility.bend as Vis
import ./game.bend as Game
import ./house.bend as House

# The contract uses binary64 trigonometry and retains both coordinates in
# binary64 between jumps. Bend 2's primitive floating-point type is F32.
def path64(initial: U32, alo: U32, ahi: U32, blo: U32, bhi: U32) -> IO(F32 & F32):
  import "./path64.c"
  import "./path64.js"

type Path is Data:
  Path{rng: WideOps.Wide, beacon: Game.Beacon}

def position(initial: U32, a: WideOps.Wide, b: WideOps.Wide, rng: WideOps.Wide) -> IO(Path):
  WideOps.W{al,ah} = a
  WideOps.W{bl,bh} = b
  do IO<Path>:
    point : F32 & F32 <- path64(initial,al,ah,bl,bh)
    return World.unpack(~F32,~F32,~Path,point,x => y => Path{rng,Game.At{x,y}})

def initial(seed: WideOps.Wide) -> IO(Path):
  World.unpack(~WideOps.Wide,~WideOps.Wide,~IO(Path),WideOps.draw(seed),s => a =>
    World.unpack(~WideOps.Wide,~WideOps.Wide,~IO(Path),WideOps.draw(s),next => b => position(1,a,b,next)))

def advance_path(jump: Bool, p: Path) -> IO(Path):
  match jump p:
    case True{} Path{rng,_}:
      World.unpack(~WideOps.Wide,~WideOps.Wide,~IO(Path),WideOps.draw(rng),s => a => position(0,a,WideOps.W{0,0},s))
    case False{} path: IO.pure(Path,path)

def publish(state: World.Ports & World.Census, tick: U32, beacon: Game.Beacon, +jump: Bool,
  previous: U32) -> IO(World.Ports & U32):
  match state:
    case Tuple{ports,World.Census{grid,+delta,hall}}:
      +total = (Bool.pick(U32,jump,0,previous) + delta : U32)
      do IO<World.Ports & U32>:
        out : World.Ports <- Broadcast.send(ports,Vis.candidates(grid),Broadcast.Clock{tick,beacon,jump,total,jump || U32.is_ne(delta,0),hall})
        return (out,total)

def simulate(projected: World.Ports & World.Motion, tick: U32, +b: Game.Beacon, jump: Bool,
  total: U32) -> IO(World.Ports & U32):
  (ports,motion) = projected
  moved = World.advance!(motion)
  publish(World.install(ports,moved,World.Census{Vis.Vacant{},0,House.empty},b),tick,b,jump,total)

def tick(ports: World.Ports, +path: Path, +number: U32, total: U32, jump: Bool, keys: Session.Keys) -> IO(World.Ports & U32):
  Path{_,+b} = path
  do IO<World.Ports & U32>:
    ready : World.Ports <- World.read(ports,number,b,keys)
    simulate(World.project(ready),number,b,jump,total)

def loop(fuel: Nat, ports: World.Ports, path: Path, +number: U32, total: U32,
  +deadline: Nat, +keys: Session.Keys) -> IO(Unit):
  match fuel:
    case 0n: IO.pure(Unit,Unit{})
    case 1n+more:
      +jump = U32.is_eq(U32.mod(number,1200),0)
      do IO<Unit>:
        now : Nat <- IO.now()
        IO.sleep(U32.from_nat(Nat.sub(deadline,now)))
        +next : Path <- advance_path(jump,path)
        step : World.Ports & U32 <- tick(ports,next,number,total,jump,keys)
        World.unpack(~World.Ports,~U32,~IO(Unit),step,world => points =>
          loop(more,world,next,(number + 1 : U32),points,Nat.add(deadline,50n),keys))

def start(config: Maybe<&2,U32>, seed: Maybe<&2,WideOps.Wide>) -> IO(Unit):
  match config seed:
    case Some{+port} Some{rng}:
      do IO<Unit>:
        ports : World.Ports <- World.bind(4n,0,port)
        path : Path <- initial(rng)
        a : U32 <- IO.try(U32,IO.random_u32())
        b : U32 <- IO.try(U32,IO.random_u32())
        c : U32 <- IO.try(U32,IO.random_u32())
        d : U32 <- IO.try(U32,IO.random_u32())
        IO.print("The Velvet Racket listening on UDP " ++ U32.show(port) ++ ".." ++ U32.show((port + 15 : U32)))
        now : Nat <- IO.now()
        loop(4294967295n,ports,path,1,0,Nat.add(now,50n),Session.Secret{WideOps.W{a,b},WideOps.W{c,d}})
    case _ _: IO.die(Unit,1,"PORT and HOTSPOT_SEED must be decimal integers")

def valid_port(p: Maybe<&2,U32>) -> Maybe<&2,U32>:
  match p:
    case Some{+n}: Bool.pick(Maybe<&2,U32>,(n > 0 : U32) && (n <= 65520 : U32),Some{n},None{})
    case None{}: None{}

def main() -> IO(Unit):
  do IO<Unit>:
    port : String <- IO.try(String,IO.get_env("PORT"))
    seed : String <- IO.try(String,IO.get_env("HOTSPOT_SEED"))
    start(valid_port(U32.read(port)),WideOps.decimal(seed,WideOps.W{0,0}))

