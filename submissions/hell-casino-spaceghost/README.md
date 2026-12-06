# Hell Casino

Hell Casino is an endless Mississippi steamboat with a seat for every new passenger. Board with 100 play chips, spot the other guests on the promenade, and walk to a table. Clicking a table sets your walking direction. WASD, arrow keys and the on-screen controls also work.

**Hold’em Keep** deals two private cards and a five-card board. Your 25-chip buy-in becomes your fortress. Each street telegraphs a raid on one of three gates. Guard, buy a permanent sentry, or put two chips into the pot. A raise gives the other player a call-or-fold choice. The best five-card hand takes the pot at showdown. Chips spent on defense are also chips removed from the fortress.

**Five-Card Front** deals one private card and one exposed card initially, then three more exposed cards. Port, center and starboard have independent towers. Guard a lane, spend chips on a push, or raise. Minions hitting an open lane damage the opposing stack. A showdown win also pushes the chosen lane.

Between hands, take four chips, reinforce a lane or train your guards/minions. Upgrades last for the run. A stack of one chip or less, or the end of the fifth hand, settles the run. A house comp credits the session rack once per second at the frozen core odds. All wagers, hands and prizes use play chips.

## Seats and tournaments

- Play the house for a solo run against an NPC. Find a rival for a two-player duel. A completed solo run or duel returns the remaining stack to each human player.
- Enter a four-passenger tournament at either table. When all seats fill, each entrant pays 25 chips. Two semifinals run independently and the winners meet in a final with fresh stacks. The champion receives the 100-chip purse. A tied tournament run is broken by a house draw.
- During a hand the server accepts only the current seat, revision and legal action. A 30-second turn deadline advances an idle seat. Leaving a live run forfeits it. Leaving a waiting queue releases the reservation. Unrevealed cards stay on the server.

## Challenge build

The scoring process is a native Linux UDP server compiled with [upstream Nelua](https://nelua.io/) at `a58450563e2d2ec49bff499865c8b5cfdf6ff81a`. From the submission directory on Ubuntu 24.04, run `./install.sh` once as root, then build and run as a normal user.

```sh
./build.sh
PORT=7100 HOTSPOT_SEED=42 ./run.sh
```

The game binds sixteen consecutive UDP ports. For a loopback-only host add `BIND_ADDRESS=127.0.0.1`. The official bridge serves the static browser client and proxies its binary WebSocket. From the challenge root:

```sh
cargo build --release --locked -p tide-bridge -p tide-bot
TIDE_SERVER=127.0.0.1:7100 ./target/release/tide-bridge \
  --listen 127.0.0.1:8090 --web submissions/hell-casino-spaceghost/web
./target/release/tide-bot --port 7100 --seed 42 --transport udp --mode check
```

Open `http://127.0.0.1:8090`. The committed browser configuration uses v1 MOVE, INFO, STATE, LEAVE and TICK_END. Batches of twelve boarding passengers arrive in the same salon on one continuous 10,000-unit map. Reception desks repeat every 400 units. Two nearby guests share visibility across port and salon boundaries. The moving chip cart follows the seeded hotspot. All humans and bots use the same build, rules, extensions and UDP transport. [Frozen challenge rules](https://github.com/arjaythedev/mmo-server-challenge/blob/39fd6b042a6052dd4273ca612b23392121e29270/docs/CORE.md)

## Game and network architecture

The 20 Hz simulation writes one immutable f32 position/grid view for the tick and encodes each subject’s exact 13-byte STATE row once. Workers claim whole port groups one port at a time. Each port has a single writer for its connections and batched UDP queue. Per-worker scratch stores the 50/150/155-unit classification and snapshot segments. A barrier completes before the next tick mutates the world. Small populations take the direct path. `FANOUT_WORKERS` selects 1–16 workers and defaults to 2. Linux recvmmsg/sendmmsg amortize syscalls and the authoritative server owns no HTTP or asset listener. Session capacity is 16,384.

Poker settlement runs on the simulation thread once per table decision. Occupied tables receive a one-second deadline check. A command has an 11-byte application payload and changed tables send a private 56-byte state payload per seat. The two table games share the rules engine with the same v1 transport. The WebRTC gateway has no wallet, cards or route to that engine. [Poker evaluation](poker.nelua) · [Table rules](tables.nelua) · [Room and transport implementation](server.nelua)

## Independent WebRTC deployment

For a non-challenge deployment, run the same game and bridge plus the standalone location gateway. Build the gateway with Go and the pinned Pion modules. Point `-ice` at an IPv4 address reachable by your browsers. Keep the signaling HTTP listener behind a same-tailnet HTTPS proxy.

```sh
(cd presence && go build -mod=readonly -trimpath -o ../build/lobby-gateway .)
./build/lobby-gateway -listen 127.0.0.1:8098 -ice 100.64.0.42:19097 \
  -origin https://casino.example:8097
```

In the **deployed copy** of `web/deployment.json`, set `{"location":"webrtc","gateways":["https://casino.example:8098/"]}`. Use the actual tailnet DNS name and address. Comma-separate allowed browser origins when exposing more than one port. The browser signals via HTTPS, then sends four-byte direction updates on an unordered WebRTC data channel with zero retransmissions. The gateway simulates movement at 10 Hz, expires stale directions after 350 ms, and builds a 5 + 8N byte absolute snapshot once per occupied room. Each room fits 32 passengers. New arrivals fill another room when one is full. Each gateway has a configurable peer limit. Identical room names choose the same gateway from a consistently ordered endpoint list. Snapshots reach clients directly over DTLS/SCTP/UDP. The game socket stays connected through a location outage.

The hosted floor uses its own position authority. Moving there never sends MOVE or coordinates to the table server. A tournament can seat passengers from different rooms or gateways. All location traffic in the challenge stays in the official v1 path. [Gateway implementation](presence/main.go)

## Reproducing checks

```sh
nelua --release checks/rules.nelua
node checks/tournament.mjs http://127.0.0.1:8090/
```

The first check enumerates all 2,598,960 five-card hands and plays 128 complete runs. The second uses four real WebSocket/UDP sessions at each table, plays a hand, applies simultaneous upgrades and settles a tournament after a disconnect. For performance, the official referee judges five-minute holds. The accompanying shootout records the earlier server implementations and the separately tested production rendering codec. [Server shootout](research/shootout/README.md) · [Fanout measurements and capacity model](research/fanout/README.md)
