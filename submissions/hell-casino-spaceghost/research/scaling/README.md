# Hell Casino under load

The last official five-minute hold passed at **5,000 players** with 19 ms p99 tick jitter. At 6,000, p99 reached 682 ms while visibility remained 100% and the referee recorded zero drops or missed ticks. That run used a dedicated eight-vCPU game server and a separate load generator. [Official benchmark and logs](https://github.com/arjaythedev/mmo-server-challenge/pull/3#issuecomment-7489344994)

## What changed in the server

- One simulation advances everyone’s movement, wallets and tables. It builds a counting-sorted grid of 32-unit cells and writes each player’s exact 13-byte STATE row once per tick.
- Each viewer sees nearby players every tick. One quarter of viewers survey the wider area on each tick. Whole cells inside a distance band become runs of rows. At the edges the worker checks the exact squared distance. New passengers receive reliable INFO before their first position. LEAVE carries up to 256 departing identities per frame.
- The sixteen UDP ports divide snapshot construction among the CPUs available to the process. Finished datagrams remain immutable in bounded per-port queues until the sending thread returns their storage. A slow sender applies backpressure. Linux can segment one large write per destination into legal datagrams. Routes that reject UDP segmentation use ordinary UDP. Each port retains its order through either path.
- Cookie-validated reconnects look up the peer in a hash table. The 65,536 session slots carry generation-checked identities. Humans and load clients go through the same handshake, game, visibility and socket code. Browser assets stay with the bridge.

## Measuring a crowded ship

The Fedora tests used an i7-9700K with four available CPU cores. The stock referee and server each received two. The lightweight UDP driver used one core and the server received the other three. Each socket test ran over Linux loopback. The world seed was 390247388 and the stock referee’s bot seed was 718.

| Workload | Players | Result |
| --- | ---: | --- |
| Stock referee, five-minute hold | 2,500 | **Pass**. Jitter 8 ms p95 and 11 ms p99. Zero missed ticks or drops and all 14,282,880 visibility checks passed. |
| Stock referee, one-minute ramp | 3,000 | **Fail**. Jitter 72 ms p95 and 74 ms p99. All visibility checks passed. The 2,500-player half-step passed. |
| UDP, 40% chasing, 300 s | 20,000 | **13.14 Hz** average. 20,000 online, 0 tick gaps and 0 incomplete snapshots. |

At 20,000, the five-minute crowded UDP run delivered 78,849,369 TICK_ENDs and 13,090,233,588 position records. The 20 Hz target requires 120 million tick ends in five minutes. The last official score remains 5,000. [Machine-readable results](results.json)

In a matched 3,000-player, two-minute stock-referee hold, the previous build failed at 287 ms p99. The first revision passed at 48 ms. A later development build passed a five-minute hold at 3,000 with 90 ms p99. The binary hashes in the results identify each build. The independent 256-player visibility oracle made 98,990,420 pair checks with zero errors and forced 17 segmentation fallbacks.

## Reproduction

Build from the submission directory with the upstream Nelua compiler pinned in install.sh. The stock referee comes from the challenge repository. Each hold starts with a fresh server and includes the normal join ramp before the five-minute measurement. Select disjoint sets of available CPUs on the local host. [Referee source](https://github.com/arjaythedev/mmo-server-challenge/tree/39fd6b042a6052dd4273ca612b23392121e29270/crates/bot)

```sh
./build.sh
(cd "$CHALLENGE" && cargo build --release --locked -p tide-bot)
python3 research/shootout/run.py nelua --server build/hellcasino \
  --bot "$CHALLENGE/target/release/tide-bot" --seed 390247388 --bot-seed 718 \
  --server-cpus 0,1 --bot-cpus 2,3 --mode hold --count 2500 --seconds 300 \
  --output /tmp/hellcasino-hold
```

The additional driver connects exclusively to 127.0.0.1. One socket hosts up to sixteen distinct sessions, one on each server port. Each guest steers using its own acknowledged position, sends MOVE up to five times per second and uses the house action. With a 40% chase rate, those guests pick destinations within 300 units of the live hotspot and follow it when it moves. The others walk between waypoints. The timer starts once everyone is welcomed. The driver checks framing, segment completeness, tick gaps and the delivered rate. The official referee additionally judges jitter, movement, visibility and game rules.

```sh
mkdir -p build/scaling
cc -std=gnu11 -O3 -ffp-contract=off -Wall -Wextra -Werror \
  research/scaling/loopback.c -lm -o build/scaling/loopback
cc -std=gnu11 -O3 -ffp-contract=off -Wall -Wextra -Werror -shared -fPIC \
  research/scaling/replay.c -lm -o build/scaling/replay.so

# In one terminal, on an unused group of sixteen local UDP ports.
BIND_ADDRESS=127.0.0.1 PORT=19632 HOTSPOT_SEED=390247388 \
  taskset -c 0,1,2 ./build/hellcasino

# In another terminal on the same host.
ulimit -Sn 8192
CROWD_SWEEP=1 taskset -c 3 ./build/scaling/loopback 19632 20000 300 40
```

The replay driver sends the same protocol to the built executable in process. It replaces the UDP syscalls and the tick sleep, and decodes every produced datagram. Delivery is synchronous at the worker barrier. The reported tick work includes fixture callbacks and omits kernel transmission and wall-clock pacing. A small independent oracle compares every directed player pair against authoritative self positions every tick. The stress case forces reconnects, a concentrated crowd and kernel rejection of segmented writes.

```sh
export BIND_ADDRESS=127.0.0.1 PORT=19600 HOTSPOT_SEED=390247388
CROWD=256 CHASE_PERCENT=100 TIGHT_CROWD=1 RECONNECT_TICK=80 REJECT_GSO=1 \
  AUDIT=1 WARM_TICKS=1400 SAMPLE_TICKS=120 \
  LD_PRELOAD="$PWD/build/scaling/replay.so" ./build/hellcasino
CROWD=20000 WARM_TICKS=2400 SAMPLE_TICKS=6000 \
  LD_PRELOAD="$PWD/build/scaling/replay.so" ./build/hellcasino
```
