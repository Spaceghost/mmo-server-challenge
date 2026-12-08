# Hell Casino under load

The last official five-minute hold passed at **5,000 players** with 19 ms p99 tick jitter. At 6,000, p99 reached 682 ms while visibility remained 100% and the referee recorded zero drops or missed ticks. That run used a dedicated eight-vCPU game server and a separate load generator. [Official benchmark and logs](https://github.com/arjaythedev/mmo-server-challenge/pull/3#issuecomment-7489344994)

## What changed in the server

- One simulation advances everyone’s movement, wallets and tables. It builds a counting-sorted grid of 32-unit cells and writes each player’s exact 13-byte STATE row once per tick.
- Each viewer sees nearby players every tick. One quarter of viewers survey the wider area on each tick. Whole cells inside a distance band become runs of rows. At the edges the worker checks the exact squared distance. New passengers receive reliable INFO before their first position. LEAVE carries up to 256 departing identities per frame.
- Five ticks of exact positions let neighboring viewers reuse rows for whole cells that were visible at both surveys. A viewer keeps a short list for the 150–155-unit buffer and new arrivals. Disconnects use full session identities. During mass departures a spatial index limits the search to passengers who could have been in view.
- The sixteen UDP ports divide snapshot construction among the CPUs available to the process. Finished datagrams remain immutable in bounded per-port queues until the sending thread returns their storage. When a sender falls behind, the producer waits for a free block. Linux can segment one large write per destination into legal datagrams. Routes that reject UDP segmentation use ordinary UDP. Each port retains its order through either path.
- Cookie-validated reconnects look up the peer in a hash table. The 65,536 session slots carry generation-checked identities. Humans and load clients go through the same handshake, game, visibility and socket code. Browser assets stay with the bridge.

## Measuring a crowded ship

The Fedora tests used an i7-9700K with four available CPU cores. The stock referee and server each received two. The lightweight UDP driver used one core and the server received the other three. Each socket test ran over Linux loopback. The world seed was 390247388 and the stock referee’s bot seed was 718.

| Stock referee on Fedora | Players | Tick jitter p95 / p99 | Result |
| --- | ---: | ---: | --- |
| Five-minute hold | 2,500 | 8 / 11 ms | **Pass**. All visibility checks passed, 0% missed ticks, 0% drops.  |
| One-minute ramp, initial revision | 3,000 | 72 / 74 ms | **Fail** on p95 jitter. All visibility checks passed. The 2,500-player half-step passed. |

| Real UDP workload | Players | Duration | Mean rate | Slowest guest |
| --- | ---: | ---: | ---: | ---: |
| 40% pursuing the hotspot | 10,000 | 300 s | **20.000 Hz** | 19.999 Hz |
| 40% pursuing the hotspot, packed UDP and spatial runs | 20,000 | 300 s | **13.140 Hz** | Unrecorded |
| 40% pursuing the hotspot, shared position history | 20,000 | 300 s | **13.555 Hz** | 13.552 Hz |
| Wandering between waypoints | 20,000 | 120 s | **19.677 Hz** | 19.671 Hz |

At 10,000 the five-minute crowded run delivered 60,003,210 tick ends and 5,533,720,373 position records. Every passenger stayed online and the driver reported zero tick gaps or incomplete snapshots. At 20,000 the initial revision delivered 78,849,369 tick ends in five minutes. Sustaining 20 Hz at that population requires 120 million. The 42-byte transport control delivered all 7.2 million expected datagrams at 19.97 Hz. [Machine-readable results, failures and build hashes](results.json)

The matched two-minute stock-referee hold at 3,000 went from 287 ms p99 on the previous build to 48 ms on the first revision. An intermediate build passed a five-minute hold at 3,000 with 90 ms p99. The results include the original binary hashes. Each official score requires the challenge host.

The 256-player oracle made 98,990,420 pair checks, found 0 errors and exercised 15 kernel-segmentation fallbacks. Disconnecting and reconnecting half of a concentrated group at once passed another 98,867,108 checks, including removal of the previous session identities.

### Visibility comparison

Each variant produced 2,684,355,337 STATE rows apiece across the same 600 measured ticks at 20,000 players. The clients followed the same trajectories and the seeded game dealt the same outcomes. These times include client callbacks in the in-process replay.

| Snapshot implementation | Work p50 | Work p95 | Work p99 |
| --- | ---: | ---: | ---: |
| Packed UDP and spatial runs | 34.4 ms | 45.4 ms | 52.0 ms |
| Spatial recipient order | 31.4 ms | 41.2 ms | 46.7 ms |
| Shared position history prototype | 28.6 ms | 39.1 ms | 43.7 ms |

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

The additional driver connects exclusively to 127.0.0.1. By default one socket hosts up to sixteen distinct sessions, one on each server port. Set `CROWD_CHANNELS=64` to batch across sessions on 64 receive sockets. In that mode each group uses its own 127/8 address and the sockets bind exclusively to the loopback device. Every player still has a unique UDP flow and a separate authenticated session. Each guest steers using its own acknowledged position, sends MOVE up to five times per second and uses the house action. With a 40% chase rate, those guests pick destinations within 300 units of the live hotspot and follow it when it moves. The others walk between waypoints. The timer starts once everyone is welcomed. The driver checks framing, segment completeness, tick gaps and the delivered rate. The official referee additionally judges jitter, movement, visibility and game rules.

```sh
mkdir -p build/scaling
cc -std=gnu11 -O3 -ffp-contract=off -Wall -Wextra -Werror \
  research/scaling/loopback.c -lm -o build/scaling/loopback
cc -std=gnu11 -O3 -ffp-contract=off -Wall -Wextra -Werror -shared -fPIC \
  research/scaling/replay.c -ldl -lm -o build/scaling/replay.so

# In one terminal, on an unused group of sixteen local UDP ports.
BIND_ADDRESS=127.0.0.1 PORT=19632 HOTSPOT_SEED=390247388 \
  taskset -c 0,1,2 ./build/hellcasino

# In another terminal on the same host.
ulimit -Sn 8192
CROWD_SWEEP=1 taskset -c 3 ./build/scaling/loopback 19632 20000 300 40
```

The replay driver sends the same protocol to the built executable in process. It replaces the UDP syscalls and the tick sleep, and decodes every produced datagram. Delivery is synchronous at the worker barrier. The reported tick work includes fixture callbacks and omits kernel transmission and wall-clock pacing. Set `REPLAY_CLOCK=1` to fix the clock that seeds spawns and casino decisions when comparing builds. The driver still measures elapsed work on the host clock. A small independent oracle compares every directed player pair against authoritative self positions every tick. The stress case forces reconnects, a concentrated crowd and kernel rejection of segmented writes.

```sh
export BIND_ADDRESS=127.0.0.1 PORT=19600 HOTSPOT_SEED=390247388
CROWD=256 CHASE_PERCENT=100 TIGHT_CROWD=1 RECONNECT_TICK=80 REJECT_GSO=1 \
  AUDIT=1 WARM_TICKS=1400 SAMPLE_TICKS=120 \
  LD_PRELOAD="$PWD/build/scaling/replay.so" ./build/hellcasino
REPLAY_CLOCK=1 CROWD=20000 WARM_TICKS=2400 SAMPLE_TICKS=6000 \
  LD_PRELOAD="$PWD/build/scaling/replay.so" ./build/hellcasino
```

The transport-only control uses the production UDP queues and 20,000 recipients on real local sockets. It sends one minimum-sized 42-byte tick per guest. The first three available CPUs serve the packets and the fourth drains the sockets. The control takes about twenty seconds.

```sh
cc -std=gnu11 -O3 -Wall -Wextra -Werror -pthread -I. \
  research/scaling/udp_floor.c linux.c -lcrypto -o build/scaling/udp-floor
ulimit -Sn 8192
PORT=19360 taskset -c 0,1,2,3 ./build/scaling/udp-floor
```
