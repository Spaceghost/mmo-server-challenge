// Reuse a renderer slot until LEAVE. A peer can cross a 400-unit salon
// boundary without moving on the wire when the viewer changes salons.
export function createCrowd(doom, mapPosition) {
  const capacity = doom._casino_capacity();
  const active = new Map(), free = [], passengers = [];
  let serial = 0, originX, originY;
  const present = (q) => Number.isFinite(q?.x) && Number.isFinite(q.y);

  function sync({ people, own, self, origin, project }) {
    passengers.length = 0;
    for (const [id, actor] of active) {
      if (self && id !== own && present(people.get(id))) continue;
      doom._casino_peer(actor.slot, 0, 0, 0, 0);
      active.delete(id);
      free.push(actor.slot);
    }
    if (!self) return;
    const rebase = !origin || origin.x !== originX || origin.y !== originY;
    originX = origin?.x;
    originY = origin?.y;
    for (const [id, q] of people) {
      if (id === own || !present(q)) continue;
      let actor = active.get(id);
      if (!actor) {
        if (!free.length && serial >= capacity) continue;
        actor = { id, slot: free.length ? free.pop() : serial++ };
        active.set(id, actor);
      }
      passengers.push(actor);
      // Far peers can be stationary across several near-field updates.
      // Send one final unchanged position so the run animation settles.
      if (rebase || q.x !== actor.netX || q.y !== actor.netY) {
        const { x, y } = mapPosition(project(q, self));
        actor.netX = q.x;
        actor.netY = q.y;
        if (x !== actor.x || y !== actor.y) {
          actor.moving = actor.x !== undefined;
          actor.x = x;
          actor.y = y;
          doom._casino_peer(actor.slot, x, y, 1, id);
          continue;
        }
      }
      if (actor.moving) {
        doom._casino_peer(actor.slot, actor.x, actor.y, 1, id);
        actor.moving = false;
      }
    }
  }
  return { sync, passengers };
}
