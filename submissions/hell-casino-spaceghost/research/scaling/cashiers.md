# Traffic between cashier exchanges

Hell Casino has nine 300 × 300-unit cashier exchanges on a continuous 10,000 × 10,000-unit floor. The seeded hotspot algorithm moves the chip cart every minute and accepts destinations on those exchanges. Every cell is walkable on foot. A passenger can also step onto a cashier platform inside an exchange. Layer changes preserve visibility in both directions. Reception desks within 3,000 units of the current cart take boarding parties of up to twelve. [Challenge terrain rules](https://github.com/arjaythedev/mmo-server-challenge/blob/6df619e9f5155a57cbf3c3f9f25cf39c335bbe8f/docs/CORE.md#terrain) · [DOORBUSTER’s Grand Concourse](https://github.com/miniminh/mmo-server-challenge/commit/effe7f350b3c1dde28bbd970a9ea89cf2fa60f58)

For a pair that stays within 50 units, the core requires 20 exact position records per second in each direction. At 50–150 units it requires at least five. Each record costs 13 payload bytes. Exchanges one hotspot jump apart change where groups of players converge in transit. Once the chasers gather at the cart, the full update cost still applies. The server sends every required coordinate and the normal HOTSPOT frames. The private TICK_END value 0x80 tells a passenger the platform is accessible. Compact tips take priority on that tick. The platform map takes 20,000 bytes in memory. Storing the terrain layer in existing padding keeps the player record at 192 bytes.

## Local stock referee

Three 2,500-player runs on separate server and load-generator CPU pairs used the unmodified referee, identical hotspot and bot seeds, and five minutes at full population. All three passed with 100% sampled visibility, zero missed ticks and zero disconnects. Received IPv4 includes 28 bytes of IP and UDP headers per datagram.

| Layout and boarding | Received IPv4 bytes/player/s | First chasers within 300 | Tick jitter p95 / p99 |
| --- | ---: | ---: | ---: |
| Open floor | 11,888 | 681 / 971 | 8 / 14 ms |
| Exchanges, original boarding | 10,484 | 451 / 1,009 | 9 / 15 ms |
| Exchanges, nearby boarding | 12,261 | 1,001 / 1,002 | 9 / 14 ms |

Nearby boarding cost 3.1% more traffic than the open floor on this seed. It brought 99.6%–99.9% of chasers within 300 units at every jump. On the exchange map, worldwide boarding left the first wave below the 50% arrival requirement. The 2,500-player measurements preceded a packing change that restored the player record to its original size.

The final release passed a separate five-minute stock hold at **4,000 players** on two server cores and two generator cores. It delivered 20.011 tick markers per target player per second. Tick jitter was 10 ms p95 and 21 ms p99, sampled visibility was 100.000%, and the referee recorded 0 missed ticks and 0 disconnects. Chaser arrival rates were 99.7%–99.9% across five jumps. [Stock results and seeds](cashier-results.json)

Before changing boarding, two 1,500-player trials isolated the map using a fixed reception RNG. Across the two complete hotspot periods on each seed, the venues cut the busiest one-second block of STATE rows by 41.5% and 23.4%. Mean row counts rose by 2.5% and 6.5%. At 4,000 players on a third seed, four complete periods averaged 246,536 rows per tick on the open floor and 199,292 at the venues. The busiest second fell from 623,991 to 366,746 rows per tick. Both five-minute trials had 100% sampled visibility and zero disconnects. With one CPU for each server and one for each load generator, both failed jitter. The first wave reached the open hotspot at 35% and the venue hotspot at 36%. Across subsequent samples, 98.8% to 99.9% reached the hotspot on the two maps. These instrumented trials use the original boarding policy. [Per-period arrivals and counters](cashier-results.json)

In a separate model, 256 chasers followed the referee’s flow fields between successive hotspots. The model counted nearby and far pairs once per second and weighted them 4 to 1 for the two update rates. Across 32 held-out seeds and 128 jumps, the venues reduced the total weight by 11.5% and the 95th percentile of per-jump peak weight by 20.0%. Every modeled chaser finished within 300 units by the arrival check on both maps. This model excludes wanderers, network delivery and churn. An independent run of the upstream hotspot generator made 100,000 full 3,000-unit jumps on the venue map. Seed 22771 exercises the 1,000-draw initial fallback. The live server reported (4662.5, 1662.5), the nearest eligible cell center. [Measurements](cashier-results.json)

## At 22,500 players

The production binaries ran for 2,400 warmup ticks and 6,000 measured ticks. The fixed-clock driver steered 8,976 of 22,500 players using the stock navigation field toward the seeded hotspot and then toward individual spots within 300 units. The other guests followed the fixture’s ordinary waypoints. Both builds produced all 135,000,000 player ticks without gaps, partial snapshots or protocol errors. All 8,976 chasers reached each of the five measured hotspots on both maps.

| At 22,500 players | Open floor | Cashier exchanges |
| --- | ---: | ---: |
| Mean IPv4 demand at 20 Hz | 16.732 Gbit/s | 15.766 Gbit/s |
| Peak rolling second of IPv4 demand at 20 Hz | 44.751 Gbit/s | 25.203 Gbit/s |
| Peak datagrams per second | 4,265,113 | 2,543,645 |
| Exact position records | 45,300,787,394 | 42,743,101,224 |
| Process CPU milliseconds per tick, including driver | 37.452 | 36.145 |

The peak fell 43.7% and mean demand fell 5.8%. The earlier straight-line replay put the same open release’s peak at 12.632 Gbit/s on this seed. The crowd’s route changes the number of player pairs inside each visibility radius. No fixed player count follows from the NIC rate alone.

At **28,000 players** the same exchange build generated **24.34 Gbit/s on average and 38.87 Gbit/s at peak**. It produced all 168,000,000 player ticks. 11,162 guests chased the cart, with 55,810 arrivals in 55,810 measured chaser legs. These rates are calculated from the actual encoded datagrams at 20 Hz. The in-process replay omits kernel transmission, NIC queues and referee timing. AWS rates the c6in.2xlarge at 12.5 Gbit/s baseline and up to 40 Gbit/s while burst bandwidth is available. Both player counts need burst capacity on this trace. The official five-minute score remains 20,500. [Replay counters](cashier-results.json) · [EC2 bandwidth table](https://docs.aws.amazon.com/ec2/latest/instancetypes/co.html) · [Burst bandwidth](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-network-bandwidth.html#available-instance-bandwidth) · [Official result](https://github.com/arjaythedev/mmo-server-challenge/pull/3#issuecomment-7577537204)

The release’s UDP batching stayed at 64 messages. On a fixed 22,500-player trace, doubling the batch and arena halved send calls, from 71,859 to 35,513. CPU work rose from about 144 to 145 ms per tick. A socket-wide segmentation default cut per-message control headers from 1,448,670 to 121,758 and took 144.46 ms per tick. Every trial delivered the same 12,189,687,860 UDP payload bytes to the receivers. [Kernel measurements](cashier-results.json)

## Reproduction

For the stock hold, build the game and run these commands from the submission directory in separate terminals. The open comparison used 539a830, the same seeds and CPU sets, and the referee’s default open map. The casino’s ordinary boarding and game RNG use the live clock.

```sh
# Server terminal
BIND_ADDRESS=127.0.0.1 PORT=27680 HOTSPOT_SEED=3239080409 taskset -c 0,1 ./run.sh

# Referee terminal
ulimit -Sn 65536
taskset -c 2,3 ../../target/release/tide-bot --host 127.0.0.1 --port 27680 \
  --seed 3239080409 --bot-seed 2519185555 --transport udp --mode hold \
  --terrain terrain.txt --count 2500 --threads 2 --warmup instant --secs 300 --out build/stock-hold.json
```

The optional in-process replay links the chasers to the upstream referee’s walking planner. Run it from a challenge checkout with Rust and GCC. The competition build and runtime use only files in the submission directory.

```sh
mkdir -p build/stock-nav
cp research/scaling/stock_nav.rs ../../crates/bot/src/nav.rs build/stock-nav/
cargo build --manifest-path ../../Cargo.toml --target-dir build/referee --release --locked -p tide -p tide-bot
rustc --edition=2021 --crate-name scorepath --crate-type=cdylib -C opt-level=3 -C lto=thin \
  -L dependency=build/referee/release/deps --extern tide=build/referee/release/libtide.rlib \
  build/stock-nav/stock_nav.rs -o build/stock-nav/libscorepath.so
cc -std=gnu11 -O3 -ffp-contract=off -Wall -Wextra -Werror -shared -fPIC -DCROWD_STOCK_NAV \
  research/scaling/replay.c -Lbuild/stock-nav -Wl,-rpath,'$ORIGIN' -lscorepath -ldl -lm -o build/stock-nav/replay.so
taskset -c 0-3 env PORT=27616 BIND_ADDRESS=127.0.0.1 HOTSPOT_SEED=594494449 REPLAY_CLOCK=1 \
  CROWD=22500 CHASE_PERCENT=40 WARM_TICKS=2400 SAMPLE_TICKS=6000 \
  CASINO_REFERENCE_MAP="$PWD/terrain.txt" LD_PRELOAD="$PWD/build/stock-nav/replay.so" ./build/hellcasino
```

Set CROWD=28000 to reproduce the larger exchange run. To compare an open release, run the same replay library and environment against that executable with CASINO_REFERENCE_MAP unset. The stock bridge also exposes a two-passenger check for the shared floor, platform edge and layer changes. [Cashier check](../../checks/cashiers.mjs)
