import { deck } from "./map.js";
import {
  address,
  describe,
  doors,
  numberOf,
  routeFromURL,
  MAX_ROOM,
} from "./rooms.js";
const status = document.querySelector("#floorStatus");
const popButton = document.querySelector("#pop");
const popStatus = document.querySelector("#popStatus");
const config = await fetch(new URL("deployment.json", import.meta.url), {
  cache: "no-cache",
})
  .then((r) => r.json())
  .catch(() => ({ location: "core" }));
export const separate = config.location === "webrtc";
let route = routeFromURL();
let startRoute = /^salon-[1-9][0-9]*$/.test(
  new URLSearchParams(location.search).get("room") || "",
)
  ? numberOf(route.key)
  : null;
let roomNumber = 1n;
let roomInfo = describe(roomNumber);
let routeSeconds = null;
const emit = (name, detail) =>
  document.dispatchEvent(new CustomEvent(name, { detail }));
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
let popCore,
  seated = false,
  seatVersion = 0,
  nextPop = 0;
function sendSeat() {
  if (channel?.readyState !== "open" || channel.bufferedAmount > 1024) return;
  const data = new DataView(new ArrayBuffer(6));
  data.setUint8(0, 2);
  data.setUint32(1, seatVersion, true);
  data.setUint8(5, Number(seated));
  channel.send(data.buffer);
}
export function setSeated(value) {
  if (seated !== value) {
    seated = value;
    seatVersion++;
    if (seated) {
      target = null;
      keys.clear();
      sendDirection();
      emit("world:clearPops");
      popStatus.textContent = "";
    }
    if (separate) sendSeat();
  }
  popButton.disabled =
    !active || seated || (separate && channel?.readyState !== "open");
}
// The channel is unordered and lossy. Repeating the versioned status heals a lost transition.
if (separate) setInterval(sendSeat, 1000);
let yaw = 0,
  eyeView = false;
