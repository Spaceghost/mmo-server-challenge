// Surface light belongs to the canvas which last presented this instrument.
// A turn can release its meshes while another view is still drawing. Each
// subsequent pose reuses the same transferred buffer on the display thread.
const frames = new WeakMap();

export function receiveStand(canvas, frame) {
  if (frame.tile) return receiveTile(canvas,frame);
  let { kind, pose, vertices, room } = frame;
  const last = frames.get(canvas);
  if (last?.kind === kind) vertices ??= last.vertices;
  if (pose && vertices) frames.set(canvas, { kind, pose, vertices, room });
  else if (last?.kind === kind) frames.delete(canvas);
}

export function standFrame(canvas, kind) {
  const frame = frames.get(canvas);
  if (kind && frame?.kind === kind) return frame;
}

// Keep the static panels independent of a travelling bandstand or a
// room being drawn on another canvas. The array identity tells the
// floor when the visible light changed without polling the worker.
const panels = new WeakMap();

function receiveTile(canvas,{tile,pose,vertices,fitting}) {
  let set = panels.get(canvas);
  if (!set) panels.set(canvas,set={map:new Map()});
  if (vertices) set.map.set(tile,{pose,vertices,fitting});
  else set.map.delete(tile);
  set.tiles = [...set.map.values()];
  set.frame = null;
  if (!set.tiles.length) panels.delete(canvas);
}

export function deckFrame(canvas,kind) {
  const set = panels.get(canvas);
  const live = standFrame(canvas,kind);
  if (!set) return live;
  if (!set.frame || set.frame.live!==live)
    set.frame = {kind:"promenade",room:-2,panels:set.tiles,live};
  return set.frame;
}
