// The native sector already clips people against each counter and cabinet.
// Some splats stand proud of it. Match those solid parts of reels.py in
// east, north, height coordinates. Keep open space between the parts.
import { parlors } from "./fittings.js";

const tau = Math.PI * 2;
const models = new Map();
const stations = parlors.flatMap(([, north, rows]) => rows.map(([name, x, y]) => ({
  x, y, kind: name.split("-")[1], face: y < north ? 1 : -1,
})));

function solids({ kind, face }) {
  const key = kind === "slots" ? face : kind;
  if (models.has(key)) return models.get(key);
  const parts = [];
  // Convex solids with a pair of corresponding rims. Projecting just
  // the hull of each pair also works from the back and from above.
  function solid(low, high, n, point) {
    const vertices = [];
    for (const ring of [low, high])
      for (let i = 0; i < n; ++i) vertices.push(point(ring, i * tau / n));
    parts.push(vertices);
  }
  function cylinder(x, y, low, high, r, top = r) {
    solid(low, high, 16, (h, a) => {
      const radius = h === low ? r : top;
      return [x + radius * Math.cos(a), y + radius * Math.sin(a), h];
    });
  }
  function box(x, y, low, high, w, d, angle = 0) {
    const s = Math.sin(angle), c = Math.cos(angle);
    solid(low, high, 4, (h, a) => {
      const u = Math.sign(Math.cos(a + tau/8)) * w;
      const v = Math.sign(Math.sin(a + tau/8)) * d;
      return [x + c*u - s*v, y + c*v + s*u, h];
    });
  }

  if (kind === "slots") {
    box(0, face, 27.2, 84.8, 31.5, 1.2);
    box(0, 16.5 * face, 26.8, 27.4, 31.6, 16.4);
    for (let j = -2; j <= 2; ++j) {
      cylinder(j*9, face*18, 27.4, 28.9, 3.6, 3.2);
      cylinder(j*9, face*18, 28.9, 31, 3, 2.9);
    }
    solid(0, 1, 12, (t, a) => [
      -28*face + .58*Math.cos(a),
      face*(1.36 + 8.54*t + .56*Math.sin(a)),
      34.1 + 27.3*t - .17*Math.sin(a),
    ]);
    for (let i = -4; i < 4; ++i) {
      const a = tau*i/16, b = tau*(i+1)/16;
      cylinder(-28*face, 9.9*face, 61.4+2.48*Math.sin(a), 61.4+2.48*Math.sin(b),
        2.48*Math.cos(a), 2.48*Math.cos(b));
    }
  } else {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const count = 9 + ((i + side + 4) % 4)*3;
        cylinder(side*(40 + i*7.4), side*9, 32.7, 32.8+count*.64, 2.52);
      }
    }
    if (kind === "war") {
      for (const side of [-1, 1]) box(10.4*side, .3, 36, 61.6, 9.3, .39);
    } else if (kind === "dice") {
      box(-8.04, -5, 34.62, 45.82, 5.55, 5.55, -.38);
      box(8.25, 1.93, 34.62, 45.82, 5.55, 5.55, .53);
    } else if (kind === "roulette") {
      const s = Math.sin(42*tau/360), c = Math.cos(42*tau/360);
      function wheel(low, high, r, top) {
        solid(low, high, 48, (h, a) => {
          const radius = h === low ? r : top;
          const y = Math.sin(a)*radius;
          return [Math.cos(a)*radius, c*y - s*h, 54.5 + s*y + c*h];
        });
      }
      wheel(0, 4.36, 28.55, 28);
      wheel(4, 7, 14, 4.25);
      wheel(7, 13, 4.2, 1.8);
      for (const side of [-1, 1]) {
        cylinder(side*30.6, 0, 34.9, 37, 3.3, 1.45);
        cylinder(side*30.6, 0, 37, 52, 1.35);
        cylinder(side*30.6, 0, 52, 57.3, 2, 1.47);
      }
    }
  }
  models.set(key, parts);
  return parts;
}

// Clip in camera space before dividing. The top and bottom edges, and
// edges joining both rims, are all possible crossings of the actor plane.
function silhouette(points, depth, horizon) {
  const projected = [];
  const add = (x, y, z) => projected.push([320 + 320*x/z, 200 + horizon - 320*y/z]);
  const n = points.length/2;
  const near = .25;
  function cross(a, b, at) {
    if ((a[2] < at) === (b[2] < at)) return;
    const t = (at - a[2]) / (b[2] - a[2]);
    add(a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1]), at);
  }
  for (let i = 0; i < points.length; ++i) {
    const a = points[i], b = points[i % n === n-1 ? i-n+1 : i+1];
    if (a[2] >= near && a[2] <= depth) add(...a);
    cross(a, b, near);
    cross(a, b, depth);
    if (i < n) {
      cross(a, points[i+n], near);
      cross(a, points[i+n], depth);
    }
  }
  // Monotone chain. Consistent winding makes overlapping parts a union
  // during the single nonzero fill below, even with a mirrored cabinet.
  projected.sort((a, b) => a[0]-b[0] || a[1]-b[1]);
  const edge = [];
  function append(c, base) {
    while (edge.length >= base+2) {
      const a = edge[edge.length-2], b = edge[edge.length-1];
      if ((b[0]-a[0])*(c[1]-a[1]) > (b[1]-a[1])*(c[0]-a[0])) break;
      edge.pop();
    }
    edge.push(c);
  }
  for (const point of projected) append(point, 0);
  const base = edge.length-1;
  for (let i = projected.length-2; i >= 0; --i) append(projected[i], base);
  edge.pop();
  return edge;
}

// Actors are painted far to near. Cut the assembled canvas just after
// each intersecting guest. A nearer guest then naturally covers the lever.
// A convex piece that has been erased in full never needs a second pass.
export function fittingClip(eye, yaw, mask) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pending = [];
  for (let i = 0; mask; ++i, mask >>>= 1) {
    if (!(mask & 1)) continue;
    const station = stations[i];
    const dx = station.x-eye.x, dy = station.y-eye.y;
    const forward = dx*s + dy*c, right = dx*c - dy*s;
    const r = station.kind === "slots" ? 48 : 73;
    if (forward+r <= 0 || Math.abs(right) > forward+Math.SQRT2*r) continue;
    for (const vertices of solids(station)) {
      let front = Infinity, back = -Infinity, left = Infinity, end = -Infinity;
      const points = vertices.map(([x,y,h]) => {
        const z = forward + x*s + y*c, across = right + x*c - y*s;
        front = Math.min(front, z);
        back = Math.max(back, z);
        if (z > .25) {
          const u = 320 + across*320/z;
          left = Math.min(left, u);
          end = Math.max(end, u);
        }
        return [across, h-eye.h, z];
      });
      if (back <= .25) continue;
      if (front <= .25) { left = 0; end = 640; }
      if (left < 640 && end > 0) pending.push({ points, front, back, left, end });
    }
  }
  return (ctx, depth, first, last) => {
    let any = false;
    for (const part of pending) {
      if (!part.points || depth <= part.front || first >= part.end || last+1 <= part.left) continue;
      const outline = silhouette(part.points, depth, eye.horizon ?? 0);
      if (depth >= part.back) part.points = null;
      if (outline.length < 3) continue;
      if (!any) ctx.beginPath();
      any = true;
      ctx.moveTo(...outline[0]);
      for (let i = 1; i < outline.length; ++i) ctx.lineTo(...outline[i]);
      ctx.closePath();
    }
    if (any) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      ctx.fill();
      ctx.restore();
    }
  };
}
