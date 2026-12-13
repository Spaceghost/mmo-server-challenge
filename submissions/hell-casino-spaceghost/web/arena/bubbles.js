// Adapted from the Gaussian Splat Lite Bubble Portals example by William Liu.
// See ../lantern/splat-LICENSE.txt and ../lantern/splat-NOTICE.txt.
// https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/tree/3ea8cff7f9cd94b4eaf4bc3dcd9e904a508be60c/examples/examples/bubble-portals
// Coordinates in Doom units. Both ends have the same scale and orientation.
export const bubbleRadius = 32;
export const ringMouth = { x: 0, y: -56 };
export const bubbleEye = 41;

// First inward intersection of a complete stride with the sphere at walking eye height.
export function crossFilm(from, to, center) {
  const x = from.x - center.x, y = from.y - center.y;
  const dx = to.x - from.x, dy = to.y - from.y;
  const outside = x * x + y * y - bubbleRadius * bubbleRadius;
  const inward = -(x * dx + y * dy);
  if (outside < 0 || inward <= 0) return null;
  const disc = inward * inward - (dx * dx + dy * dy) * outside;
  if (disc <= 0) return null;
  const t = outside / (inward + Math.sqrt(disc));
  return t <= 1 ? { x: from.x + t * dx, y: from.y + t * dy } : null;
}

// Looking through the near film and stepping across it use the same view on the far side.
export function throughFilm(eye, source, exit) {
  const x = eye.x - source.x, y = eye.y - source.y, h = (eye.h ?? bubbleEye) - bubbleEye;
  const d = Math.max(bubbleRadius, Math.hypot(x, y, h));
  const ratio = 1 - 2 * bubbleRadius / d;
  return { x: exit.x + x * ratio, y: exit.y + y * ratio, h: bubbleEye + h * Math.abs(ratio) };
}

// Project the circle of tangency, clipping it at the eye plane for sideways crossings.
export function filmOutline(camera, mouth) {
  const dx = mouth.x - camera.x, dy = mouth.y - camera.y;
  const sin = Math.sin(camera.yaw), cos = Math.cos(camera.yaw);
  const x = dx * cos - dy * sin, z = dx * sin + dy * cos, h = bubbleEye - camera.h;
  const clip = 0.0001;
  if (z + bubbleRadius < clip || Math.abs(x) > z + 2 * bubbleRadius) return null;
  const distance = Math.hypot(x, h, z), horizon = 200 + (camera.horizon || 0);
  if (distance > 510) return null;
  const path = new Path2D();
  if (distance < bubbleRadius - 1e-7) {
    path.rect(0, 0, 640, 400);
    return { path, x: 0, y: 0, width: 640, height: 400, distance, inside: true };
  }
  // On the film itself the tangent circle collapses. Inward rays see the
  // destination and outward rays see the current world, even on a sideways step.
  if (distance - bubbleRadius < 1e-7) {
    const corners = [[0, 0], [640, 0], [640, 400], [0, 400]];
    const plane = ([sx, sy]) => x * (sx - 320) + h * (horizon - sy) + z * 320;
    let a = corners[3], da = plane(a);
    const vertices = [];
    for (const b of corners) {
      const db = plane(b);
      if ((da > 0) !== (db > 0)) {
        const t = da / (da - db);
        vertices.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db > 0) vertices.push(b);
      a = b; da = db;
    }
    if (vertices.length < 3) return null;
    path.moveTo(...vertices[0]);
    for (const vertex of vertices.slice(1)) path.lineTo(...vertex);
    path.closePath();
    return { path, x: 0, y: 0, width: 640, height: 400, distance, inside: true };
  }
  const near = 1 - (bubbleRadius / distance) ** 2, radius = bubbleRadius * Math.sqrt(near);
  const flat = Math.hypot(x, z) || 1;
  const ax = z / flat, az = -x / flat;
  const bx = -x * h / (flat * distance), by = flat / distance, bz = -z * h / (flat * distance);
  let lastX, lastY, lastZ, first = true, left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  function vertex(rx, ry, rz) {
    const sx = 320 + 320 * rx / rz, sy = horizon - 320 * ry / rz;
    if (first) { path.moveTo(sx, sy); first = false; } else path.lineTo(sx, sy);
    left = Math.min(left, sx); right = Math.max(right, sx);
    top = Math.min(top, sy); bottom = Math.max(bottom, sy);
  }
  for (let i = 0; i <= 64; i++) {
    const c = circle[i][0] * radius, s = circle[i][1] * radius;
    const px = x * near + ax * c + bx * s, py = h * near + by * s, pz = z * near + az * c + bz * s;
    if (i && (lastZ > clip) !== (pz > clip)) {
      const t = (clip - lastZ) / (pz - lastZ);
      vertex(lastX + (px - lastX) * t, lastY + (py - lastY) * t, clip);
    }
    if (pz >= clip) vertex(px, py, pz);
    lastX = px; lastY = py; lastZ = pz;
  }
  if (right <= 0 || bottom <= 0 || left >= 640 || top >= 400 || first) return null;
  path.closePath();
  return { path, x: Math.max(0, left), y: Math.max(0, top),
    width: Math.min(640, right) - Math.max(0, left), height: Math.min(400, bottom) - Math.max(0, top), distance };
}
const circle = Array.from({ length: 65 }, (_, i) => [Math.cos(i * Math.PI / 32), Math.sin(i * Math.PI / 32)]);

export function paintFilm(ctx, outline, view, moon, time) {
  const { x, y, width, height, path } = outline;
  ctx.save();
  ctx.clip(path);
  ctx.drawImage(view, 0, 0, 640, 400);
  if (!outline.inside) {
    const colors = moon ? ["#c0fff3", "#67afde", "#9782dc"] : ["#ffe7a8", "#ed905a", "#c994d6"];
    if (x > 0 && y > 0 && x + width < 640 && y + height < 400) {
      ctx.save();
      ctx.translate(x + width / 2, y + height / 2);
      ctx.scale(width / 2, height / 2);
      const sheen = ctx.createRadialGradient(-.08, -.12, .52, 0, 0, 1);
      sheen.addColorStop(0, "#ffffff00");
      sheen.addColorStop(.65, colors[2] + "0b");
      sheen.addColorStop(1, colors[0] + "52");
      ctx.fillStyle = sheen;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    const radius = Math.min(480, Math.max(width, height) / 2);
    const glint = ctx.createLinearGradient(x, y, x + Math.max(1, width), y + Math.max(1, height));
    glint.addColorStop(0, colors[0]); glint.addColorStop(.38 + .09 * Math.sin(time * .001), colors[1]);
    glint.addColorStop(.7, colors[2]); glint.addColorStop(1, colors[0]);
    ctx.strokeStyle = glint;
    ctx.globalAlpha = .22;
    ctx.lineWidth = Math.max(3, Math.min(24, radius * .19)); ctx.stroke(path);
    ctx.globalAlpha = .92;
    ctx.lineWidth = Math.max(1.8, Math.min(5, radius * .04)); ctx.stroke(path);
  }
  ctx.restore();
}
