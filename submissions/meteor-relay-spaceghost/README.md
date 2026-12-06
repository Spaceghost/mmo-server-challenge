# Meteor Relay

Meteor Relay is a small shared-world salvage MMO. Follow the moving impact marker, meet nearby players, and scan for six fragment types. WASD and the arrow keys move. Space scans once, with a one-second cooldown. The open map leaves movement and visibility entirely to the challenge's v1 core. Everyone plays the same game path.

## Build and play

On Ubuntu 24.04, run `./install.sh` as root once. Then run `./build.sh` as a normal user. The compiler comes from the [official Nelua project](https://nelua.io/) and is pinned to upstream commit `a58450563e2d2ec49bff499865c8b5cfdf6ff81a`. A local build can also use a pinned compiler supplied through `NELUA=/path/to/nelua`.

```sh
PORT=7100 HOTSPOT_SEED=42 ./run.sh
```

The game process binds only UDP ports 7100–7115 in this example. It owns simulation, sessions, reliability, and replication. The challenge's separate bridge serves `web/` and proxies the browser's binary WebSocket connection. From the challenge root, with the entry under `submissions/meteor-relay-spaceghost/`, run the following in another terminal.

```sh
cargo build --release -p tide-bridge -p tide-bot
TIDE_SERVER=127.0.0.1:7100 ./target/release/tide-bridge \
  --listen 127.0.0.1:8090 --web submissions/meteor-relay-spaceghost/web
```

Open `http://127.0.0.1:8090`. The browser bundle contains just HTML and JavaScript, so the bridge can serve it directly. The game server has neither an HTTP listener nor an asset pipeline.

## Server design

- One authoritative tick at 20 Hz, scheduled against an absolute monotonic deadline. Apply received inputs, move everyone in f32, rebuild the spatial grid, and emit snapshots from the post-movement positions. Each port observes the same world and tick.
- A flat grid of 155-unit cells bounds spatial searches. Each viewer retains a list for the 150/155 hysteresis rule. Exact squared distances determine eligibility. Near players update every tick and far refreshes are spread over four tick phases by viewer ID. Entering players receive reliable INFO before their first position in the snapshot.
- The Linux shim batches UDP across the sixteen ordinary sockets with `recvmmsg` and `sendmmsg`. Nelua handles packet framing and state. The server uses a stateless keyed cookie for the handshake, ordered reliable messages with cumulative ACKs and retransmission, and segmented unreliable snapshots. Packets stay at or below 1,400 bytes. Under send queue pressure, reliable frames remain queued for retry and the next snapshot replaces unreliable data.
- This baseline is single-threaded and caps concurrent sessions at 16,384. It intentionally exposes the costs of discovering neighbors, writing records, and sending packets.

## Scaling the tick

1. Profile an actual hotspot hold on the scoring machine. Record receive, simulation, visibility, serialization, and send time separately, plus near/far records, bytes and datagrams per player, and send queue pressure. Use the referee's p99 jitter alongside server phase timing.
2. Parallelize by recipient. Have the simulation publish an immutable position/grid view for each tick. Give workers exclusive ownership of connection state, visibility history, and send queues by port group. Each reads the entire published world, so affinity to a port or worker has no effect on which other players are visible. Start with one simulation core, six visibility/network workers, and capacity for kernel networking on the remaining vCPU, then measure other layouts.
3. Pre-encode each player's 13-byte STATE record once per tick. Benchmark exact filtering with contiguous position arrays and tighter tiles at the hotspot. Fully included cells can share contiguous record spans. Candidate cells that cross a distance boundary still need exact filtering. This reduces work per recipient while preserving individual datagrams and their required frame order.
4. Compare `sendmmsg` against `sendmmsg` with UDP GSO and against `io_uring` multishot `recvmsg` with provided buffers. GSO fits multiple same-destination, equal-size datagrams into one send and needs a legal final on-wire segment size. Include padding in byte counts. Compare on the stock host as the normal scoring user and retain the baseline if the ring or offload path does not improve held capacity. The challenge permits these kernel socket APIs and forbids AF_XDP.

The hotspot makes delivery scale with visible pairs. In a tight crowd of 1,000 players all within 50 units, each client needs about 260 kB/s of STATE record payload alone, before framing and headers. I/O batching reduces syscall cost, but that payload still matters. Treat dense crowd visibility, bandwidth, and tick jitter as separate limits.

## Verification

Run the official conformance check against the server configured with the same seed.

```sh
./target/release/tide-bot --port 7100 --seed 42 --transport udp --mode check
```

For capacity, run the official ramp with the load generator on a separate machine, then run a 300-second hold at the candidate player count. The pass criteria and score come from the [frozen core contract](https://github.com/arjaythedev/mmo-server-challenge/blob/main/docs/CORE.md).
