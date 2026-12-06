# Hell Casino in Doom

The original `MAP01` is a Mississippi riverboat with curtained cypress windows, brass sconces, two raised felt tables and a vampire steward offering an ace. He keeps a room for everyone who boards. The WAD contains the playable level, original graphics, 53 card patches and a moonlit river sky. [Download the PWAD](../web/maps/hellcasino.wad) · [Map source](build_map.py) · [Artwork source](art.py)

## The browser engine

DoomGeneric is compiled to WebAssembly from its pinned C source. It runs the Doom 1.9 game loop, BSP traversal, plane and wall drawing, sprite clipping, weapon animation, palette, status bar and automap. Freedoom Phase 2 provides the licensed base resources. Each server-visible passenger has a Doom `MT_PLAYER` actor. Network movement updates the actor. An accepted lobby shot plays the original weapon animation and sends a harmless effect to the two passengers. Poker deals supply indexed Doom picture patches through the same framebuffer. [DoomGeneric revision](https://github.com/ozkl/doomgeneric/tree/e257a09527062bfb986b6e5e0780839b6cbd5b71) · [Browser platform and corresponding source](engine/) · [Freedoom](https://freedoom.github.io/)

WebGPU-capable browsers also run James Randall’s WAD converter, texture atlas, BVH builder, WGSL path tracer, temporal filter and denoiser on the actual casino map. Doom composites its wall-clipped sprite columns, sky, weapon and HUD over the traced architecture. The classic renderer starts immediately and takes over on adapter failure or device loss. Add `?renderer=classic` to select the software renderer directly. All map, engine and graphics downloads go through the static browser bridge. [Pinned path tracer](https://github.com/JamesRandall/webgpu-doom-pathtracer/tree/85afcdccfcb2779433e12df4b807d776fd7a4eb0) · [Integration and rebuild script](pathtracer/)

## Multiplayer proof

Two independent browsers boarded salon 49297 on the Fedora deployment, faced each other and exchanged shots. The software view drew 3,631 wall-clipped passenger pixels and the WebGPU view drew 1,415. The second client observed the first travel 48 lobby units. Both racks finished at 100. [Recorded session measurements](proof/multiplayer.json)

| Belle, Doom software renderer | Jules, WebGPU geometry with Doom sprites |
| --- | --- |
| ![Belle sees Jules on the Doom riverboat](proof/doom-software.jpg) | ![Jules sees Belle on the same deck](proof/webgpu-doom.jpg) |

A second run was recorded from both browser windows. The left window uses the classic renderer and the right uses the path tracer. [Watch the two-player recording](https://raw.githubusercontent.com/Spaceghost/mmo-server-challenge/hellcasino/submissions/hell-casino-spaceghost/doom/proof/two-players.webm)

Open the same WebRTC room link in two browsers. Turn with Q and X or drag, walk with WASD and press F to fire. The other passenger moves as a Doom sprite and sees the same hit. Both players keep their chips. The challenge build carries nearby passengers on the official bridge. The separate deployment carries lobby positions and effects on WebRTC. Table decisions always use the authoritative game connection.

The two-browser check uses two independent sessions. It turns each client to face the other, requires actual wall-clipped passenger sprite pixels on both screens, moves one player and checks the new position in the other browser. It fires both ways and verifies both chip racks. Give it a screenshot directory to capture each player's view. Set `REQUIRE_WEBGPU=1` to require the second client to finish a path-traced frame. [Browser check](../checks/doom-multiplayer.mjs)

## Native network proof

Two stock Chocolate Doom clients also ran this WAD in co-op over a private UDP connection. The native host reported player 1 of 2, the joining client player 2 of 2. Both received movement from both keyboards. Their first 68 game tics contain byte-identical two-player command streams. The recordings retain each player's camera and can be replayed with Freedoom Phase 2. This exercise uses Doom's native netcode. The MMO browser uses Nelua and the selected lobby transport. [Host recording](proof/native-belle.lmp) · [Joining player recording](proof/native-jules.lmp)

```sh
chocolate-doom -iwad /path/to/freedoom2.wad -merge web/maps/hellcasino.wad -playdemo doom/proof/native-belle.lmp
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
