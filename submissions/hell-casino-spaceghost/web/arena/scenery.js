// Curved painted vistas between the two open side aisles. The splat installation
// supplies the foreground architecture; the native renderer supplies the deck.
let plate;
export function prepareVistas() {
  if (!plate) {
    plate = new Image();
    plate.src = new URL("vistas.webp", import.meta.url);
  }
}
export function ringVistas() {
  const panel = document.createElement("canvas");
  panel.width = 640;
  panel.height = 400;
  const brush = panel.getContext("2d");
  let lastX, lastY, lastYaw, lastHorizon, lastEye, lastSite;
  return function draw(surface, p) {
    if (!plate?.complete || !plate.naturalWidth) return;
    const eye = p.flags & 2 ? 20 : p.flags & 4 ? 49 : 41;
    if (
      p.x !== lastX ||
      p.y !== lastY ||
      p.yaw !== lastYaw ||
      eye !== lastEye ||
      p.horizon !== lastHorizon ||
      p.site !== lastSite
    ) {
      lastX = p.x;
      lastY = p.y;
      lastYaw = p.yaw;
      lastEye = eye;
      lastHorizon = p.horizon;
      lastSite = p.site;
      const sn = Math.sin(p.yaw),
        cs = Math.cos(p.yaw),
        arc = (140 * Math.PI) / 180;
      const h = plate.height / 2,
        origin = p.site * h,
        horizon = 200 + p.horizon;
      brush.clearRect(0, 0, 640, 400);
      for (let col = 0; col < 640; col++) {
        const u = (col + 0.5 - 320) / 320,
          dx = sn + cs * u,
          dy = cs - sn * u;
        const dot = p.x * dx + p.y * dy,
          norm = 1 + u * u;
        const depth = (Math.sqrt(dot * dot + norm * (215 * 215 - p.x * p.x - p.y * p.y)) - dot) / norm;
        const x = p.x + depth * dx,
          y = p.y + depth * dy;
        const angle = y > 0 ? Math.atan2(x, y) : Math.atan2(-x, -y);
        if (Math.abs(angle) > arc / 2) continue;
        const sx = Math.min(plate.width - 1, Math.floor((angle / arc + 0.5) * plate.width));
        brush.drawImage(
          plate,
          sx,
          origin,
          1,
          h,
          col,
          horizon + ((eye - 139) * 320) / depth,
          1,
          (144 * 320) / depth,
        );
      }
    }
    surface.drawImage(panel, 0, 0);
  };
}
