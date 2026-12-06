# The Velvet Racket

This branch preserves an MMO casino experiment. In Hold’em Fortress the player’s chip stack pays for defenses and absorbs damage between poker streets. Five-card stud uses the same deck and hand evaluator for a lane duel.

![Hold’em Fortress design mockup showing a chip castle, three community cards and wind-up dice approaching the player](art/holdem-fortress.png)

## Pieces to reuse

| Piece | What it contains | Commit |
| --- | --- | --- |
| [Hold’em Fortress artwork](art/holdem-fortress.png) | The exact PNG shown in the tailnet preview. This commit can be cherry-picked on its own. | `73abb38` |
| [Bend shaders](src/felt.bend) and [Imba WebGL adapter](src/display.imba) | Shader generation, casino floor rendering, and dealer effects. The build script in the prototype commit generates the shader module for Imba. | `48539f6` |
| [Poker evaluator](src/poker.bend) and [table rules](src/house.bend) | Dealing, hand rankings, PvE combat, PvP pairing, and the challenge server’s UDP transport. | `6343886` |
| [Standalone gateways](standalone) | Game WebSocket and WebRTC location transport for a separate deployment. | `114a6da` |

The artwork shows the intended poker screen. The browser page in this snapshot still has the earlier casino controls. Poker play in the browser, end-to-end PvP, and the 10,000–200,000 player target remain unverified.

<details>
<summary>Earlier Signal Drift prototype notes</summary>

# Signal Drift

Pilot a salvage skiff through a shared starfield. Each pulse recovers one of six artifacts for your personal salvage balance. Inside the amber beacon, a pulse also contributes 1–6 charge to the crew, according to the artifact’s rarity. Every 24 charge restores a relay. The beacon jumps every minute and the crew starts a new relay field. Your salvage stays with your ship for the session.

## Play

Use WASD or the arrow keys to fly. On a touch screen, hold on the chart in the direction you want to go and release to stop. Follow the bearing arrow until you enter the beacon. Press Space or **Send pulse** to scan once per second. Nearby skiffs appear on the chart and everyone shares the same relay counter.

## Build and run

On the challenge’s Ubuntu 24.04 x86-64 machine, run these from this directory. The installer places checksum-pinned Bend 2.0.40 and Node 22.23.5 under `/opt/signal-drift`. The build uses the npm lockfile for Imba, esbuild and the Linux Bun runtime.

```sh
sudo ./install.sh
./build.sh
PORT=7000 HOTSPOT_SEED=42 ./run.sh
```

The default native server binds sixteen consecutive UDP ports and uses CPU workers. Set `THREADS` to choose the worker count. `BACKEND=js ./run.sh` runs the same Bend server compiled to minified JavaScript using Bun. Set `BUN` to use a different Bun executable.

For server GPU execution, build with clang 19+ and a CUDA 12 toolkit on Linux, or Apple clang 17+ and Metal on macOS. Point `CUDA_HOME` at a nonstandard toolkit before building. Bend emits a companion `build/server.gpu`. `BACKEND=gpu GPU_HEAP=1GB ./run.sh` runs the movement kernel on the device. The CPU build requires only clang 14+ and is the scoring default.

From the challenge repository root, start its bridge and open the local address it prints.

```sh
cargo build --release -p tide-bridge -p tide-bot
TIDE_SERVER=127.0.0.1:7000 ./target/release/tide-bridge \
  --listen 127.0.0.1:8090 --web submissions/signal-drift-Spaceghost/web
```

With the server using the seed above, run the official conformance check.

```sh
./target/release/tide-bot --port 7000 --seed 42 --transport udp --mode check
```

## Implementation

- Bend owns the UDP handshake, keyed address cookies, reliable sequence window, retransmission, packet assembly, movement, loot rolls, visibility, and cooperative scoring. The shared world uses the challenge’s open terrain and 20 Hz clock.
- Every tick, all ports finish reading before a balanced Bend tree advances their ships. A sparse 160-unit grid limits each observer to nine candidate cells. Observers in the same cell reuse the sorted candidates. The server sends near records every tick, staggers far records over four ticks, and compares visible IDs to send INFO and LEAVE.
- Reliable frames are grouped into messages of at most 1,300 bytes. Snapshots end with TICK_END and stay within the 1,400-byte datagram limit. The server prepares snapshots on independent port branches. Bend handles the socket sends.
- Bend implements splitmix64, 64-bit balances, and cookie hashing with pairs of 32-bit limbs. The hotspot trajectory uses a small C or JavaScript effect because its published formula requires binary64 coordinates and trigonometry. All other server application code is Bend.
- The browser runs Bend-compiled JavaScript for the frame stream, contacts, controls sent to the server, and mission state. Bend builds the GLSL for the starfield, beacon, scan waves and ship sprites. WebGL2 draws the field and the batched ships on the browser GPU. The Imba adapter connects WebSocket, input, DOM, and graphics APIs. A Canvas 2D display keeps steering and scanning available when WebGL is unavailable or its context is lost.
- The build evaluates the shader generator once and embeds its output. Imba compiles to JavaScript and esbuild bundles and minifies the client. The page loads its assets from the challenge bridge.

</details>
