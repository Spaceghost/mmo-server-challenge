import createDoom from "./doom/engine.js";
import { resources, coinSound } from "./doom/resources.js";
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
  return { x: Math.round(q.x * scale), y: Math.round(-q.z * scale) };
}

export async function createWorld(canvas, interact) {
  const [doom, iwad] = await Promise.all([createDoom(), resources(mapBytes)]);
  const report = coinSound();
  doom.FS.writeFile("/doom2.wad", new Uint8Array(iwad));
  doom._casino_boot();
  if (!doom._casino_tick()) throw Error("Doom did not enter MAP01");
  canvas.width = 640;
  canvas.height = 400;
  const surface = canvas.getContext("2d"),
    image = surface.createImageData(640, 400);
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
    localTips = 0,
    bursts = 0,
    slotSerial = 0,
    pointer = null,
    dragged = false;
  const slots = new Map(),
    free = [];
  const pins = marks.map(([id, tag, h]) => ({
    el: document.getElementById(id),
    where: mapPosition(deck.anchors.get(tag)),
    table: tag === 101 || tag === 102,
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
      fov: (2 * Math.atan(100 / 160)) / toRad,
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
    const fixtures = deck.map.things
      .filter((t) => t.type === 59 || t.type === 2028)
      .map((t) => {
        const sector = deck.sectorAt(t.x / scale, -t.y / scale);
        const height =
          t.type === 59 ? sector.ceilingHeight - 115 : sector.floorHeight + 46;
        return { x: t.x / 64, y: height / 64, z: t.y / 64 };
      });
    import("./doom/pathtracer.js")
      .then((m) => m.traceDeck(traced, iwad, camera(), classic, fixtures))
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
      y: (100 - ((height - eye) * 160) / forward) / 200,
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
  function aim(fraction = 0.5) {
    if (!floor?.self) return;
    let best = Infinity,
      id;
    function test(key, loc) {
      const distance = Math.hypot(loc.x - position.x, loc.y - position.y);
      if (distance > 315 || distance < 5) return;
      const screen = point(loc, 42);
      if (!screen || !deck.nav.visible(position, loc, false)) return;
      const miss = Math.abs(screen.x - fraction);
      if (miss > Math.min(0.26, 0.08 + 16 / distance)) return;
      const score = miss + distance * 0.00012;
      if (score < best) {
        best = score;
        id = key;
      }
    }
    for (const [key, q] of floor.people)
      if (key !== floor.own && Number.isFinite(q.x))
        test(key, mapPosition(floor.project(q, floor.self)));
    deck.staff.forEach((npc, i) => test(0xffff0000 + i, npc));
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
    interact("tip", aim(fx) ?? 0);
  });
  document.addEventListener("keydown", (e) => {
    if (
      document.getElementById("voyage").hidden ||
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
  function emitBurst(e) {
    if (seated) return;
    const from = mapPosition(e.from),
      to = mapPosition(e.to),
      local = e.actor === floor?.own;
    doom._casino_toss(
      from.x,
      from.y,
      to.x,
      to.y,
      Number(local),
      Number(!!e.ground),
    );
    if (local) canvas.dataset.tips = String(++localTips);
    canvas.dataset.coins = String(++bursts);
    report(local ? 0.075 : 0.035);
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
        p.depth < 980 &&
        deck.nav.visible(
          position,
          { x: pin.where.x, y: pin.where.y - (pin.table ? 132 : 0) },
          false,
        ) &&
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
  return { sync, setTable, aim, emitBurst, clearPops() {} };
}
