# The lower quays

The [seeded cart](../../server.nelua) moves between thirteen exchanges. A diagram of the public paths is available in the **Passage register** aboard the ship. Each S below marks a raised cashier platform. Five paths curve between every pair of diagonally adjacent platforms.

```text
S       S       S
  \   /   \   /
    S       S
  /   \   /   \
S       S       S
  \   /   \   /
    S       S
  /   \   /   \
S       S       S
```

[Subota](https://github.com/arjaythedev/mmo-server-challenge/pull/18) showed how the spacing of exchanges affects crowd movement. [Ventborn](https://github.com/arjaythedev/mmo-server-challenge/pull/30) showed how curved roads can spread arrivals out in time. Our [generator](quays.py) samples cubic curves, rotates one section for each diagonal and offsets the openings of the three middle paths. The bends give groups approaching from different parts of the old exchange different distances to walk. A crossing can still be busy.

## One shared floor

The [map](../../terrain.txt) has 400 × 400 cells. The header permits layers 0 and 1 immediately and places the hotspot on cells with bit 1 set. Layer 2 requires a gallery pass.

| Cell | Walk on the quays (0) | Stand on a platform (1) | Walk in the gallery (2) |
| --- | --- | --- | --- |
| 4 | No | No | Yes |
| 5 | Yes | No | Yes |
| 7 | Yes | Yes | Yes |

There are 288 platform cells and 14,032 railing cells. The exchange centres follow a 2,125-unit checkerboard starting at (750, 750). Each of the five inner platforms covers cells whose centres lie within 75 units of the exchange. The eight outer platforms are 100-unit squares. This keeps every stop within one salon, with space for both feet of the cart. The [carrier](../../web/lantern/carrier.js) checks the same cell centres and uses the native deck's floor heights, ceilings and lines of sight to place the illuminated chip cart. At the very edge a wall can hide the entire raised platform. In that case the sign and lamps stand in the adjoining visible aisle in the same salon. The cart's protocol position and the platform cells stay fixed. A table pavilion uses its own local coordinates.

Parties of up to twelve board at salon centres between 1,500 and 4,800 units from the cart. The [server](../../terrain.h) runs a breadth-first search once per stop. Each legal desk must have all four cells under its 24 × 24 spawn square within 202 steps of the cashier on public ground. No corner can be on a railing. Each eligible desk gets one party before another round starts.

Any client can redeem a gallery pass by sending opcode `0xB2` with one byte `02`. A successful first redemption returns opcode `0xB3` and the same byte. The ordinary LAYER request still checks the cell first (reason 16), then ownership (reason 17). A fresh connection starts on layer 0 with no pass. The visibility, movement speed, USE and tick rules are identical on all three layers. The [challenge rules](../../../../docs/CORE.md#terrain) apply to every guest.

The [guide](../../web/boardwalk.js) reads a compressed copy of the exact same map. It works back from the cart to build a direction field, then combines straight sections with clearance for rounding. A guest standing over a rail walks to a safe landing upstairs first. The browser uses ordinary MOVE and LAYER requests and waits for the server to confirm each turn. Near a platform edge, one final stride keeps the landing inside the cart's cell.

## Verify the map

Run these checks in the submission directory. Use `--write` on the generator to regenerate both files. Without that switch it compares them in memory.

```sh
python3 -B research/scaling/quays.py
mkdir -p build
gcc -std=c11 -O2 -ffp-contract=off checks/terrain.c -lm -o build/check-terrain
./build/check-terrain
node checks/boardwalk.mjs
node checks/glass.mjs
```

With a fresh server and the stock bridge, run the two live checks from the same directory. The browser test needs Chromium and Playwright. It boards, consults the chart, interrupts a walk, resumes and follows the current cart.

```sh
node checks/cashiers.mjs http://127.0.0.1:8090/
node checks/boardwalk.mjs http://127.0.0.1:8090/
```

The [earlier floor](cashiers.md) remains available for reproducing the sixteen-stop measurements.

## Replay the walk

From the submission directory on Linux, build the server and the [navigation fixtures](build_nav.py). The replay uses the referee’s own `nav.rs`, an independent deterministic stream per guest and, on arrival, up to eight attempts to pick a personal seat with a clear path. The checks compare one worker against four, exercise port boundaries and check arrivals over 32 jumps.

```sh
./build.sh
python3 -B research/scaling/build_nav.py
python3 -B checks/replay.py
```

The following run grows by groups of 1,000, varies names and measures the last 6,000 ticks with all 30,000 guests present. It uses a simulated clock and in-memory datagrams. The resulting bandwidth estimates assume 20 Hz. It cannot measure network jitter or establish an official player count.

```sh
HOTSPOT_SEED=718494030 PORT=29667 BIND_ADDRESS=127.0.0.1 \
FANOUT_WORKERS=4 FANOUT_SENDERS=0 FANOUT_RECEIVERS=0 FANOUT_ADVANCE_US=0 \
FANOUT_GATHER=1 FANOUT_TX_QUEUES=0 TICK_END_SKIP=0 REPLAY_CLOCK=1 \
CROWD_NAMES=1 SAMPLE_TICKS=6000 CROWD=30000 CASINO_REFERENCE_MAP="$PWD/terrain.txt" \
CROWD_TICK_TRACE="$PWD/build/quays.csv" LD_PRELOAD="$PWD/build/stock-nav/quays.so" \
  ./build/hellcasino > build/quays.json 2> build/quays.log
```

To reconstruct the pilot with round platforms at all thirteen stops, run `python3 -B research/scaling/quays.py --pilot build/pilot.txt`. For comparisons, give each run its own directory with that map named `terrain.txt`. Set `CASINO_REFERENCE_MAP` to the same file and use absolute paths to the server and replay library.