document.addEventListener("world:heading", (e) => {
  yaw = e.detail.yaw;
  eyeView = e.detail.eye;
  if (active && keys.size) sendDirection();
});
function directions() {
  if (target !== null) return autoDir;
  const x = Number(keys.has("d")) - Number(keys.has("a")),
    z = Number(keys.has("s")) - Number(keys.has("w"));
  if (!eyeView || (!x && !z)) return [x, z];
  let dx = x * Math.cos(yaw) - z * Math.sin(yaw),
    dy = x * Math.sin(yaw) + z * Math.cos(yaw);
  dx /= separate ? 0.04 : 6.32 / 56;
  dy /= separate ? 0.032 : 0.044;
  const n = Math.hypot(dx, dy);
  return separate ? [Math.round(dx / n), Math.round(dy / n)] : [dx / n, dy / n];
}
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
  if (!active || seated || keys.has(name) === down) return;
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
  if (
    document.querySelector("dialog[open]") ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey
  )
    return;
  if (
    (e.key.toLowerCase() === "f" ||
      (e.code === "Space" && e.target.tagName !== "BUTTON")) &&
    !e.repeat &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) &&
    active &&
    !seated
  ) {
    e.preventDefault();
    tryPop();
    return;
  }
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
function gatewayOrder() {
  const endpoints = config.gateways || [];
  if (!endpoints.length) throw Error("No location gateway");
  let hash = 2166136261;
  for (const c of route.key) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  const first = route.gateway ?? (hash >>> 0) % endpoints.length;
  if (!endpoints[first]) throw Error("Unknown room gateway");
  return Array.from(
    { length: route.deck ? 1 : endpoints.length },
    (_, i) => (first + i) % endpoints.length,
  );
}
async function requestOffer(pc) {
  for (const index of gatewayOrder()) {
    const url = new URL(
      "offer",
      new URL(config.gateways[index], location.href),
    );
    url.searchParams.set("room", route.key);
    if (route.deck) url.searchParams.set("deck", route.deck);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pc.localDescription),
      signal: AbortSignal.timeout(6500),
    });
    if (res.status === 503) continue;
    if (res.status === 409) throw Error("Annex full");
    if (!res.ok) throw Error("Offer failed");
    return [await res.json(), index];
  }
  throw Error("Gateway busy");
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
    setSeated(seated);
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
      sendSeat();
      setSeated(seated);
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
      const d = new DataView(e.data);
      if (d.byteLength === 9 && d.getUint8(0) === 0xf1) {
        showPop(d.getUint32(1, true), d.getUint32(5, true));
        return;
      }
      const tick = d.getUint32(0, true),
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
    const [answer, gateway] = await requestOffer(pc);
    if (connection !== pc || generation !== run) return;
    own = answer.id;
    route.deck = answer.deck || 1;
    route.gateway = gateway;
    writeAddress();
    await pc.setRemoteDescription(answer.answer);
  } catch (error) {
    again();
    if (generation === run && error.message === "Annex full") {
      clearTimeout(retry);
      status.textContent = "Annex full";
      emit("floorfull");
    }
  }
}
export function openFloor(id, px, py, move, pop) {
  closeFloor();
  active = true;
  moveCore = move;
  popCore = pop;
  setSeated(false);
  own = id;
  x = px;
  y = py;
  if (separate) connectLocation(generation);
  else {
    status.textContent = "Challenge world";
    if (startRoute !== null && startRoute <= 625n) travel(startRoute);
    startRoute = null;
  }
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
  emit("world:clearPops");
  popStatus.textContent = "";
  nextPop = 0;
  setSeated(false);
  if (pc) pc.close();
  status.textContent = "Waiting";
  draw();
}
export function coreFloor(op, b) {
  if (separate || !active) return;
  if (op === 0xa5 && b.byteLength === 12) {
    showPop(b.getUint32(0, true), b.getUint32(4, true));
    return;
  }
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

function position() {
  return separate ? people.get(own) : active ? { x, y } : null;
}
function center(p) {
  if (separate) return { x: 480, y: 240 };
  return {
    x: Math.min(24, Math.max(0, Math.floor(p.x / 400))) * 400 + 200,
    y: Math.min(24, Math.max(0, Math.floor(p.y / 400))) * 400 + 200,
  };
}
function project(q, self = position()) {
  const c = center(self || { x: 200, y: 200 });
  const x = (q.x - c.x) * (separate ? 0.04 : 6.32 / 56);
  return {
    x,
    z:
      (q.y - c.y) * (separate ? 0.032 : 0.044) +
      deck.spawn.z * Math.max(0, 1 - Math.abs(x) / 6.32),
  };
}
export function tryPop(id) {
  if (!active || seated || performance.now() < nextPop) return;
  const self = position();
  if (!self) return;
  if (id === undefined) {
    let nearest = 150 * 150;
    for (const [peer, q] of people) {
      const distance = (q.x - self.x) ** 2 + (q.y - self.y) ** 2;
      if (peer !== own && distance <= nearest) {
        nearest = distance;
        id = peer;
      }
    }
  }
  const other = people.get(id);
  if (other && Math.hypot(other.x - self.x, other.y - self.y) > 150) return;
  if (!popCore(separate ? 0 : (id ?? 0))) return;
  nextPop = performance.now() + 1050;
  emit("world:fire");
  if (!other) {
    const from = project(self);
    emit("world:pop", {
      from,
      to: { x: from.x + Math.sin(yaw) * 2, z: from.z - Math.cos(yaw) * 2 },
    });
    popStatus.textContent = "Confetti drifts over the deck.";
    return;
  }
  if (separate) {
    if (channel?.readyState !== "open" || channel.bufferedAmount > 1024) return;
    const data = new DataView(new ArrayBuffer(5));
    data.setUint8(0, 1);
    data.setUint32(1, id, true);
    channel.send(data.buffer);
  }
}
popButton.onclick = () => tryPop();
function showPop(actor, hit) {
  if (!active || seated || (actor !== own && hit !== own)) return;
  const otherID = actor === own ? hit : actor;
  const label = people.get(otherID)?.name || "Guest " + otherID;
  popStatus.textContent =
    actor === own
      ? "You popped confetti at " + label + "."
      : label + " showered you with confetti!";
  const from = actor === own ? position() : people.get(actor);
  const to = hit === own ? position() : people.get(hit);
  if (!from || !to) return;
  emit("world:pop", { actor, from: project(from), to: project(to) });
}
function tablesAt(p) {
  const c = center(p),
    offset = separate ? 158 : 56;
  return [
    { x: c.x - offset, y: c.y },
    { x: c.x + offset, y: c.y },
  ];
}
function emitReach(id) {
  if (reached !== id) {
    reached = id;
    document.dispatchEvent(new CustomEvent("floorreach", { detail: id }));
  }
}
export function walkTo(kind) {
  const p = position();
  if (!active || seated || !p) return;
  const desk = tablesAt(p)[kind];
  const from = project(p, p),
    to = project(desk, p);
  emit("world:face", Math.atan2(to.x - from.x, from.z - to.z));
  keys.clear();
  target = { x: desk.x, y: desk.y + (separate ? 25 : 16), kind };
  autoDir = [0, 0];
  navigate();
}
export function walkOnDeck(x, z) {
  const p = position();
  if (!active || seated || !p) return;
  const c = center(p);
  keys.clear();
  target = {
    x: c.x + x / (separate ? 0.04 : 6.32 / 56),
    y:
      c.y +
      (z - deck.spawn.z * Math.max(0, 1 - Math.abs(x) / 6.32)) /
        (separate ? 0.032 : 0.044),
  };
  autoDir = [0, 0];
  navigate();
}
export function destinations() {
  return doors(roomNumber, !separate);
}
export function currentRoom() {
  return roomInfo;
}
export function roomLimit() {
  return separate ? MAX_ROOM : 625n;
}
function writeAddress() {
  const url = new URL(location.href);
  url.searchParams.set("room", separate ? route.key : address(roomNumber));
  if (separate && route.deck) url.searchParams.set("deck", route.deck);
  else url.searchParams.delete("deck");
  if (separate && config.gateways?.length > 1 && route.gateway !== null)
    url.searchParams.set("gate", route.gateway);
  else url.searchParams.delete("gate");
  history.replaceState(null, "", url);
}
export function travel(number, freeAnnex = false) {
  if (!active || seated || number < 1n || number > roomLimit()) return;
  if (!separate) {
    const n = Number(number) - 1;
    target = {
      x: (n % 25) * 400 + 200,
      y: Math.floor(n / 25) * 400 + 200,
      room: number,
    };
    keys.clear();
    autoDir = [0, 0];
    navigate();
    return;
  }
  if (
    !freeAnnex &&
    number === numberOf(route.key) &&
    route.key === address(number) &&
    channel?.readyState === "open"
  )
    return;
  generation++;
  clearTimeout(retry);
  const old = connection;
  connection = null;
  channel = null;
  if (old) old.close();
  keys.clear();
  people.clear();
  own = 0;
  target = null;
  autoDir = [0, 0];
  emitReach(-1);
  route = {
    key: freeAnnex ? route.key : address(number),
    deck: 0,
    gateway: null,
  };
  setSeated(seated);
  draw();
  connectLocation(generation);
}
function navigate() {
  const self = position();
  if (!self) {
    emitReach(-1);
    return;
  }
  const desks = tablesAt(self);
  const near = desks.findIndex(
    (q) => Math.hypot(q.x - self.x, q.y - self.y) <= (separate ? 32 : 23),
  );
  emitReach(near);
  if (!target) {
    routeSeconds = null;
    return;
  }
  const dx = target.x - self.x,
    dy = target.y - self.y;
  const distance = Math.hypot(dx, dy);
  routeSeconds = target.room ? Math.ceil(distance / 100) : null;
  if (
    (target.kind !== undefined && target.kind === near) ||
    distance <= (separate ? 10 : 5)
  ) {
    target = null;
    routeSeconds = null;
    autoDir = [0, 0];
    sendDirection();
    return;
  }
  const next = separate
    ? [
        Math.abs(dx) > 6 ? Math.sign(dx) : 0,
        Math.abs(dy) > 6 ? Math.sign(dy) : 0,
      ]
    : [
        Math.round((dx / distance) * 128) / 128,
        Math.round((dy / distance) * 128) / 128,
      ];
  if (next[0] !== autoDir[0] || next[1] !== autoDir[1]) {
    autoDir = next;
    sendDirection();
  }
}
function draw() {
  const self = position();
  const c = center(self || { x: 200, y: 200 });
  const next = separate
    ? numberOf(route.key)
    : BigInt((c.x - 200) / 400 + (25 * (c.y - 200)) / 400 + 1);
  if (
    next !== roomNumber ||
    roomInfo.annex !== (route.deck || 1) ||
    (separate && roomInfo.key !== route.key) ||
    !roomInfo.key
  ) {
    roomNumber = next;
    roomInfo = {
      ...describe(next),
      key: separate ? route.key : address(next),
      annex: separate ? route.deck || 1 : 1,
    };
    if (!separate && active && self) writeAddress();
    emit("floorroom", roomInfo);
  }
  if (active) navigate();
  const count = people.size + (active && !separate ? 1 : 0);
  const guests = document.getElementById("guests");
  const label = count + (count === 1 ? " guest" : " guests");
  if (guests.textContent !== label) guests.textContent = label;
  const progress = document.getElementById("passage");
  progress.textContent =
    routeSeconds === null
      ? ""
      : "Walking to room " + target?.room + " · " + routeSeconds + " s";
  emit("world:floor", {
    own,
    people,
    self,
    project,
    room: roomInfo,
    active,
    cart: cart && self ? project(cart, self) : null,
  });
}
