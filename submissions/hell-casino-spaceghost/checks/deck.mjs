import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decodeDeck } from "../web/deck.js";
import { doors } from "../web/rooms.js";
const file = await readFile(
  new URL("../web/maps/hellcasino.wad", import.meta.url),
);
const deck = decodeDeck(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
);
assert.equal(deck.map.name, "MAP01");
assert(deck.map.subsectors.length > 1);
assert.equal(deck.sectorAt(deck.spawn.x, deck.spawn.z).tag, 1);
for (const tag of [101, 102, 201, 202, 203]) {
  const p = deck.anchors.get(tag);
  assert(p);
  assert.equal(deck.sectorAt(p.x, p.z).tag, tag);
}
for (const limit of [625n, 999999999999999999n]) {
  for (const n of [1n, 13n, 404n, limit - 10n, limit]) {
    const [next, mirror] = doors(n, limit === 625n);
    assert(next >= 1n && next <= limit);
    assert.equal(doors(mirror, limit === 625n)[1], n);
  }
}
console.log(
  deck.map.name,
  deck.map.sectors.length,
  "sectors,",
  deck.map.subsectors.length,
  "subsectors, both tables, three passages and mirror return routes passed",
);
