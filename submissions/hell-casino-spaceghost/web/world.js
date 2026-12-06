import createDoom from "./doom/engine.js";
import { resources, popSound } from "./doom/resources.js";
import { deck, mapBytes } from "./map.js";

const ranks = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
];
const suits = ["♣", "♦", "♥", "♠"];
export function cardName(id) {
  return id === 255
    ? "Face down"
    : ranks[id % 13] + " " + suits[Math.floor(id / 13)];
}
const scale = deck.units,
  toRad = Math.PI / 180;
const marks = [
  ["holdTab", 101, 58],
  ["studTab", 102, 58],
  ["nextDoor", 201, 67],
  ["mirrorDoor", 202, 67],
  ["bell", 203, 60],
];
const bound = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function mapPosition(q) {
  const x = bound(Math.round(q.x * scale), -1168, 1168);
  const end = Math.abs(x) > 1020 ? 222 : Math.abs(x) > 886 ? 322 : 417;
  return { x, y: bound(Math.round(-q.z * scale), -end, end) };
}

export async function createWorld(canvas, interact) {
  const [doom, iwad] = await Promise.all([createDoom(), resources(mapBytes)]);
  const report = popSound(iwad);
  doom.FS.writeFile("/doom2.wad", new Uint8Array(iwad));
  doom._casino_boot();
  if (!doom._casino_tick()) throw Error("Doom did not enter MAP01");
  canvas.width = 320;
  canvas.height = 200;
  const surface = canvas.getContext("2d"),
    image = surface.createImageData(320, 200);
  const traced = document.getElementById("traced");
  let gpu = null,
    inMap = false,
    table = null,
    chair = null,
    seated = false,
    floor = null;
  let yaw = deck.spawn.yaw,
    position = { x: 0, y: -165 },
    eye = 41,
    last = 0,
    tickTime = 0;
  let frames = 0,
    firing = 0,
    bursts = 0,
    slotSerial = 0,
    pointer = null,
    dragged = false;
  const slots = new Map(),
    free = [];
  const pins = marks.map(([id, tag, h]) => ({
    el: document.getElementById(id),
    where: mapPosition(deck.anchors.get(tag)),
    h,
  }));
  function heading() {
    document.dispatchEvent(
      new CustomEvent("world:heading", { detail: { yaw, eye: true } }),
    );
  }
  function camera() {
    return {
      position: { x: position.x / 64, y: eye / 64, z: position.y / 64 },
      direction: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) },
      up: { x: 0, y: 1, z: 0 },
      fov: (2 * Math.atan(84 / 160)) / toRad,
    };
  }
  function rendererName() {
    const tracedView = !!gpu && !inMap;
    traced.hidden = !tracedView;
    canvas.dataset.renderer = tracedView
      ? "webgpu-doom-pathtracer"
      : "doom-software";
    canvas.dataset.level = "MAP01";
  }
  function classic() {
    const old = gpu;
    gpu = null;
    rendererName();
    old?.close();
  }
  // The CPU renderer is immediately playable while WebGPU compiles and submits a real first frame.
  if (
    navigator.gpu &&
    new URL(location.href).searchParams.get("renderer") !== "classic"
  ) {
    import("./doom/pathtracer.js")
      .then((m) => m.traceDeck(traced, iwad, camera(), classic))
      .then((r) => {
        if (r) {
          gpu = r;
          rendererName();
        }
      })
      .catch((error) =>
        console.warn("Using Doom software rendering:", error.message),
      );
  }
  function point(q, height) {
    const dx = q.x - position.x,
      dy = q.y - position.y,
      forward = dx * Math.sin(yaw) + dy * Math.cos(yaw);
    if (forward < 8) return null;
    return {
      x: 0.5 + (dx * Math.cos(yaw) - dy * Math.sin(yaw)) / (2 * forward),
      y: (84 - ((height - eye) * 160) / forward) / 200,
      depth: forward,
    };
  }
  function sync(detail) {
    floor = detail;
    if (detail.self && !seated)
      position = mapPosition(detail.project(detail.self, detail.self));
    for (const [id, slot] of slots) {
      if (detail.self && detail.people.has(id) && id !== detail.own) continue;
      doom._casino_peer(slot, 0, 0, 0, 0);
      slots.delete(id);
      free.push(slot);
    }
    if (detail.self)
      for (const [id, q] of detail.people) {
        if (id === detail.own || !Number.isFinite(q.x) || !Number.isFinite(q.y))
          continue;
        let slot = slots.get(id);
        if (slot === undefined) {
          if (!free.length && slotSerial >= 1024) continue;
          slot = free.length ? free.pop() : slotSerial++;
          slots.set(id, slot);
        }
        const loc = mapPosition(detail.project(q, detail.self));
        doom._casino_peer(slot, loc.x, loc.y, 1, id);
      }
    canvas.dataset.passengers = String(slots.size);
  }
  function setTable(t, lane, preview = null) {
    const next = t?.kind ?? preview;
    seated = next !== null;
    if (
      seated &&
      ((!table && chair === null) || next !== (table?.kind ?? chair))
    ) {
      const desk = mapPosition(deck.anchors.get(101 + next));
      position = { x: desk.x, y: desk.y - 145 };
      yaw = 0;
      heading();
      if (inMap) toggleMap();
    }
    table = t;
    chair = preview;
    doom._casino_table(t ? 2 + t.kind : seated ? 1 : 0);
    if (t) {
      [t.foe, t.board, t.mine].forEach((cards, row) =>
        cards.forEach((id, col) => doom._casino_card(row * 5 + col, id)),
      );
    }
  }
  function toggleMap() {
    if (seated && !inMap) return;
    inMap = !inMap;
    doom._casino_map(Number(inMap));
    rendererName();
  }
  function look(amount) {
    if (!seated && !inMap) {
      yaw += amount;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      heading();
    }
  }
  function playerAt(fraction) {
    if (!floor?.self) return;
    let best = 0.11,
      id;
    for (const [peer, q] of floor.people) {
      if (peer === floor.own || !Number.isFinite(q.x)) continue;
      const loc = mapPosition(floor.project(q, floor.self)),
        p = point(loc, 34);
      if (p && Math.abs(p.x - fraction) < best) {
        best = Math.abs(p.x - fraction);
        id = peer;
      }
    }
    return id;
  }
  canvas.addEventListener("pointerdown", (e) => {
    pointer = { x: e.clientX, id: e.pointerId };
    dragged = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (pointer?.id !== e.pointerId) return;
    const delta = e.clientX - pointer.x;
    if (Math.abs(delta) > 1) {
      dragged = true;
      look(delta * 0.008);
      pointer.x = e.clientX;
    }
  });
  canvas.addEventListener("lostpointercapture", () => {
    pointer = null;
  });
  canvas.addEventListener("click", (e) => {
    if (dragged || inMap) return;
    const b = canvas.getBoundingClientRect(),
      fx = (e.clientX - b.left) / b.width;
    if (table) {
      interact("lane", bound(Math.floor(fx * 3), 0, 2));
      return;
    }
    if (seated) return;
    const id = playerAt(fx);
    if (id !== undefined) interact("pop", id);
    else interact("fire");
  });
  document.addEventListener("keydown", (e) => {
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.repeat ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key.toLowerCase();
    if (k === "v") toggleMap();
    else if (k === "q" || k === "x") look(k === "q" ? -0.24 : 0.24);
  });
  document.getElementById("view").onclick = toggleMap;
  document.addEventListener("world:face", (e) => {
    yaw = e.detail;
    heading();
  });
  document.addEventListener("world:fire", () => {
    doom._casino_fire();
    report(0.18);
    canvas.dataset.shots = String(++firing);
  });
  function emitBurst(e) {
    if (seated) return;
    const to = mapPosition(e.to);
    doom._casino_burst(to.x, to.y);
    const slot = slots.get(e.actor);
    if (slot !== undefined) {
      doom._casino_peer_fire(slot);
      report(0.08);
    }
    canvas.dataset.bursts = String(++bursts);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) {
      last = 0;
      return;
    }
    tickTime += last ? Math.min(110, now - last) : 29;
    last = now;
    if (tickTime < 1000 / 35) return;
    eye = doom._casino_pose(position.x, position.y, 90 - yaw / toRad);
    while (tickTime >= 1000 / 35) {
      doom._casino_tick();
      tickTime -= 1000 / 35;
    }
    const masked = !!gpu && !inMap;
    if (masked) gpu.draw(camera());
    const off = doom._casino_frame(masked ? 1 : 0);
    image.data.set(doom.HEAPU8.subarray(off, off + image.data.length));
    surface.putImageData(image, 0, 0);
    frames++;
    if (frames === 1 || frames % 5 === 0) {
      canvas.dataset.frames = String(frames);
      canvas.dataset.passengerPixels = String(doom._casino_peer_pixels());
    }
    const occupied = [];
    for (const pin of pins) {
      const p = point(pin.where, pin.h);
      const visible =
        !seated &&
        !inMap &&
        p &&
        p.x > 0.09 &&
        p.x < 0.9 &&
        p.y > 0.12 &&
        p.y < 0.75 &&
        !occupied.some(
          (q) =>
            Math.abs(p.x - q.x) * canvas.clientWidth < 103 &&
            Math.abs(p.y - q.y) * canvas.clientHeight < 27,
        );
      pin.el.style.visibility = visible ? "visible" : "hidden";
      if (visible) {
        occupied.push(p);
        pin.el.style.left = p.x * 100 + "%";
        pin.el.style.top = p.y * 100 + "%";
      }
    }
  }
  rendererName();
  heading();
  requestAnimationFrame(frame);
  return { sync, setTable, emitBurst, clearPops() {} };
}
