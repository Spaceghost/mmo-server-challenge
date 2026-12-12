import { deck } from "./layout.js";

// Each interior occupies its actual table's footprint in the authoritative salon.
// Distances are in Doom units, with north increasing y.
export const portalY = -264,
  portalWidth = 54;
export const tableRooms = [
  ["crown-keep", "Crown Keep", 232],
  ["signal-yard", "The Signal Yard", 232],
  ["winter-garden", "Celeste’s Winter Garden", 188],
].map(([key, name, width], kind) => {
  const anchor = deck.anchors.get(101 + kind);
  const x = anchor.x * deck.units,
    y = -anchor.z * deck.units;
  return {
    key,
    name,
    kind,
    x,
    y,
    width,
    chairs: [
      { x, y: y - 132 },
      { x, y: y + 144 },
    ],
    inside: { x, y: y + portalY + 68 },
    outside: { x, y: y + portalY - 76 },
  };
});

export function closestChair(room, point) {
  return point.y > room.y ? room.chairs[1] : room.chairs[0];
}

export function inRoom(room, point) {
  const x = Math.abs(point.x - room.x),
    y = point.y - room.y;
  return (
    x <= room.width - 5 &&
    y <= 223 &&
    (y >= portalY + 5 || (x < portalWidth - 5 && y >= portalY - 140))
  );
}

export function crossedPortal(room, from, to) {
  const line = room.y + portalY,
    t = (line - from.y) / (to.y - from.y);
  return (
    t >= 0 &&
    t <= 1 &&
    Math.abs(from.x + (to.x - from.x) * t - room.x) < portalWidth
  );
}
