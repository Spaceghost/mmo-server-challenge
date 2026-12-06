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

## Changing the game

The spawn policy and the server-decided salvage table live in `game.nelua`. The server calls them on join or an accepted action. The protocol owns the published cooldown, ledger, movement and rewards. A new theme, collectible or one-shot interaction can update the browser or action handler without running game logic once for every observing player. Keep new per-player state changes at input or simulation time and encode each subject's public state once after movement.

The replication pass reads the post-movement grid. It classifies each candidate with the inclusive f32 thresholds in `visibility.nelua`, retains near/far information for that viewer, and copies each subject's pre-encoded record into eligible recipients' snapshots. All players traverse the same path. The normal build uses the upstream Nelua compiler and Linux sockets.

For a private bridge on the same machine, set `BIND_ADDRESS=127.0.0.1` on the game process. The default bind address for the challenge is all IPv4 interfaces.

## Verification

Run the official conformance check against the server configured with the same seed.

```sh
./target/release/tide-bot --port 7100 --seed 42 --transport udp --mode check
```

For capacity, run the official ramp with the load generator on a separate machine, then run a 300-second hold at the candidate player count. The pass criteria and score come from the [frozen core contract](https://github.com/arjaythedev/mmo-server-challenge/blob/main/docs/CORE.md).
