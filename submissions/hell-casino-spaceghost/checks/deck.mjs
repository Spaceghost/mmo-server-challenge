import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { WadParser } from "../web/vendor/wad-parser.js";
import { decodeDeck } from "../web/deck.js";
import { blitSprite } from "../web/revue-world.js";
import { bubbleEye, bubbleRadius, crossFilm, throughFilm, ringMouth } from "../web/arena/bubbles.js";
import { doors } from "../web/rooms.js";
const file = await readFile(
  new URL("../web/maps/hellcasino.wad", import.meta.url),
);
const deck = decodeDeck(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
);
const register = await readFile(
  new URL("../web/maps/register.wad", import.meta.url),
);
const small = new WadParser(
  register.buffer.slice(
    register.byteOffset,
    register.byteOffset + register.byteLength,
  ),
);
const full = new WadParser(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
);
for (const [name, source] of [
  ["M_DOOM", "menu-logo.lmp"],
  ...Array.from({ length: 3 }, (_, i) => [
    "DEMO" + (i + 1),
    "demos/salon" + (i + 1) + ".lmp",
  ]),
]) {
  const d = full.getLumpData(full.getLumpByName(name));
  const expected = await readFile(
    new URL("../doom/" + source, import.meta.url),
  );
  assert.deepEqual(
    Buffer.from(d.buffer, d.byteOffset, d.byteLength),
    expected,
    name + " is packed into the PWAD",
  );
}
for (const name of ["HCNAV", "HCPLACES", "HCSTAFF"]) {
  const bytes = (wad) => {
    const d = wad.getLumpData(wad.getLumpByName(name));
    return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  };
  assert.deepEqual(bytes(small), bytes(full));
}
assert.equal(deck.map.name, "MAP01");
assert(deck.map.subsectors.length > 1);
assert.equal(deck.sectorAt(deck.spawn.x, deck.spawn.z).tag, 1);
for (const [mode, type, sprite] of [["boarding", 26, "POL6"], ["lantern", 29, "POL3"]]) {
  const gate = deck.places.find((p) => p.portal === mode);
  assert(gate && deck.nav.visible({ x: 0, y: -165 }, gate, false), mode + " visible from boarding");
  const from = { x: gate.x, y: gate.y - 100 }, to = { x: gate.x, y: gate.y + 100 };
  const contact = { x: gate.x, y: gate.y - bubbleRadius };
  assert.deepEqual(crossFilm(from, to, gate), contact, "a stride across both faces must enter");
  assert.deepEqual(crossFilm(from, contact, gate), contact, "a stride ending on the film must enter");
  assert.equal(crossFilm(contact, from, gate), null, "walking away");
  assert.equal(crossFilm(gate, to, gate), null, "walking out from inside");
  assert.equal(crossFilm(from, from, gate), null, "standing still");
  assert.equal(crossFilm({ ...from, x: from.x + bubbleRadius }, { ...to, x: to.x + bubbleRadius }, gate), null, "grazing the film");
  const landing = throughFilm(contact, gate, ringMouth);
  assert.deepEqual(landing, { x: ringMouth.x, y: ringMouth.y + bubbleRadius, h: bubbleEye });
  assert.deepEqual(throughFilm(landing, ringMouth, gate), { ...contact, h: bubbleEye });
  assert(deck.map.things.some((t) => t.type === type && t.x === gate.x && t.y === gate.y), mode);
  for (const frame of ["A0", "B0"]) {
    const data = full.getLumpData(full.getLumpByName(sprite + frame));
    assert.deepEqual([data.getUint16(0, true), data.getUint16(2, true)], [72, 104]);
  }
}
for (const tag of [101, 102, 103, 201, 202, 203]) {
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
  "subsectors, all three tables, three passages and mirror return routes passed",
);

