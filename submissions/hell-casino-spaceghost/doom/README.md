# Hell Casino in Doom

The casino is an original Doom II-format PWAD. MAP01 contains the steamboat’s hull, promenade, two raised gaming tables, three passage sectors, player starts, light fixtures and four original 64×64 flats and four hand-lettered wall patches. The service exit loops to the same boat. The browser reads the WAD on boarding, builds its hull from the single-sided linedefs, places both tables from sector tags 101 and 102, and traverses the BSP for first-person floor height. [Download the WAD](../web/maps/hellcasino.wad) · [Editable level source](build_map.py)

| Boarding the promenade | Seated at Hold’em Keep |
| --- | --- |
| ![First-person view across a chip fortress on the steamboat](promenade.jpg) | ![A live hold’em hand with private cards and three fortress gates](holdem.jpg) |

## Native play

Open the map in DSDA-Doom with Freedoom Phase 2 installed. This gives a standalone walkthrough of the level. The multiplayer passengers, popper, roguelite games, room directory and tournament economy run in the browser client attached to the Nelua server. [DSDA-Doom](https://github.com/kraflab/dsda-doom) · [Freedoom](https://freedoom.github.io/)

```sh
dsda-doom -iwad /path/to/freedoom2.wad -file web/maps/hellcasino.wad -warp 1
```

## Editing and building the map

The level and indexed artwork generators use Python’s standard library. The wall graphics occupy four stock picture slots, so the native port can keep the base game’s texture index. ZDBSP compiles the linedefs into classic NODES, SEGS, SSECTORS and BLOCKMAP. The playable asset ships directly in the browser’s static directory. Run from the submission directory. [ZDBSP](https://github.com/rheit/zdbsp)

```sh
python3 doom/build_map.py --builder zdbsp
node checks/deck.mjs
```

## Open engine code

The MIT-licensed 3DO Doom release supplies the point-on-side tests and BSP traversal adapted to JavaScript. James Randall’s MIT WebGPU Doom project supplies the WAD map reader. The browser port renders the result with Three.js r187. Each dependency retains its license in `web/vendor/`. The casino owns its level, tables, scenery and gameplay. Native ports use the base resources of the player’s installed IWAD. [3DO Doom source](https://github.com/Olde-Skuul/doom3do/blob/8a5cdae476e09f2bedd2cc4dcd105dae4b35d4af/source/maputl.c#L134) · [Modern WAD reader](https://github.com/JamesRandall/webgpu-doom-pathtracer/blob/85afcdccfcb2779433e12df4b807d776fd7a4eb0/src/doom/wad-parser.ts) · [Three.js](https://github.com/mrdoob/three.js/tree/r187)
