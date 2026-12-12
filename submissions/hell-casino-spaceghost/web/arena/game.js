// Both native renderers consume the same two-player round on the game connection.
import { guns } from "./roster.js";
import { cue } from "../saloon-sound.js";
export const rings = [
  { name: "Boiler Ring", key: "boiler-ring", x: -432, y: -2368 },
  { name: "Moonwake Ring", key: "moonwake-ring", x: 1952, y: 2500 },
];
const stakes = [0, 5, 25],
  tau = 2 * Math.PI;
const $ = (id) => document.getElementById(id);
const bindings = {
  KeyW: 1,
  ArrowUp: 1,
  KeyS: 2,
  ArrowDown: 2,
  KeyA: 4,
  ArrowLeft: 4,
  KeyD: 8,
  ArrowRight: 8,
  Space: 16,
  KeyF: 16,
};
function readState(b) {
  const byte = (i) => b.getUint8(i),
    xy = (i) => b.getInt16(i, true);
  return {
    token: b.getUint32(0, true),
    phase: byte(8),
    site: byte(9),
    stake: byte(10),
    result: byte(11),
    hp: byte(12),
    rivalHP: byte(13),
    skin: byte(14),
    rivalSkin: byte(15),
    gun: byte(16),
    rivalGun: byte(17),
    shots: byte(18),
    rivalShots: byte(19),
    x: xy(20),
    y: xy(22),
    ex: xy(24),
    ey: xy(26),
    enemyYaw: (b.getUint16(28, true) * tau) / 65536,
    ticks: b.getUint16(30, true),
    flags: byte(42),
    rivalFlags: byte(43),
    projectiles: [32, 37].map((off, i) => ({
      x: xy(off),
      y: xy(off + 2),
      z: xy(44 + i * 2),
      gun: byte(off + 4) - 1,
    })),
  };
}
export function fightingRings({ send, eligible, floor, hosted, isBuild, prepare, changed }) {
  const bill = $("ringBill"),
    gear = $("ringGear"),
    sign = $("ringSign"),
    canvas = $("scene");
  let phase = 0,
    site = -1,
    current,
    previous,
    pendingCancel = false,
    engine = "doom",
    gun = 2;
  let cameraX = 0,
    cameraY = 0;
  let yaw = 0,
    horizon = 0,
    received = 0,
    lastRender = 0,
    fired = -1000,
    rivalFired = -1000,
    struck = -1000;
  let leavingSite = -1;
  let timer,
    previousInput = "",
    resultLine = "",
    action,
    firstFrame = false;
  const held = new Map();
  const active = () => phase === 2,
    busy = () => phase === -1 || phase === 1 || active();

  for (const [side, start, end] of [
    ["Freedoom", 0, 9],
    ["Packet arsenal", 9, guns.length],
  ]) {
    const group = document.createElement("optgroup");
    group.label = side;
    for (let i = start; i < end; i++) group.append(new Option(guns[i][0], String(i)));
    $("ringLoadout").append(group);
  }
  $("ringLoadout").value = String(gun);
  function showCard() {
    if (!bill.open) bill.showModal();
  }
  function card(title, text, enter, leave) {
    $("ringBillPlace").textContent = rings[site]?.name || "Hellboat";
    $("ringTitle").textContent = title;
    $("ringTerms").textContent = text;
    $("ringEnter").textContent = enter || "";
    $("ringEnter").hidden = !enter;
    $("ringLeave").textContent = leave || "";
    $("ringLeave").hidden = !leave;
    gear.hidden = action !== "join" && action !== "pause";
    $("ringBuyIn").hidden = action === "pause";
    $("ringControls").hidden = action !== "join" && action !== "pause";
    $("ringClose").hidden = phase === -1;
    showCard();
  }
  function scan() {
    if (busy()) {
      sign.hidden = true;
      return;
    }
    const f = floor();
    let next = -1;
    if (f?.self && eligible()) {
      const p = f.project(f.self, f.self);
      next = rings.findIndex((r) => Math.abs(r.x - p.x * 50) < 160 && Math.abs(r.y + p.z * 50) < 122);
    }
    if (next !== leavingSite) leavingSite = -1;
    if (next === leavingSite) next = -1;
    if (next < 0 && bill.open && action === "join") bill.close();
    if (!bill.open) site = next;
    const hide = next < 0 || bill.open;
    if (sign.hidden !== hide) sign.hidden = hide;
    if (next >= 0 && sign.dataset.site !== String(next)) {
      sign.dataset.site = String(next);
      sign.textContent = rings[next].name + " · Fight card";
    }
  }
  function enroll() {
    scan();
    if (site < 0 || !eligible() || busy()) return;
    action = "join";
    $("ringEngine").value = isBuild() ? "build" : "doom";
    prepare(rings[site], $("ringEngine").value);
    card(
      "Fight card",
      "Two players, 45 seconds. The winner takes both stakes. Ties return both. Leaving a paired round forfeits your stake.",
      "Join round",
      "",
    );
  }
  sign.onclick = enroll;
  $("ringEngine").onchange = () => {
    if (active()) setView($("ringEngine").value);
    else prepare(rings[site], $("ringEngine").value);
  };
  $("ringSkin").onchange = () => {
    if (active()) input();
  };
  $("ringLoadout").onchange = () => {
    if (active()) equip(+$("ringLoadout").value - gun);
  };
  function command(verb) {
    let buttons = 0;
    for (const bit of held.values()) buttons |= bit;
    const turn = Math.round((yaw / tau) * 65536) & 65535,
      pitch = Math.round(horizon / 2);
    const place = verb === 0 ? floor() : null;
    const name = place && new TextEncoder().encode(place.room.key);
    return send(0xac, place ? 20 + name.length : 16, (b, i) => {
      b.setUint8(i, verb);
      b.setUint32(i + 1, verb === 0 ? 0 : current.token, true);
      b.setUint8(i + 5, verb === 0 ? site : buttons);
      b.setUint8(i + 6, verb === 0 ? +$("ringStake").value : gun);
      b.setInt8(i + 7, verb === 0 ? $("ringSkin").selectedIndex : pitch);
      b.setUint8(i + 8, verb === 0 ? gun : $("ringSkin").selectedIndex);
      b.setUint16(i + 9, verb === 0 ? 0 : turn, true);
      b.setUint8(i + 11, 1);
      if (place) {
        b.setUint8(i + 9, Number(hosted));
        b.setUint32(i + 12, place.room.annex, true);
        b.setInt32(i + 16, place.layer, true);
        new Uint8Array(b.buffer, i + 20).set(name);
      }
    });
  }
  function input() {
    if (!active()) return;
    const signature = [
      Math.round(yaw * 10000),
      Math.round(horizon / 2),
      gun,
      $("ringSkin").selectedIndex,
    ].join("/");
    if (held.size || signature !== previousInput) command(1);
    previousInput = signature;
  }
  function hold(key, bit, down) {
    if (down === held.has(key)) return;
    if (down) held.set(key, bit);
    else held.delete(key);
    previousInput = "";
    input();
  }
  function clear() {
    if (!held.size) return;
    held.clear();
    previousInput = "";
    input();
  }
  function setView(next) {
    engine = next;
    $("ringEngine").value = next;
    prepare(rings[site], engine);
    $("ringView").textContent = engine === "doom" ? "View · Doom" : "View · JFBuild";
  }
  function equip(step) {
    gun = (gun + step + guns.length) % guns.length;
    $("ringLoadout").value = String(gun);
    $("ringGun").textContent = guns[gun][0];
    input();
  }
  function closeCard() {
    if (phase === -1) {
      pendingCancel = true;
      return;
    }
    if (phase === 1) {
      command(2);
      return;
    }
    bill.close();
    if (active()) canvas.focus();
    else scan();
  }
  function pause() {
    if (!active()) return;
    clear();
    action = "pause";
    card(
      "At the rail",
      "The clock keeps running. Leaving awards the round to your rival.",
      "Keep playing",
      "Forfeit round",
    );
  }
  $("ringBreak").onclick = pause;
  $("ringClose").onclick = closeCard;
  $("ringLeave").onclick = () => {
    if (current && busy()) command(2);
  };
  $("ringEnter").onclick = () => {
    if (action !== "join") {
      closeCard();
      return;
    }
    if (!eligible() || !floor()?.self || site < 0) {
      closeCard();
      return;
    }
    gun = +$("ringLoadout").value;
    engine = $("ringEngine").value;
    if (!command(0)) {
      closeCard();
      return;
    }
    resultLine = "";
    pendingCancel = false;
    phase = -1;
    action = "waiting";
    changed();
    card("Taking your place", "Opening the round with the house…", "", "");
  };
  bill.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeCard();
  });
  $("ringCycle").onclick = () => {
    equip(1);
    canvas.focus();
  };
  $("ringView").onclick = () => {
    setView(engine === "doom" ? "build" : "doom");
    canvas.focus();
  };
  function press(el, key, bit) {
    const event = (e, down) => {
      if (!active() || e.button > 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (down) el.setPointerCapture(e.pointerId);
      hold(key + e.pointerId, bit, down);
    };
    el.addEventListener("pointerdown", (e) => event(e, true), true);
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
      el.addEventListener(name, (e) => event(e, false), true);
  }
  press($("ringFire"), "fire", 16);
  for (const b of $("pad").querySelectorAll("[data-key]"))
    press(b, "pad", bindings["Key" + b.dataset.key.toUpperCase()]);
  function key(e, down) {
    if (!active() || e.metaKey || e.altKey || e.ctrlKey || bill.open) return;
    if (["BUTTON", "SELECT"].includes(e.target.tagName) && ["Space", "Enter"].includes(e.code)) return;
    if (e.code === "Escape") {
      if (down && !document.pointerLockElement) pause();
      else if (down) document.exitPointerLock();
    } else if (e.code === "BracketRight" || e.code === "BracketLeft") {
      if (down && !e.repeat) equip(e.code === "BracketRight" ? 1 : -1);
    } else if (e.code in bindings || ["KeyQ", "KeyX", "PageUp", "PageDown", "Home"].includes(e.code)) {
      if (e.code === "Home" && down) horizon = 0;
      hold(e.code, bindings[e.code] || 0, down);
    } else if (!["KeyE", "KeyR", "KeyV", "KeyG", "KeyT"].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  window.addEventListener("keydown", (e) => key(e, true), true);
  window.addEventListener("keyup", (e) => key(e, false), true);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
  });
  document.addEventListener("pointerlockchange", () => {
    if (!document.pointerLockElement) clear();
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (active() && document.pointerLockElement === canvas && e.button === 0) hold("mouse", 16, true);
  });
  window.addEventListener("pointerup", () => {
    if (active()) hold("mouse", 16, false);
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (active() && !bill.open) {
        e.preventDefault();
        equip(Math.sign(e.deltaY));
      }
    },
    { passive: false },
  );
  function reset() {
    clearInterval(timer);
    phase = 0;
    current = previous = null;
    held.clear();
    pendingCancel = false;
    firstFrame = false;
    $("ringHud").hidden = true;
    $("ringInk").hidden = true;
    document.body.classList.remove("in-ring");
    delete canvas.dataset.ringSplats;
    if (bill.open) bill.close();
    sign.hidden = true;
  }
  function snapshot(b) {
    if (b.byteLength !== 48 || !busy()) return;
    const n = readState(b);
    if ((phase === 1 || active()) && current.token !== n.token) return;
    const was = phase,
      now = performance.now();
    if (!n.phase) n.site = site;
    previous = current;
    current = n;
    received = now;
    site = n.site;
    phase = n.phase;
    if (phase === 1) {
      action = "waiting";
      changed();
      card(
        "Waiting for a rival",
        n.stake
          ? n.stake +
              " play chips held. A matching rival has one minute to join. Cancel to reclaim your stake."
          : "Practice round. Waiting for another passenger at this ring.",
        "",
        "Cancel entry",
      );
      if (pendingCancel) command(2);
    } else if (active()) {
      if (was !== 2) {
        firstFrame = true;
        previous = n;
        previousInput = "";
        held.clear();
        cameraX = n.x;
        cameraY = n.y;
        yaw = n.y < 0 ? 0 : Math.PI;
        horizon = 0;
        lastRender = now;
        fired = rivalFired = struck = -1000;
        bill.close();
        sign.hidden = true;
        $("ringHud").hidden = false;
        $("ringInk").hidden = false;
        document.body.classList.add("in-ring");
        $("ringVenue").textContent = rings[site].name;
        $("ringPot").textContent = n.stake ? 2 * n.stake + " chip purse" : "Practice";
        $("ringView").textContent = engine === "doom" ? "View · Doom" : "View · JFBuild";
        $("ringGun").textContent = guns[gun][0];
        $("rivalName").textContent = n.rivalSkin ? "Marshal" : "Marine";
        timer = setInterval(input, 90);
        canvas.focus();
        changed();
        if (pendingCancel) command(2);
      }
      if (previous.rivalSkin !== n.rivalSkin)
        $("rivalName").textContent = n.rivalSkin ? "Marshal" : "Marine";
      if (previous.shots !== n.shots) {
        fired = now;
        cue(guns[n.gun][1] === "ray" ? "salvo" : "pulse");
      }
      if (previous.rivalShots !== n.rivalShots) rivalFired = now;
      if (previous.hp > n.hp) struck = now;
      $("yourLife").value = n.hp;
      $("theirLife").value = n.rivalHP;
      $("yourHP").textContent = n.hp;
      $("theirHP").textContent = n.rivalHP;
      $("ringClock").textContent = "0:" + String(Math.ceil(n.ticks / 20)).padStart(2, "0");
    } else {
      const prize = n.stake * 2,
        result = n.result;
      const title =
        [
          "Round closed",
          "Round won",
          "Round lost",
          "Draw",
          "Entry cancelled",
          "Entry declined",
          "Entry declined",
        ][result] || "Round closed";
      resultLine =
        result === 1 && prize
          ? prize + " play chips paid to your rack."
          : result === 2 && prize
            ? "Your rival collects the " + prize + " play-chip pot."
            : (result === 3 || result === 4) && n.stake
              ? "Your " + n.stake + " play-chip stake was returned."
              : result === 5
                ? "The chosen stake is outside your rack’s limits."
                : result === 6
                  ? "Step off the table floor before entering a ring."
                  : "The rack stays level.";
      reset();
      site = n.site;
      changed();
      action = "result";
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      card(title, resultLine, "Back to deck", "");
      if (result === 1 || result === 2) cue(result === 1 ? "win" : "loss");
    }
  }
  function look(dx, dy = 0) {
    yaw = Math.atan2(Math.sin(yaw + dx), Math.cos(yaw + dx));
    horizon = Math.max(-144, Math.min(144, horizon - dy));
  }
  function sample(now) {
    const t = Math.max(0, Math.min(1, (now - received) / 100));
    const dt = Math.min(0.08, (now - lastRender) / 1000);
    lastRender = now;
    look(
      (Number(held.has("KeyX")) - Number(held.has("KeyQ"))) * dt * 2.2,
      (Number(held.has("PageDown")) - Number(held.has("PageUp"))) * dt * 160,
    );
    const p = {
      ...current,
      yaw,
      horizon: Math.round(horizon / 2) * 2,
      gun,
      ring: rings[site],
      engine,
      fired,
      rivalFired,
      struck,
    };
    for (const field of ["ex", "ey"])
      p[field] = previous[field] + (current[field] - previous[field]) * t;
    // Present local footwork between snapshots. The next authoritative pose
    // corrects it, and only the server decides hits, cover and the payout.
    let buttons = 0;
    for (const bit of held.values()) buttons |= bit;
    const forward = Number(!!(buttons & 1)) - Number(!!(buttons & 2));
    const side = Number(!!(buttons & 8)) - Number(!!(buttons & 4));
    const stride = t * 0.1 * (p.flags & 1 ? 55 : 140) * (forward && side ? Math.SQRT1_2 : 1);
    const targetX = Math.max(
      -138,
      Math.min(138, current.x + stride * (Math.sin(yaw) * forward + Math.cos(yaw) * side)),
    );
    const targetY = Math.max(
      -98,
      Math.min(98, current.y + stride * (Math.cos(yaw) * forward - Math.sin(yaw) * side)),
    );
    const blend = 1 - Math.exp(-dt / 0.026);
    const cover = (x, y) => Math.abs(Math.abs(x) - 78) < 19 && Math.abs(y) < 22;
    const x = cameraX + (targetX - cameraX) * blend,
      y = cameraY + (targetY - cameraY) * blend;
    cameraX = cover(x, cameraY) ? current.x : x;
    cameraY = cover(cameraX, y) ? current.y : y;
    p.x = cameraX;
    p.y = cameraY;
    p.moving = Math.hypot(current.ex - previous.ex, current.ey - previous.ey) > 1;
    p.walking = Math.hypot(current.x - previous.x, current.y - previous.y) > 1;
    p.first = firstFrame;
    firstFrame = false;
    return p;
  }
  return {
    active,
    busy,
    scan,
    departing(target) {
      if (site !== target) leavingSite = site;
      scan();
    },
    look,
    snapshot,
    sample,
    reset,
    get engine() {
      return engine;
    },
  };
}