const grid = await readFile(new URL("../presence/deck.bin", import.meta.url));
const marker = file.indexOf(grid);
assert(marker >= 12, "Both transports must use the shipped WAD walk grid");
const positions = await readFile(
  new URL("../presence/staff.bin", import.meta.url),
);
assert.equal(positions.length, deck.staff.length * 4);
for (const [i, p] of deck.staff.entries()) {
  assert.equal(positions.readInt16LE(4 * i), p.x);
  assert.equal(positions.readInt16LE(4 * i + 2), p.y);
}
// Every named stop has someone within a short walk. Every host has an
// approachable sprite and an individually written conversation in both map views.
const registerBytes=await readFile(new URL("../web/maps/register.wad",import.meta.url));
const registerWad=new WadParser(registerBytes.buffer.slice(registerBytes.byteOffset,registerBytes.byteOffset+registerBytes.byteLength));
const crewLump=registerWad.getLumpData(registerWad.getLumpByName("HCSTAFF"));
assert.deepEqual(JSON.parse(new TextDecoder().decode(crewLump)),deck.staff);
for(const stop of deck.places){
  assert(deck.staff.some(m=>Math.hypot(m.x-stop.x,m.y-stop.y)<=9*deck.nav.step),stop.name);
}
assert.equal(new Set(deck.staff.map(m=>m.area)).size,deck.staff.length);
for (const m of deck.staff) {
  for(const key of ["area","name","greeting","question","answer"]) assert(m[key]?.length,m.area+" "+key);
  assert(Number.isInteger(m.portrait) && m.portrait>=0 && m.portrait<12);
  assert(deck.map.things.some(t=>t.x===m.x && t.y===m.y),m.name);
  assert([[0,-72],[0,72],[72,0],[-72,0]].some(([dx,dy])=>{
    const stand={x:m.x+dx,y:m.y+dy};
    return deck.nav.canWalk(stand.x,stand.y) && deck.nav.visible(stand,m,false) &&
           deck.nav.path({x:0,y:-165},stand).length;
  }),m.name+" accessible");
}
for (const stop of deck.places.filter((p) => p.tag >= 203)) {
  const route = deck.nav.path({ x: 0, y: -165 }, stop);
  assert(route.length > 0, stop.name);
  let previous = { x: 0, y: -165 };
  for (const segment of route) {
    assert(deck.nav.visible(previous, segment), stop.name);
    previous = segment;
  }
}
assert(deck.map.linedefs.some((l) => l.specialType === 97));
assert(deck.map.sectors.some((s) => s.specialType === 9));
console.log(
  "All physical routes, shared staff, repeatable Doom stair teleports and secret sector passed.",
);

// A painted boat crosses the river sky, behind staff and the player's hand.
// Exercise both an opaque classic framebuffer and a transparent WebGPU layer.
const pixels = new Uint32Array(640 * 400),
  mask = new Uint8Array(pixels.length);
const tile = {
  width: 2,
  height: 2,
  words: Uint32Array.of(0xff0000ff, 0x80ff0000, 0xffffffff, 0),
};
const floorColor = 0xff008000;
pixels.fill(floorColor);
mask.set([1, 2, 3, 0], 0);
assert(blitSprite(pixels, mask, tile, 0, 0, 4, 4, 1));
assert.deepEqual(
  [...pixels.slice(0, 4)],
  [floorColor, 0xff0000ff, floorColor, 0xff804000],
);
assert.equal(pixels[640], floorColor, "the gunwale clips the next row");
pixels.fill(0);
assert(blitSprite(pixels, mask, tile, -3, 0, 4, 4, 4));
assert.equal(pixels[0], 0, "the hand covers the translucent edge");
mask[0] = 2;
assert(blitSprite(pixels, mask, tile, -3, 0, 4, 4, 4));
assert.equal(pixels[0], 0x80ff0000, "the GPU background keeps straight alpha");
assert.equal(
  pixels[3 * 640],
  0,
  "transparent trim leaves the background intact",
);
console.log(
  "Foreground, sky, rail and translucent edges passed for the revue sprites.",
);
