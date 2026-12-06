let beaconX, beaconY;
function draw53(lo, hi) {
  return (hi * 2097152 + (lo >>> 11)) / 9007199254740992;
}
function foldEdge(v) {
  return v < 500 ? 1000 - v : v > 9500 ? 19000 - v : v;
}
function path64(initial, alo, ahi, blo, bhi) {
  const u = draw53(alo, ahi);
  if (initial) {
    beaconX = 500 + 9000 * u;
    beaconY = 500 + 9000 * draw53(blo, bhi);
  } else {
    const angle = 2 * Math.PI * u;
    beaconX = foldEdge(beaconX + 3000 * Math.cos(angle));
    beaconY = foldEdge(beaconY + 3000 * Math.sin(angle));
  }
  return io_tup(Math.fround(beaconX), Math.fround(beaconY));
}
io_eff(CID(path64), path64);

