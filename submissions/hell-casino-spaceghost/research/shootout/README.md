# Four-way MMO shootout

One official UDP referee drives four complete game servers. The frozen v1 contract, 20 Hz world, sixteen ports and 1,400-byte datagram limit apply to all of them. Meteor Relay's architecture can change independently of its theme and browser.

## Local referee results

These are the fixed participant builds measured before the casino rules and boarding salons were added. All runs below held the target for 300 seconds. The second round retained the three servers that passed 1,000. The native two-worker prototype is an additional architecture comparison.

| Implementation | 1,000 players, verdict / p99 | 1,500 players, verdict / p99 |
| --- | --- | --- |
| Upstream Nelua, single thread | Pass / 11 ms | Pass / 38 ms |
| Nelua + Bend, single game thread | Pass / 17 ms | Pass / 16 ms |
| Native Bend, Signal Drift initial snapshot | Fail / 2,001 ms | Eliminated |
| Upstream Rust, Tidepool | Pass / 32 ms | Pass / 43 ms |
| Nelua, two port workers | — | Pass / 26 ms |

The fixed pairing kernels tie. Plain Nelua and the hybrid exchanged the lead in the live holds. The hybrid remains a comparison tool. The normal casino build has no Bend dependency. The initial Bend game missed 63.37% of ticks at 1,000. Retain its packing experiments and Tidepool’s socket design as independent references.

## Entrants

| Entrant | Code under test |
| --- | --- |
| Nelua | Meteor Relay built with upstream edubart/nelua-lang at `a58450563e2d2ec49bff499865c8b5cfdf6ff81a`. One thread advances the world, caches each exact f32 STATE row and builds the outgoing snapshots in the first round. |
| Nelua + Bend | The same game and socket shim. A native Bend 2.0.40 function classifies the exact 50/150/155-unit radii. It runs in-process, with link-time optimization across the generated C. Each call takes two f32s and returns one band. |
| Bend | Signal Drift, a separate real game built with upstream Bend's native backend. This tests the complete session, simulation, replication and UDP implementation. |
| Upstream fishing game | The release build of the original Rust Tidepool, with its own gameplay extensions, layers, spawn policy and terrain file on both server and referee. |

The official compiler, original fishing game and CPU benchmark settings are included in the provenance. [Upstream Nelua](https://nelua.io/) · [Bend 2.0.40](https://github.com/bendlang/bend/tree/v2.0.40) · [Pinned challenge](https://github.com/arjaythedev/mmo-server-challenge/tree/39fd6b042a6052dd4273ca612b23392121e29270)

## Method

The local host ran Fedora Linux 7.1.10 on an i7-9700K. Four physical cores were available to the batch. Servers got CPUs 0 and 1, and the two referee threads got CPUs 2 and 3. One hold ran at a time with a fresh process, hotspot seed 42 and bot seed 718. The referee used the normal join ramp, then judged 300 s at the target count. The v1 seeds control hotspot and bot behavior. The games choose their own spawns and gameplay RNG, and scheduling affects movement. Tidepool and Signal Drift do different game work. The Nelua/hybrid pair controls those implementation differences more closely.

Read `valid`, `void`, the whole-run odds result and the judged step verdict together. A failed step can have a zero referee process exit code. Rank by highest passing hold, then held tick-jitter p99, then the referee's traffic tie-break. The table uses **judged window** bytes/player/s for comparing workload. The stored report includes the whole-run traffic value as well. For a failing server that misses ticks, low traffic does not constitute bandwidth savings. CPU cores are process CPU seconds divided by wall seconds including warmup. RSS is the server's peak resident KiB. This shared loopback profile does not establish an AWS score. Upstream reports a 13,000-player confirmation on its earlier pre-terrain build. [Scoring method and historical reference](https://github.com/arjaythedev/mmo-server-challenge/blob/39fd6b042a6052dd4273ca612b23392121e29270/README.md#tidepool-the-reference-entry)

## Matched visibility kernel

All three language variants process the same 4,194,304 generated f32 displacement pairs per sample. Each computes the inclusive squared-distance bands and folds every output into the same ordered hash. Generation and hashing are timed alongside classification. Two runs use reversed implementation order, three warmups and 20 measured samples each, all pinned to one CPU. All 23 checksums match across both runs and all three implementations. The millisecond clock limits the resolving power of this measurement.

| Implementation | Median | p95 | Median ns/pair including input and hash |
| --- | ---: | ---: | ---: |
| Nelua | 11 ms | 12 ms | 2.62 |
| Nelua + Bend | 11 ms | 12 ms | 2.62 |
| Bend | 11 ms | 13 ms | 2.62 |

The native predicate earns Bend a place for further batch experiments. It buys no measurable advantage at this per-pair boundary. The host shim calls an internal generated numeric routine with a live Bend runtime environment. Its ABI is pinned to 2.0.40. The shipping Nelua server needs neither that ABI nor the runtime. [Nelua kernel](aoi.nelua) · [Bend kernel](aoi.bend) · [Hybrid host](hybrid/host.c)

## Reproduction

Use the full checkout of the pinned challenge above and upstream Nelua and Bend. The sample paths below run from the Meteor Relay submission directory. The fair pair build emits both variants through the same Clang front end with `-O3 -flto -ffp-contract=off`. The independent shipping build uses `./install.sh` and `./build.sh` on stock Ubuntu 24.04. Run each hold against an unused range of sixteen UDP ports. Adjust the CPU masks if the host's allowed CPUs differ.

```sh
CC=clang NELUA=/path/to/upstream/nelua BEND=/path/to/bend ./research/shootout/build.sh
python3 research/shootout/kernels.py --cpu 0 --output /tmp/meteor-kernels
challenge=/path/to/pinned/challenge
(cd "$challenge" && cargo build --release --locked -p tide-server -p tide-bot)
referee="$challenge/target/release/tide-bot"
python3 research/shootout/run.py nelua --server build/shootout/nelua --bot "$referee" --output /tmp/meteor-hold-nelua
python3 research/shootout/run.py hybrid --server build/shootout/hybrid --bot "$referee" --output /tmp/meteor-hold-hybrid
python3 research/shootout/run.py bend --server /path/to/signal-drift/build/server --bot "$referee" --output /tmp/meteor-hold-bend
python3 research/shootout/run.py tidepool --server "$challenge/target/release/tide-server" --bot "$referee" --upstream-root "$challenge" --output /tmp/meteor-hold-tidepool
```

Each output directory is new and contains both logs, the referee report, the executable hashes and host CPU/RSS counters. Pass `--count 1500 --seconds 300` for a second load. The optional compact codec exercises a different production rendering format; its CPU and GPU measurements are described separately. [Compression and scale study](../fanout/README.md)

Tidepool contributes a concrete next networking comparison. Its Linux transport pools per-client buffers, groups equal-sized segments for one destination with UDP_SEGMENT, then uses sendmmsg to submit batches of clients. Measure the fraction of multi-segment ticks, padding bytes and kernel send time before adopting that path. [Tidepool UDP implementation](https://github.com/arjaythedev/mmo-server-challenge/blob/39fd6b042a6052dd4273ca612b23392121e29270/crates/server/src/udp.rs#L356)
