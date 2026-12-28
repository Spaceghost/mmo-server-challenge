// Time STATE decoding through the browser's slot map and WAD projection.
// Usage: node research/scaling/passengers.mjs [earlier-crowd.mjs]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { decodeDeck } from "../../web/deck.js";
import { toMap, salonCenter } from "../../web/coordinates.js";
import * as current from "../../web/doom/crowd.js";

const bytes = readFileSync(new URL("../../web/maps/hellcasino.wad", import.meta.url));
const deck = decodeDeck(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
function project(q, self) {
  const p = toMap(q, salonCenter(self), false);
  const s = deck.nav.onDeck(p.x, p.y);
  return { x: s.x / deck.units, z: -s.y / deck.units };
}
const mapPosition = q => ({ x: Math.round(q.x * deck.units), y: Math.round(-q.z * deck.units) });
const point = id => ({ x: 4893 + id * 941 % 215, y: 4893 + id * 311 % 215 });

// Reuse packet payloads. IDs 1..moving alternate between two positions.
// Each tick replaces the last 'turn' slots with fresh IDs.
function trace(size, moving, turn, ticks) {
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  const frames = [];
  let next = size + 1;
  for (let tick = 0; tick < ticks; ++tick) {
    const leave = [], states = [];
    for (let i = size - turn; i < size; ++i) {
      leave.push(ids[i]);
      ids[i] = next++;
    }
    for (let start = 0; start < size; start += 105) {
      const count = Math.min(105, size - start);
      const b = new DataView(new ArrayBuffer(6 + 13 * count));
      b.setUint32(0, tick, true);
      b.setUint16(4, count, true);
      for (let i = 0; i < count; ++i) {
        const id = ids[start + i], p = point(id), k = 6 + 13 * i;
        b.setUint32(k, id, true);
        b.setFloat32(k + 4, p.x + (id <= moving && tick % 2 === 0 ? 1 : 0), true);
        b.setFloat32(k + 8, p.y, true);
      }
      states.push(b);
    }
    frames.push({ leave, states });
  }
  return frames;
}

function run({ createCrowd, trackPeople }, size, frames) {
  let writes = 0, removals = 0, sum = 0;
  const stage = createCrowd({
    _casino_capacity: () => 65536,
    _casino_peer(slot, x, y, live, id) {
      writes += live;
      removals += 1 - live;
      // Compare requests regardless of the order of independent slots.
      const h = Math.imul(35, slot) ^ Math.imul(23, x) ^ Math.imul(11, y) ^ id;
      sum = (sum + Math.imul(h, h ^ (h >>> 13))) | 0;
    },
  }, mapPosition);
  const people = new Map(), feed = trackPeople?.(people);
  const self = { x: 5000, y: 5000 };
  const floor = { people, self, own: 0, origin: salonCenter(self), project };
  for (let id = 1; id <= size; ++id) people.set(id, point(id));
  stage.sync(floor);

  const times = [];
  const start = process.cpuUsage();
  for (const { leave, states } of frames) {
    const now = performance.now();
    for (const id of leave) {
      if (feed) feed.leave(id);
      else people.delete(id);
    }
    for (const b of states) {
      const count = b.getUint16(4, true);
      for (let i = 0; i < count; ++i) {
        const k = 6 + 13 * i, id = b.getUint32(k, true);
        const x = b.getFloat32(k + 4, true), y = b.getFloat32(k + 8, true);
        if (feed) feed.state(id, x, y);
        else {
          let guest = people.get(id);
          if (!guest) people.set(id, guest = {});
          guest.x = x;
          guest.y = y;
        }
      }
    }
    if (feed) floor.delta = feed.take();
    stage.sync(floor);
    times.push((performance.now() - now) * 1000);
  }
  const cpu = process.cpuUsage(start);
  assert.equal(stage.passengers.length, size);
  times.sort((a, b) => a - b);
  const percentile = p => Math.round(times[Math.floor(p * times.length)]);
  return {
    median: percentile(0.5), p95: percentile(0.95),
    cpu: Math.round((cpu.user + cpu.system) / times.length),
    checks: [writes, removals, sum],
  };
}

const before = process.argv[2] && await import(pathToFileURL(process.argv[2]));
const order = before ? [before, current, current, before] : [current];
const warm = trace(640, 16, 4, 200);
for (const version of order) run(version, 640, warm);
console.log("version,people,moving,replaced,ticks,median_us,p95_us,cpu_us,placements,removals,checksum");
for (const params of [
  [7000, 0, 0, 360], [7000, 700, 35, 360], [7000, 7000, 0, 360],
  [28000, 1800, 0, 180], [28000, 1800, 42, 180],
]) {
  const frames = trace(...params);
  let expected;
  for (const version of order) {
    const { median, p95, cpu, checks } = run(version, params[0], frames);
    expected ??= checks;
    assert.deepEqual(checks, expected);
    console.log([version === current ? "now" : "before", ...params, median, p95, cpu, ...checks].join(","));
  }
}
