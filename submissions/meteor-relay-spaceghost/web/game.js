const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const form = document.querySelector("form");
const nameInput = document.querySelector("#name");
const status = document.querySelector("#status");
const scanButton = document.querySelector("#scan");
const salvage = document.querySelector("#salvage");
const keys = new Set();
const nearby = new Map();
const collected = new Set();
const fragmentNames = ["Iron", "Nickel", "Olivine", "Iridium", "Pallasite", "Star glass"];
let ws;
let pending = new Uint8Array();
let online = false;
let seq = 0;
let x = 5000;
let y = 5000;
let impact;
let lastScan = -Infinity;

function send(op, size, write) {
  if (ws?.readyState !== WebSocket.OPEN) return;
  const frame = new DataView(new ArrayBuffer(size + 3));
  frame.setUint16(0, size + 1, true);
  frame.setUint8(2, op);
  write(frame, 3);
  ws.send(frame.buffer);
}

function processFrame(op, body) {
  const u32 = (i) => body.getUint32(i, true);
  const f32 = (i) => body.getFloat32(i, true);
  switch (op) {
    case 0x81:
      [x, y] = [f32(8), f32(12)];
      online = true;
      scanButton.disabled = false;
      status.textContent = "Connected";
      canvas.focus();
      break;
    case 0x82:
      for (let i = 0; i < body.getUint16(4, true); i++) {
        const offset = 6 + 13 * i;
        const peer = nearby.get(u32(offset));
        if (peer) [peer.x, peer.y] = [f32(offset + 4), f32(offset + 8)];
      }
      break;
    case 0x83:
      for (let i = 0; i < body.getUint16(4, true); i++) nearby.delete(u32(6 + 4 * i));
      break;
    case 0x84: {
      const bytes = new Uint8Array(body.buffer, body.byteOffset + 5, body.getUint8(4));
      nearby.set(u32(0), { name: new TextDecoder().decode(bytes) });
      break;
    }
    case 0x85: {
      const outcome = body.getUint16(4, true);
      collected.add(outcome);
      salvage.textContent = `${fragmentNames[outcome]} recovered · score ${body.getBigUint64(6, true)} · collection ${collected.size}/6`;
      break;
    }
    case 0x86:
      impact = { x: f32(4), y: f32(8), radius: f32(12) };
      break;
    case 0x87:
      [x, y] = [f32(8), f32(12)];
      break;
    case 0x88:
      if (body.getUint8(0) === 3) salvage.textContent = "Scanner recharging";
      break;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (ws && ws.readyState < WebSocket.CLOSING) return;
  nearby.clear();
  collected.clear();
  impact = undefined;
  pending = new Uint8Array();
  lastScan = -Infinity;
  seq = 0;
  salvage.textContent = "Salvage score 0 · collection 0/6";
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${scheme}://${location.host}/ws`);
  ws.binaryType = "arraybuffer";
  status.textContent = "Connecting";
  ws.addEventListener("open", () => {
    const name = new TextEncoder().encode(nameInput.value.replace(/[^a-zA-Z0-9 _.-]/g, "").slice(0, 16));
    send(1, name.length + 1, (body, i) => {
      body.setUint8(i, name.length);
      new Uint8Array(body.buffer, i + 1).set(name);
    });
  });
  ws.addEventListener("message", ({ data }) => {
    const bytes = new Uint8Array(pending.length + data.byteLength);
    bytes.set(pending);
    bytes.set(new Uint8Array(data), pending.length);
    const stream = new DataView(bytes.buffer);
    let i = 0;
    while (i + 3 <= bytes.length) {
      const size = stream.getUint16(i, true);
      if (!size) { ws.close(); return; }
      if (i + size + 2 > bytes.length) break;
      processFrame(stream.getUint8(i + 2), new DataView(bytes.buffer, i + 3, size - 1));
      i += size + 2;
    }
    pending = bytes.slice(i);
  });
  ws.addEventListener("close", () => {
    online = false;
    scanButton.disabled = true;
    keys.clear();
    status.textContent = "Disconnected";
  });
});

function movement() {
  if (!online) return;
  const dir = (a, b) => Number(keys.has(a) || keys.has(b));
  const dx = dir("d", "arrowright") - dir("a", "arrowleft");
  const dy = dir("s", "arrowdown") - dir("w", "arrowup");
  send(2, 12, (body, i) => {
    body.setUint32(i, ++seq, true);
    body.setFloat32(i + 4, dx, true);
    body.setFloat32(i + 8, dy, true);
  });
}

function scan() {
  const now = performance.now();
  if (!online || now - lastScan < 1050) return;
  lastScan = now;
  send(3, 4, (body, i) => body.setUint32(i, ++seq, true));
}

function onKey(event, down) {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;
  const key = event.key.toLowerCase();
  if (key === " ") {
    event.preventDefault();
    if (down && !event.repeat) scan();
  } else if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
    event.preventDefault();
    if (down === keys.has(key)) return;
    if (down) keys.add(key);
    else keys.delete(key);
    movement();
  }
}

addEventListener("keydown", (event) => onKey(event, true));
addEventListener("keyup", (event) => onKey(event, false));
addEventListener("blur", () => { keys.clear(); movement(); });
scanButton.addEventListener("click", scan);

function render() {
  const w = canvas.width, h = canvas.height;
  const scale = 1.25, cx = w / 2, cy = h / 2;
  const sx = (px) => cx + (px - x) * scale;
  const sy = (py) => cy + (py - y) * scale;
  ctx.fillStyle = "#03080e";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#101e29";
  ctx.fillRect(sx(0), sy(0), 10000 * scale, 10000 * scale);
  ctx.strokeStyle = "#213847";
  ctx.beginPath();
  for (let px = Math.max(0, Math.floor((x - cx / scale) / 50) * 50); px <= Math.min(10000, x + cx / scale); px += 50) {
    ctx.moveTo(sx(px), Math.max(0, sy(0)));
    ctx.lineTo(sx(px), Math.min(h, sy(10000)));
  }
  for (let py = Math.max(0, Math.floor((y - cy / scale) / 50) * 50); py <= Math.min(10000, y + cy / scale); py += 50) {
    ctx.moveTo(Math.max(0, sx(0)), sy(py));
    ctx.lineTo(Math.min(w, sx(10000)), sy(py));
  }
  ctx.stroke();
  if (impact) {
    ctx.beginPath();
    ctx.arc(sx(impact.x), sy(impact.y), impact.radius * scale, 0, 2 * Math.PI);
    ctx.fillStyle = "#ff993c22";
    ctx.fill();
    ctx.strokeStyle = "#f7a254";
    ctx.stroke();
    ctx.fillStyle = "#ffb874";
    const px = Math.max(28, Math.min(w - 28, sx(impact.x)));
    const py = Math.max(24, Math.min(h - 24, sy(impact.y)));
    ctx.fillRect(px - 4, py - 4, 8, 8);
    ctx.textAlign = px > w / 2 ? "right" : "left";
    ctx.fillText(`Impact · ${Math.round(Math.hypot(x - impact.x, y - impact.y))} m`, px, py - 8);
  }
  ctx.font = "13px system-ui";
  ctx.textAlign = "center";
  for (const peer of nearby.values()) {
    if (peer.x === undefined) continue;
    ctx.fillStyle = "#a5bafb";
    ctx.fillRect(sx(peer.x) - 3, sy(peer.y) - 3, 6, 6);
    ctx.fillText(peer.name, sx(peer.x), sy(peer.y) - 7);
  }
  if (online) {
    ctx.fillStyle = "#6ce5b6";
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, 2 * Math.PI);
    ctx.fill();
  }
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
