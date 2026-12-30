// Surface light belongs to the canvas which last presented this instrument.
// A turn can release its meshes while another view is still drawing. Each
// subsequent pose reuses the same transferred buffer on the display thread.
const frames = new WeakMap();

export function receiveStand(canvas, { kind, pose, vertices, room }) {
  const last = frames.get(canvas);
  if (last?.kind === kind) vertices ??= last.vertices;
  if (pose && vertices) frames.set(canvas, { kind, pose, vertices, room });
  else if (last?.kind === kind) frames.delete(canvas);
}

export function standFrame(canvas, kind) {
  const frame = frames.get(canvas);
  if (kind && frame?.kind === kind) return frame;
}
