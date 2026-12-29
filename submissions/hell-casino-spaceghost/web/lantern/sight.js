import { aisles, bay, left, right, bottom, tiles, size } from "./tiles.js";

// Trace along the actual open sectors. An actor at the register can see
// all the way to the north stair, but only a few bays down a side cabin.
// One blocked border cell on each edge terminates a ray leaving the map.
const pitch = right-left+2;
const sectors = new Uint8Array((aisles.length+2)*pitch);
for (let row=0; row<aisles.length; row++) {
  const runs = aisles[row];
  const at = (row+1)*pitch + 1-left;
  for (let i=0; i<runs.length; i+=2)
    sectors.fill(128, at+runs[i], at+runs[i+1]);
}
for (let i=0; i<tiles.length; ++i) {
  const [x,y] = tiles[i];
  const n = size/bay;
  for (let r = Math.max(0, (y-.5)*n-bottom); r < Math.min(aisles.length,(y+.5)*n-bottom); r++) {
    for (let c = Math.max(left, (x-.5)*n); c < Math.min(right, (x+.5)*n); c++)
      sectors[(r+1)*pitch + 1+c-left] |= i+1;
  }
}

// The angle between samples subtends less than the width of a single
// 32-unit bay even at the far end of the ship. Include a small turn on
// either side so the next tile can arrive before it covers the screen.
export function sight(x, y, yaw) {
  const visible = new Float32Array(tiles.length);
  x = x/bay - left + 1;
  y = y/bay - bottom + 1;
  if (x < 1 || x >= pitch-1 || y < 1 || y >= aisles.length+1) return visible;
  const fx = x-Math.floor(x), fy = y-Math.floor(y);
  const start = Math.floor(y)*pitch + Math.floor(x);
  for (let ray=-288; ray<=288; ++ray) {
    const offset = ray * .003;
    const angle = yaw + offset;
    const dx = Math.sin(angle), dy = Math.cos(angle);
    const east = dx < 0 ? -1 : 1, north = dy < 0 ? -pitch : pitch;
    const u = 1/Math.abs(dx), v = dy ? 1/Math.abs(dy) : Infinity;
    let a = (dx < 0 ? fx : 1-fx)*u;
    let b = (dy < 0 ? fy : 1-fy)*v;
    // A constant angular step covers more columns at the edge of the
    // frame. Keep the margin outside the current 90° view at low priority.
    const cosine = Math.cos(offset);
    const weight = (Math.abs(offset) > Math.PI/4 ? 1/32 : 1) / (cosine * cosine);
    let at = start, last = 0, distance = 0, height = 0;
    for (;;) {
      const sector = sectors[at];
      const tile = sector & 127;
      if (tile && tile !== last) {
        // Project a typical 128-unit cabin with a 41-unit eye onto the
        // 640 × 400 frame. The aperture shrinks as the ray travels. The
        // previous tile owns the floor and ceiling it passed on the way.
        const depth = Math.max(.1, distance * bay * cosine);
        const span = Math.min(.625, 41/depth) + Math.min(.625, 87/depth);
        if (last) visible[last-1] += weight * (height - span);
        // Count a third of the opening for fixtures and furniture. Even
        // a very short crossing keeps the tile in the load list.
        visible[tile-1] += weight * span / 3;
        height = span;
        last = tile;
      }
      if (!(sector & 128)) {
        if (last) visible[last-1] += weight * height;
        break;
      }
      if (a < b) {
        distance = a;
        at += east;
        a += u;
      } else {
        distance = b;
        at += north;
        b += v;
      }
    }
  }
  return visible;
}
