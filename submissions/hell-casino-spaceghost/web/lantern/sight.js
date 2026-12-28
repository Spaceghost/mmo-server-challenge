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
  const visible = new Uint8Array(tiles.length);
  x = x/bay - left + 1;
  y = y/bay - bottom + 1;
  if (x < 1 || x >= pitch-1 || y < 1 || y >= aisles.length+1) return visible;
  const fx = x-Math.floor(x), fy = y-Math.floor(y);
  const start = Math.floor(y)*pitch + Math.floor(x);
  for (let ray=-288; ray<=288; ++ray) {
    const angle = yaw+ray*.003;
    const dx = Math.sin(angle), dy = Math.cos(angle);
    const east = dx < 0 ? -1 : 1, north = dy < 0 ? -pitch : pitch;
    const u = 1/Math.abs(dx), v = dy ? 1/Math.abs(dy) : Infinity;
    let a = (dx < 0 ? fx : 1-fx)*u;
    let b = (dy < 0 ? fy : 1-fy)*v;
    let at = start;
    for (;;) {
      const sector = sectors[at];
      const tile = sector & 127;
      if (tile) visible[tile-1] = 1;
      if (!(sector & 128)) break;
      if (a < b) {
        at += east;
        a += u;
      } else {
        at += north;
        b += v;
      }
    }
  }
  return visible;
}
