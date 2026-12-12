# Hell Casino in Doom

The gangway opens on a gilded passenger cabin lit by seven chandeliers. The original MAP01 contains 583 sectors and 980 BSP subsectors, two matching stairwells, stained-glass galleries, covered and moonlit promenades, recesses for a grand piano and an unlisted bridal cabin. The nave, walnut, gilding and stained glass draw on the lower Mississippi packet *J. M. White* (1878). The floor plan and the house’s invitation are original. [Howard Steamboat Museum collection](https://digital.library.louisville.edu/concern/images/ulpa_1986_090_jmwhite?locale=en) · [Download the PWAD](../web/maps/hellcasino.wad) · [Map source](palace.py) · [Indexed artwork](furnishings.py)

## Walking between II and III

| The Doom menu | The promenade overlooking the river |
| --- | --- |
| ![The skull cursor on New Game over the moving grand saloon](proof/boarding.jpg) | ![The moonlit Mississippi beyond the rail on the earlier deck](proof/moonlight-promenade.jpg) |

The navigation grid covers 29,276,160 square Doom units of walkable deck. The original compact casino had 1,844,088, excluding its raised tables. The same brass numbers frame both ends of the walk. Stock Doom joins its two stairwells with repeatable tagged line teleports. The hosted gateway preserves the passenger’s direction and position across the matching thresholds and tracks which crossing they took. Friends who take the same stairs see each other. The shared URL includes their landing. In scored mode the staircases meet at the boundaries of adjacent salons in the official finite world.

The four invitations on the purser’s card open a separate exploration run. Six hosts offer distinct bargains. Three seals get a passenger through Cabin Zero’s trunk. A favor applies once to the next house game. The server validates every choice and revision, keeps the lamp and seals, and redeems the favor separately from duels and tournaments. [Passage rules](../voyage.nelua) · [Walk and redeem check](../checks/passage.mjs) · [Two-passenger staircase check](../checks/staircase.mjs)

## The Lantern Glass

The brief for the two landings was a gaslit Mississippi packet in 1878. At eleven, a passenger looks through a stained-glass arch and sees the boat that should have sunk. Walk under the clock and the red damask gives way to a jade runner, an iron veranda and the Belle on the river. Turn back and the lit gallery is still there.

| The Gilt Stair, WebGL2 | The Moon Deck, WebGPU |
| --- | --- |
| ![Looking through the clock arch into the next salon](proof/lantern-glass.jpg) | ![The Belle beyond the iron rail after crossing](proof/lantern-moon-deck.jpg) |

Choose **Passage register → Walk to the Lantern Glass** in New Game. Walk forward through the arch and backward to return. The register picks a stair with an adjacent salon at the edges of the scored world. The two ends of MAP01 are 7,488 Doom units apart. One camera places their splat models together at the threshold, including the 40-unit difference in landing height. The competition server supplies the passenger’s position on both sides through the same bridge connection.

The carver builds 36,850 Gaussians for the Gilt Stair and 167,185 for the Moon Deck. It shapes the original pilot-glass triptych into a fanlight, lays out the floor runners and railings, and wraps an original painted riverbank around the far deck. Both SPZ files together are 785,783 bytes. The browser loads the bundled renderer and models on approach or when the route is selected. It tries WebGPU and WebGL2 and checks for a painted frame before displaying the layer. A dedicated worker handles rendering on browsers with transferable canvases. Doom supplies the people, coins and hand, and draws the stair when graphics acceleration is unavailable. [Scene source](lantern/carve.py) · [River artwork](lantern/river.webp) · [Gaussian Splat Lite 1.11.1](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/tree/v1.11.1) · [Portal demonstration](https://x.com/oliviscusAI/status/2130869655363538947)

Rebuild the shipped assets with `doom/lantern/build.sh` using Node.js, Python 3 and ImageMagick 7. The browser check boards through the stock bridge, samples pixels on each side, opens the automap and walks back to the original salon. It accepts `webgpu`, `webgl2` and `classic` as its second argument. [Browser check](../checks/lantern.mjs) · [Renderer notices](../web/lantern/splat-NOTICE.txt)

## The table worlds

Three brass arches open off the gaming rotunda. Through the first is Crown Keep, with an emerald Hold’em felt between crenellated towers. The Signal Yard flies nine pennants above the stud table. Magnolia branches and frosted glass surround Celeste’s blackjack table in the Winter Garden.

| A hand at Crown Keep | The Signal Yard's return portal | Celeste’s Winter Garden |
| --- | --- | --- |
| ![A seated passenger playing Hold’em in the keep](proof/tables-keep.jpg) | ![Looking back over the stud table toward the promenade arch](proof/tables-portal.jpg) | ![The blackjack table between flowering magnolias](proof/tables-garden.jpg) |

Walk through an arch or use **Passage register → Walk to** your table. **WASD** and the touch arrows work inside. Walk around the felt yourself or select **Opposite chair** to take the aisle. **E** beside either chair seats you facing the dealer or the return door. Stand up after a hand and walk back through the arch, or choose **Return through portal** for a guided walk.

Each model occupies its table’s actual floor coordinates. The opening frames a live view of the other side. The browser loads one table model on approach (190–206 kB compressed). The game server deals the hand and settles the play chips through the existing connection. Classic Doom serves the same walk, chairs and game on browsers without accelerated splats. [Model source](lantern/tables.py) · [Browser round-trip check](../checks/table-worlds.mjs)

## The browser engine

DoomGeneric runs the original Doom 1.9 BSP, wall, plane, clipping, sprite and automap code in WebAssembly. The simulation advances at 35 Hz. Each visible browser frame samples the player camera and draws directly into a reusable 640 × 400 RGBA buffer. The masked sprite pass runs when compositing the path tracer. Visplane spans use sixteen-bit screen coordinates. On WebGPU devices, James Randall’s WAD converter, BVH, path tracer, temporal filter and denoiser draw the same architecture. The chandeliers and deck lamps emit light. WAD sector lighting fills the covered saloons. Modern adapters can render up to 1440 × 900. Older NVIDIA adapters use a 640 × 400 budget and copy the finished GPU frame to the canvas. Automatic mode uses classic Doom on software adapters and switches back to it if a hardware tracer repeatedly misses 42 ms. Add `?renderer=classic` to select Doom or `?renderer=webgpu` to explicitly request the tracer, including its 384 × 240 software budget. Doom draws the masked passengers, hands, coins and sky. Lightweight dealt cards and lane miniatures present the live poker state. Boarding loads a 7.5 KiB register with the exact HCPLACES, HCSTAFF and HCNAV lumps. The full level, WASM engine and Freedoom resources load when the passenger chooses New Game. [DoomGeneric source](https://github.com/ozkl/doomgeneric/tree/e257a09527062bfb986b6e5e0780839b6cbd5b71) · [Doom platform](engine/) · [Pinned path tracer](https://github.com/JamesRandall/webgpu-doom-pathtracer/tree/85afcdccfcb2779433e12df4b807d776fd7a4eb0) · [Renderer integration](pathtracer/)

To compare automatic selection across builds, run the same scripted forward walk and poker seat in a 1000 × 625 Chromium viewport. The check counts actual canvas presentations and measures the 95th percentile of nontrivial JavaScript frame callbacks during the walk and one settling interval. The WebRTC gateway covers 400 Doom units per second on a straight, unobstructed course. [Frame sampling script](../checks/frame-pacing.mjs)

## The Doom menu and demo loop

The skull cursor, red lettering and switch sounds come from Freedoom Phase 2 v0.13.0. The brass Hell Casino wordmark also replaces the native M_DOOM patch. The browser film was recorded with two real clients on the WebRTC deployment. It follows a passenger tipping Baptiste, meeting another guest, visiting the moonlight promenade and playing stud. The static bridge serves the film. Choosing **New Game** opens the multiplayer connection. **Watch Demo** and twenty seconds of inactivity reveal the full view. Any key or a tap brings the menu back. Options can pause the background demo or mute sound effects. Reduced-motion and data-saving preferences start with a still frame. [Watch the recorded demo](../web/art/menu/riverboat-demo.mp4) · [Rebuild the patches and sounds](menu_art.py) · [Freedoom asset license](../web/doom/freedoom-LICENSE.txt)

The PWAD has three native Doom 1.9 input recordings made in MAP01. Launch Chocolate Doom without a warp command to see the packet painting and the demo cycle. The three recordings replay for 364, 324 and 319 game tics. [Native demo inputs](demos/) · [Original packet painting](../web/art/river-packet.webp)

```sh
chocolate-doom -iwad /path/to/freedoom2.wad -merge web/maps/hellcasino.wad -deh doom/tipping.deh
```

## Celeste’s salon

Inside MAP01, animated gas flames flank two stained-glass transoms depicting the night packet and herons. At Celeste’s felt the brass stake grows by one chip for every five play chips on the table. New cards slide in from the shoe. Poker has moving paddleboats and chip fortresses that react to real lane damage. The register opens as the purser’s bound book and stamps respond to the passage ledger. Reduced-motion preferences suppress the ornamental movement. The passenger guide includes the sound setting.

| Choose your keepsake | Take the Silver Mirror’s first hit |
| --- | --- |
| ![Celeste deals at her table](proof/widows-table.jpg) | ![Two reflections from the actual shoe](proof/silver-mirror.jpg) |

The original salon illustration depicts an 1878 Creole vampire hostess in black-cherry velvet reaching across green felt, a ghost supper party and a moonlit cypress landing. The transom was generated as a leaded-glass triptych of egrets, a Mississippi packet, paddlewheel and magnolia in teal, ruby and amber, then indexed to the Doom palette. [Salon artwork](../web/art/widows-table.webp) · [Indexed triptych](pilot-glass.idx) · [Earlier blackjack playthrough](proof/celestes-invitation.webm)

## The Midnight Revue

The organ stands on the raised Orpheum stage. A glass heron marks the conservatory, a steam lever marks the paddlewheel gallery and a brass wheel marks the pilothouse. At the moonlight promenade, the silhouette of the Belle follows the river beyond MAP01’s gunwale. Doom’s clipped foreground covers the instruments and the packet when a passenger, waiter or tipping hand passes in front of them. Each instrument loads when it comes into view.

| Answer the Orpheum pianist | Hail the packet at the moonlight rail |
| --- | --- |
| ![The painted calliope on its stage with three playable keys](proof/revue-calliope.jpg) | ![A waiter stands in front of the Belle as she sails alongside the promenade](proof/midnight-revue.jpg) |

## Multiplayer proof

Two independent browsers face each other, walk, and tip each other aboard the packet. One draws the classic view and the other runs the WebGPU tracer. The check reads Doom sprite pixels after wall clipping and measures incoming movement. Each browser sees two coin flights and throws one. Both passengers finish with 100 chips. Clicking the purser from the promenade also earns his own reply. [Recorded measurements](proof/multiplayer.json) · [Earlier two-player recording](https://raw.githubusercontent.com/Spaceghost/mmo-server-challenge/hellcasino/submissions/hell-casino-spaceghost/doom/proof/two-players.webm) · [A tossed coin reaching Baptiste on the earlier deck](proof/tipping-the-purser.jpg) · [Browser check](../checks/doom-multiplayer.mjs)

| Doom software renderer | WebGPU geometry and Doom sprites |
| --- | --- |
| ![A passenger on the packet](proof/doom-software.jpg) | ![The other passenger on the same landing](proof/webgpu-doom.jpg) |

## Native network proof

Two unmodified Chocolate Doom clients on separate displays played the palace WAD in co-op. Their recordings agree on both passengers’ commands for all 71 game tics. The optional DeHackEd patch gives the native pistol slot a zero-damage coin projectile. The browser game uses Nelua and its selected lobby transport. [Host recording](proof/native-belle.lmp) · [Joining passenger recording](proof/native-jules.lmp)

```sh
chocolate-doom -iwad /path/to/freedoom2.wad -merge web/maps/hellcasino.wad -deh doom/tipping.deh -playdemo doom/proof/native-belle.lmp
```

## Native walkthrough and rebuilding

The same PWAD loads in DSDA-Doom with Freedoom Phase 2. The multiplayer client runs in the browser. The WAD generator uses Python’s standard library and ZDBSP. The optional browser engine rebuild uses Ubuntu 24.04's Emscripten. Rebuilding the path tracer uses Node and the pinned upstream source.

```sh
dsda-doom -iwad /path/to/freedoom2.wad -file web/maps/hellcasino.wad -warp 1
python3 doom/build_map.py --builder zdbsp
node checks/deck.mjs
doom/engine/build.sh
python3 doom/engine/base_resources.py /path/to/freedoom2.wad web/doom/freedoom-base.gz
doom/pathtracer/build.sh
```

The browser platform ships with DoomGeneric's corresponding GPL source and license. The bundled Freedoom resources come from version 0.13.0, and the path tracer and 3DO-derived map helper retain their MIT notices. [Doom license](../web/doom/doomgeneric-LICENSE.txt) · [Freedoom license](../web/doom/freedoom-LICENSE.txt) · [Path tracer license](../web/vendor/wad-parser-LICENSE.txt) · [3DO Doom license](../web/vendor/doom3do-LICENSE.txt)
