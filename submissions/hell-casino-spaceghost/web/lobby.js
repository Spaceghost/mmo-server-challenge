const floor = document.querySelector("#floor"),
  ctx = floor.getContext("2d");
const status = document.querySelector("#floorStatus");
const config = await fetch(new URL("deployment.json", import.meta.url), {
  cache: "no-cache",
})
  .then((r) => r.json())
  .catch(() => ({ location: "core" }));
export const separate = config.location === "webrtc";
const room = new URLSearchParams(location.search).get("room") || "lobby";
const roomKey = /^[a-z0-9-]{1,32}$/.test(room) ? room : "lobby";
const keys = new Set(),
  people = new Map();
let own = 0,
  x = 5000,
  y = 5000,
  cart,
  moveCore,
  active = false,
  generation = 0,
  connection,
  channel,
  retry,
  sequence = 0,
  lastTick,
  lastInput = 0;
let target = null,
  reached = -1,
  autoDir = [0, 0];
const directions = () =>
  target !== null
    ? autoDir
    : [
        Number(keys.has("d")) - Number(keys.has("a")),
        Number(keys.has("s")) - Number(keys.has("w")),
      ];
function sendDirection() {
  if (!active) return;
  const [dx, dy] = directions();
  if (!separate) {
    moveCore(dx, dy);
    return;
  }
  if (channel?.readyState !== "open" || channel.bufferedAmount > 1024) return;
  const data = new DataView(new ArrayBuffer(4));
  data.setUint16(0, ++sequence, true);
  data.setInt8(2, dx);
  data.setInt8(3, dy);
  channel.send(data.buffer);
  lastInput = performance.now();
}
setInterval(() => {
  if (
    separate &&
    (keys.size || target !== null) &&
    performance.now() - lastInput >= 110
  )
    sendDirection();
}, 100);
function key(name, down) {
  if (!active || keys.has(name) === down) return;
  target = null;
  if (down) keys.add(name);
  else keys.delete(name);
  sendDirection();
}
const bindings = {
  w: "w",
  a: "a",
  s: "s",
  d: "d",
  arrowup: "w",
  arrowleft: "a",
  arrowdown: "s",
  arrowright: "d",
};
window.addEventListener("keydown", (e) => {
  const k = bindings[e.key.toLowerCase()];
  if (
    k &&
    !e.repeat &&
    !["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)
  ) {
    e.preventDefault();
    key(k, true);
  }
});
window.addEventListener("keyup", (e) => {
  const k = bindings[e.key.toLowerCase()];
  if (k) key(k, false);
});
window.addEventListener("blur", () => {
  keys.clear();
  target = null;
  sendDirection();
});
for (const button of document.querySelectorAll("#pad button")) {
  button.addEventListener("pointerdown", (e) => {
    button.setPointerCapture(e.pointerId);
    key(button.dataset.key, true);
  });
  button.addEventListener("lostpointercapture", () =>
    key(button.dataset.key, false),
  );
}
function hostForRoom() {
  const endpoints = config.gateways || [];
  if (!endpoints.length) throw Error("No location gateway");
  let hash = 2166136261;
  for (const c of roomKey) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return new URL(
    "offer?room=" + encodeURIComponent(roomKey),
    endpoints[(hash >>> 0) % endpoints.length],
  );
}
async function connectLocation(run) {
  if (!active || generation !== run) return;
  status.textContent = "Connecting lobby";
  let pc;
  function again() {
    if (generation !== run || !active || (pc && connection !== pc)) return;
    connection = null;
    channel = null;
    people.clear();
    draw();
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.close();
    }
    status.textContent = "Lobby reconnecting";
    clearTimeout(retry);
    retry = setTimeout(() => connectLocation(run), 2500);
  }
  try {
    pc = new RTCPeerConnection({ iceServers: config.iceServers || [] });
    connection = pc;
    const dc = pc.createDataChannel("lobby-v1", {
      ordered: false,
      maxRetransmits: 0,
    });
    channel = dc;
    lastTick = undefined;
    let ready = false;
    const timeout = setTimeout(() => {
      if (!ready) again();
    }, 10000);
    dc.onopen = () => {
      ready = true;
      clearTimeout(timeout);
      status.textContent = "Lobby online";
      sendDirection();
    };
    dc.onclose = () => {
      clearTimeout(timeout);
      again();
    };
    pc.onconnectionstatechange = () => {
      if (
        pc.connectionState === "failed" ||
        pc.connectionState === "disconnected"
      )
        again();
    };
    dc.binaryType = "arraybuffer";
    dc.onmessage = (e) => {
      if (
        generation !== run ||
        dc !== channel ||
        !(e.data instanceof ArrayBuffer) ||
        e.data.byteLength < 5
      )
        return;
      const d = new DataView(e.data),
        tick = d.getUint32(0, true),
        n = d.getUint8(4);
      if (
        n > 32 ||
        d.byteLength !== 5 + n * 8 ||
        (lastTick !== undefined && ((tick - lastTick) | 0) <= 0)
      )
        return;
      lastTick = tick;
      people.clear();
      for (let i = 0; i < n; i++) {
        const offset = 5 + 8 * i,
          id = d.getUint32(offset, true);
        people.set(id, {
          x: d.getUint16(offset + 4, true),
          y: d.getUint16(offset + 6, true),
        });
      }
      draw();
    };
    await pc.setLocalDescription(await pc.createOffer());
    if (pc.iceGatheringState !== "complete") {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("ICE timeout")), 3500);
        const done = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            pc.removeEventListener("icegatheringstatechange", done);
            resolve();
          }
        };
        pc.addEventListener("icegatheringstatechange", done);
        done();
      });
    }
    const res = await fetch(hostForRoom(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pc.localDescription),
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw Error("Offer failed");
    const answer = await res.json();
    if (connection !== pc || generation !== run) return;
    own = answer.id;
    await pc.setRemoteDescription(answer.answer);
  } catch {
    again();
  }
}
export function openFloor(id, px, py, move) {
  closeFloor();
  active = true;
  moveCore = move;
  own = id;
  x = px;
  y = py;
  if (separate) connectLocation(generation);
  else status.textContent = "Challenge world";
  draw();
}
export function closeFloor() {
  active = false;
  generation++;
  clearTimeout(retry);
  keys.clear();
  people.clear();
  cart = undefined;
  target = null;
  reached = -1;
  const pc = connection;
  connection = null;
  channel = null;
  if (pc) pc.close();
  status.textContent = "Waiting";
  draw();
}
export function coreFloor(op, b) {
  if (separate || !active) return;
  if (op === 0x87) {
    x = b.getFloat32(8, true);
    y = b.getFloat32(12, true);
  }
  if (op === 0x86)
    cart = { x: b.getFloat32(4, true), y: b.getFloat32(8, true) };
  if (op === 0x84) {
    const id = b.getUint32(0, true);
    const n = b.getUint8(4);
    const name = new TextDecoder().decode(
      new Uint8Array(b.buffer, b.byteOffset + 5, n),
    );
    people.set(id, { ...people.get(id), name });
  }
  if (op === 0x83) {
    for (let i = 0; i < b.getUint16(4, true); i++)
      people.delete(b.getUint32(6 + 4 * i, true));
  }
  if (op === 0x82) {
    for (let i = 0; i < b.getUint16(4, true); i++) {
      const k = 6 + 13 * i;
      const id = b.getUint32(k, true);
      people.set(id, {
        ...people.get(id),
        x: b.getFloat32(k + 4, true),
        y: b.getFloat32(k + 8, true),
      });
    }
  }
  if (op === 0x87) draw();
}
const tableNames = ["Hold’em Keep", "Five-Card Front"];
function position() {
  return separate ? people.get(own) : active ? { x, y } : null;
}
function tablesAt(p) {
  if (separate)
    return [
      { x: 322, y: 240 },
      { x: 638, y: 240 },
    ];
  const cx = Math.floor(p.x / 400) * 400 + 200,
    cy = Math.floor(p.y / 400) * 400 + 200;
  return [
    { x: cx - 56, y: cy },
    { x: cx + 56, y: cy },
  ];
}
function emitReach(id) {
  if (reached !== id) {
    reached = id;
    document.dispatchEvent(new CustomEvent("floorreach", { detail: id }));
  }
}
export function walkTo(kind) {
  if (!active) return;
  keys.clear();
  target = kind;
  autoDir = [0, 0];
  navigate();
}
function navigate() {
  const self = position();
  if (!self) {
    emitReach(-1);
    return;
  }
  const desks = tablesAt(self),
    limit = separate ? 32 : 23;
  const near = desks.findIndex(
    (q) => Math.hypot(q.x - self.x, q.y - self.y) <= limit,
  );
  emitReach(near);
  if (target === null) return;
  if (near === target) {
    target = null;
    autoDir = [0, 0];
    sendDirection();
    return;
  }
  const dx = desks[target].x - self.x,
    dy = desks[target].y - self.y;
  const next = [
    Math.abs(dx) > 6 ? Math.sign(dx) : 0,
    Math.abs(dy) > 6 ? Math.sign(dy) : 0,
  ];
  if (next[0] !== autoDir[0] || next[1] !== autoDir[1]) {
    autoDir = next;
    sendDirection();
  }
}
function draw() {
  const w = floor.width,
    h = floor.height;
  ctx.fillStyle = "#cfb68b";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#bda175";
  ctx.lineWidth = 1;
  for (let i = -h; i < w; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
  }
  const p = position() || { x: 200, y: 200 };
  const map = (q) =>
    separate
      ? [(q.x * w) / 960, (q.y * h) / 520]
      : [w / 2 + (q.x - p.x) * 2.7, h / 2 + (q.y - p.y) * 2.7];
  for (const [i, q] of tablesAt(p).entries()) {
    const [a, b] = map(q);
    ctx.fillStyle = i ? "#573331" : "#234c42";
    ctx.beginPath();
    ctx.roundRect(a - 62, b - 21, 124, 42, 20);
    ctx.fill();
    ctx.fillStyle = "#f7e7bd";
    ctx.font = "bold 15px Georgia";
    ctx.textAlign = "center";
    ctx.fillText(tableNames[i], a, b + 5);
  }
  function pawn(q, self, label) {
    const [a, b] = map(q);
    if (a < 0 || b < 0 || a > w || b > h) return;
    ctx.fillStyle = self ? "#9e2928" : "#244e69";
    ctx.beginPath();
    ctx.arc(a, b, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff0ce";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#31251e";
    ctx.font = "bold 13px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(label, a, b - 13);
  }
  if (active) {
    for (const [id, q] of people)
      if (Number.isFinite(q.x))
        pawn(q, id === own, id === own ? "You" : q.name || "Guest " + id);
    if (!separate) pawn(p, true, "You");
  }
  const count = people.size + (active && !separate ? 1 : 0);
  const occupancy = document.querySelector("#guests");
  if (occupancy) occupancy.textContent = count + " on this floor";
  if (active) navigate();
}
floor.addEventListener("click", (e) => {
  const p = position();
  if (!p) return;
  const box = floor.getBoundingClientRect();
  const cx = ((e.clientX - box.left) * floor.width) / box.width,
    cy = ((e.clientY - box.top) * floor.height) / box.height;
  for (const [i, q] of tablesAt(p).entries()) {
    const ax = separate
        ? (q.x * floor.width) / 960
        : floor.width / 2 + (q.x - p.x) * 2.7,
      ay = separate
        ? (q.y * floor.height) / 520
        : floor.height / 2 + (q.y - p.y) * 2.7;
    if (Math.abs(cx - ax) < 72 && Math.abs(cy - ay) < 38) {
      walkTo(i);
      document.dispatchEvent(new CustomEvent("floortarget", { detail: i }));
      return;
    }
  }
});
draw();
