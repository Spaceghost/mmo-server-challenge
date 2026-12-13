// Both native renderers share a fight card, controls and presentation.
import { warmMobs, setMobArt } from "./cast-art.js";
import { drills } from "./cast.js";
import { inPillar } from "./geometry.js";
import { guns } from "./roster.js";
import { cue } from "../saloon-sound.js";
import { deck, dukePortals } from "../layout.js";
export const rings = [
  { name: "Boiler Ring", key: "boiler-ring", x: -432, y: -2368 },
  { name: "Moonwake Ring", key: "moonwake-ring", x: 1952, y: 2500 },
];
const stakes = [0, 5, 25],
  tau = 2 * Math.PI;
const doorRadius = 54, doorExitRadius = 70;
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
export function fightingRings({ send, ready, eligible, floor, hosted, isBuild, prepare, requireBuild, walkToPortal, changed }) {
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
  let solo = null,
    soloModule,
    clockAt = 0,
    remainder = 0;
  let cameraX = 0,
    cameraY = 0;
  let yaw = 0,
    horizon = 0,
    received = 0,
    lastRender = 0,
    fired = -1000,
    rivalFired = -1000,
    struck = -1000;
  let leavingSite = -1,
    requestedSite = -1,
    requestUntil = 0;
  let timer,
    previousInput = "",
    resultLine = "",
    action,
    firstFrame = false;
  const held = new Map();
  let portal = null, lastDoor = null, doorRoom, waitingDoor, previousEvent, offer = 0;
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
    const portalEntry = !!portal && action === "join";
    $("ringBillPlace").textContent = (portalEntry ? "Duke Nukem 3D · " : "") + (rings[site]?.name || "Hellboat");
    $("ringTitle").textContent = title;
    $("ringTerms").textContent = text;
    $("ringEnter").textContent = enter || "";
    $("ringEnter").hidden = !enter;
    $("ringEnter").disabled = false;
    $("ringLeave").textContent = leave || "";
    $("ringLeave").hidden = !leave;
    gear.hidden = action !== "join" && action !== "pause";
    $("ringBuyIn").hidden = action !== "join" || $("ringEvent").value !== "duel";
    $("ringEventChoice").hidden = action !== "join" || portalEntry;
    $("ringEngineChoice").hidden = portalEntry;
    $("ringArt").hidden = action !== "join" || $("ringEvent").value === "duel";
    $("ringControls").hidden = action !== "join" && action !== "pause";
    $("ringClose").hidden = phase === -1;
    showCard();
  }
  function doorDistance(gate, point) {
    return Math.hypot(gate.x - point.x * deck.units, gate.y + point.z * deck.units);
  }
  function availableFloor() {
    const f = floor();
    return eligible() && f?.active && f.self && !$("voyage").hidden ? f : null;
  }
  function leavePortal() {
    if (!portal) return;
    portal = null;
    $("ringEvent").value = previousEvent;
  }
  function enterDoor(gate) {
    const f = availableFloor();
    if (!f || busy() || document.querySelector("dialog[open]") ||
        doorDistance(gate, f.project(f.self, f.self)) > doorRadius) return;
    lastDoor = portal = gate;
    site = gate.ring;
    offer++;
    action = "join";
    previousEvent = $("ringEvent").value;
    $("ringEvent").value = gate.portal;
    $("ringEngine").value = "build";
    prepare(rings[site]);
    chooseEvent();
    changed();
  }
  function approachDoor(mode) {
    const gate = dukePortals.find((g) => g.portal === mode);
    if (!gate || busy() || $("voyage").hidden) return;
    if ($("register").open) $("register").close();
    clearWaitingDoor();
    if (!ready() || !floor()?.self) {
      waitingDoor = document.querySelector('.duke-pin[data-duke="' + mode + '"]');
      waitingDoor.setAttribute("aria-busy", "true");
      return;
    }
    const f = availableFloor();
    if (!f) return;
    if (doorDistance(gate, f.project(f.self, f.self)) <= doorRadius) enterDoor(gate);
    else walkToPortal(gate, () => queueMicrotask(() => enterDoor(gate)));
  }
  function clearWaitingDoor() {
    waitingDoor?.removeAttribute("aria-busy");
    waitingDoor = null;
  }
  function scan() {
    if (busy()) {
      sign.hidden = true;
      return;
    }
    const f = floor();
    if (waitingDoor && ready() && f?.self) {
      const mode = waitingDoor.dataset.duke;
      clearWaitingDoor();
      if (!f.guided && !document.querySelector("dialog[open]")) approachDoor(mode);
    }
    const p = f?.self && eligible() ? f.project(f.self, f.self) : null;
    if (portal && bill.open && action === "join") {
      sign.hidden = true;
      if (!p || doorDistance(portal, p) > doorExitRadius) closeCard();
      return;
    }
    let next = -1;
    if (p) {
      if (f.room !== doorRoom) {
        lastDoor = null;
        doorRoom = f.room;
      }
      if (lastDoor && doorDistance(lastDoor, p) > doorExitRadius) lastDoor = null;
      if (f.active && !$("voyage").hidden) {
        const gate = dukePortals.find((g) => doorDistance(g, p) <= doorRadius);
        if (gate && gate !== lastDoor) {
          lastDoor = gate;
          if (!f.guided && !bill.open) enterDoor(gate);
          if (portal) {
            sign.hidden = true;
            return;
          }
        }
      }
      next = rings.findIndex((r) => Math.abs(r.x - p.x * 50) < 160 && Math.abs(r.y + p.z * 50) < 122);
    }
    if (next !== leavingSite) leavingSite = -1;
    if (next === leavingSite) next = -1;
    if (next < 0 && bill.open && action === "join") {
      offer++;
      bill.close();
    }
    if (!bill.open) site = next;
    const hide = next < 0 || bill.open;
    if (sign.hidden !== hide) sign.hidden = hide;
    if (next >= 0 && sign.dataset.site !== String(next)) {
      sign.dataset.site = String(next);
      sign.textContent = rings[next].name + " · Fight card";
    }
    if (requestedSite >= 0 && performance.now() > requestUntil) requestedSite = -1;
    if (next >= 0 && next === requestedSite && !document.querySelector("dialog[open]")) {
      requestedSite = -1;
      enroll();
    }
  }
  function enroll() {
    scan();
    if (site < 0 || !eligible() || busy()) return;
    offer++;
    action = "join";
    $("ringEngine").value = isBuild() ? "build" : "doom";
    prepare(rings[site], $("ringEngine").value);
    chooseEvent();
  }
  function chooseEvent() {
    const drill = drills[$("ringEvent").value];
    card(
      drill?.name || "Fight card",
      drill
        ? drill.brief + " Free entry. Your drill pauses when you open the round menu."
        : "Two players, 45 seconds. The winner takes both stakes. Ties return both. Leaving a paired round forfeits your stake.",
      portal ? "Play in Duke 3D" : drill ? "Start solo drill" : "Join round",
      "",
    );
    if (drill) warmMobs();
  }
  $("ringEvent").onchange = chooseEvent;
  const artFiles = $("monsterFiles"),
    families = new Map();
  artFiles.onchange = async () => {
    const files = Array.from(artFiles.files);
    artFiles.disabled = true;
    const errors = [];
    try {
      for (const file of files) {
        try {
          const { readMobArt } = await import("./mob-art.js");
          const { family, sheet, rows } = await readMobArt(file);
          setMobArt(family, sheet, rows);
          const count = rows.filter(Boolean).length;
          families.set(
            family,
            (family ? "Duke 3D" : "Doom") + (count < 3 ? " (" + count + " of 3 monsters)" : ""),
          );
        } catch {
          errors.push("Could not read the monster frames in " + file.name + ".");
        }
      }
      const loaded = [...families.values()].join(" and ");
      $("monsterArtState").textContent = [loaded ? loaded + " art aboard for this tab." : "", ...errors]
        .filter(Boolean)
        .join(" ");
    } finally {
      artFiles.value = "";
      artFiles.disabled = false;
    }
  };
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
  function buttonsHeld() {
    let buttons = 0;
    for (const bit of held.values()) buttons |= bit;
    return buttons;
  }
  function command(verb) {
    const buttons = buttonsHeld();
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
    if (!active() || solo) return;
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
    offer++;
    const atDoor = !!portal && !active();
    if (atDoor) leavePortal();
    bill.close();
    if (atDoor) changed();
    if (active()) {
      clockAt = performance.now();
      canvas.focus();
    } else scan();
  }
  function pause() {
    if (!active()) return;
    clear();
    action = "pause";
    card(
      solo ? "Drill paused" : "At the rail",
      solo
        ? "Take your time. Your drill resumes when you return to the ring."
        : "The clock keeps running. Leaving awards the round to your rival.",
      "Keep playing",
      solo ? "End drill" : "Forfeit round",
    );
  }
  $("ringBreak").onclick = pause;
  $("ringClose").onclick = closeCard;
  $("ringLeave").onclick = () => {
    if (solo) finishDrill("Returned to deck");
    else if (current && busy()) command(2);
  };
  $("ringEnter").onclick = async () => {
    if (action !== "join") {
      closeCard();
      return;
    }
    if (!eligible() || !floor()?.self || site < 0) {
      closeCard();
      return;
    }
    gun = +$("ringLoadout").value;
    engine = portal ? "build" : $("ringEngine").value;
    const mode = portal?.portal || $("ringEvent").value;
    if (Object.hasOwn(drills, mode)) {
      const selected = site, entry = portal, ticket = offer;
      const enter = $("ringEnter");
      enter.disabled = true;
      if (entry) enter.textContent = "Opening Duke 3D…";
      try {
        const mod = await (soloModule ||= import("./solo.js"));
        const drill = mod.createDrill(mode);
        if (entry) await requireBuild(rings[selected], drill);
        if (
          ticket !== offer ||
          action !== "join" ||
          !bill.open ||
          !eligible() ||
          busy() ||
          site !== selected ||
          $("ringEvent").value !== mode
        )
          return;
        solo = drill;
        soloStep = mod.stepDrill;
        clockAt = performance.now();
        remainder = 0;
        present(soloFrame());
      } catch {
        soloModule = null;
        if (ticket === offer && bill.open)
          $("ringTerms").textContent = entry
            ? "The Duke 3D engine or map could not load. Select Play in Duke 3D to retry."
            : "The drill could not load. Select Start solo drill to retry.";
      } finally {
        if (ticket === offer) {
          enter.disabled = false;
          if (entry && bill.open && action === "join") enter.textContent = "Play in Duke 3D";
        }
      }
      return;
    }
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
    if (document.hidden) {
      clear();
      if (solo && active() && !bill.open) pause();
    }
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
    offer++;
    clearWaitingDoor();
    leavePortal();
    clearInterval(timer);
    solo = null;
    soloStep = null;
    phase = 0;
    requestedSite = -1;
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
  let soloStep;
  function soloFrame() {
    const mobs = solo.mobs.map((m) => ({ ...m }));
    return {
      phase: 2,
      site,
      skin: $("ringSkin").selectedIndex,
      gun,
      x: solo.x,
      y: solo.y,
      hp: solo.hp,
      shots: solo.shots,
      ticks: solo.ticks,
      flags: 0,
      mobs,
      projectiles: solo.shotsInAir.map((p) => ({ ...p })),
      wave: solo.wave,
      breather: !!solo.nextWave,
      kills: solo.kills,
      rivalShots: 0,
      rivalHP: 0,
      ex: 0,
      ey: 0,
    };
  }
  function finishDrill(title) {
    const { mode, kills, tick } = solo;
    const place = site;
    const f = floor();
    if (portal && f?.self) {
      const p = f.project(f.self, f.self);
      const yaw = Math.atan2(p.x * deck.units - portal.x, -p.z * deck.units - portal.y);
      document.dispatchEvent(new CustomEvent("world:face", { detail: yaw }));
    }
    reset();
    site = place;
    changed();
    action = "result";
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    card(
      title,
      drills[mode].name +
        " · " +
        kills +
        (kills === 1 ? " boarder" : " boarders") +
        " repelled in " +
        Math.floor(tick / 20) +
        " seconds.",
      "Back to deck",
      "",
    );
    if (title === drills[mode].win || title === "Overrun") cue(title === "Overrun" ? "loss" : "win");
  }
  function advanceSolo() {
    const now = performance.now();
    if (bill.open || document.hidden) {
      clockAt = now;
      remainder = 0;
      return;
    }
    remainder += Math.min(200, now - clockAt);
    clockAt = now;
    if (remainder < 50) return;
    const controls = { buttons: buttonsHeld(), yaw, horizon, gun };
    while (remainder >= 50 && !solo.result) {
      soloStep(solo, controls);
      remainder -= 50;
    }
    if (solo.result) finishDrill(solo.result);
    else present(soloFrame());
  }
  function snapshot(b) {
    if (solo || b.byteLength !== 48 || !busy()) return;
    const n = readState(b);
    if ((phase === 1 || active()) && current.token !== n.token) return;
    present(n);
  }
  function present(n) {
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
        $("ringPot").textContent = solo
          ? drills[solo.mode].name
          : n.stake
            ? 2 * n.stake + " chip purse"
            : "Practice";
        $("ringView").textContent = engine === "doom" ? "View · Doom" : "View · JFBuild";
        $("ringGun").textContent = guns[gun][0];
        $("rivalName").textContent = n.rivalSkin ? "Marshal" : "Marine";
        $("theirLife").max = solo ? 3 : 100;
        timer = solo ? setInterval(advanceSolo, 25) : setInterval(input, 90);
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
      const aboard = solo ? n.mobs.filter((m) => m.hp).length : n.rivalHP;
      if (solo) {
        const label = n.breather
          ? "Catch your breath"
          : (solo.mode === "boarding" ? "Wave " : "Watch ") + n.wave + " / 3";
        if ($("rivalName").textContent !== label) $("rivalName").textContent = label;
      }
      $("theirLife").value = aboard;
      $("yourHP").textContent = n.hp;
      $("theirHP").textContent = solo ? aboard + " aboard" : aboard;
      const seconds = Math.ceil(n.ticks / 20);
      $("ringClock").textContent =
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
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
    const interval = solo ? 50 : 100;
    const t = Math.max(0, Math.min(1, (now - received) / interval));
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
    if (solo) {
      p.mobs = current.mobs.map((m) => {
        const old = previous.mobs?.find((other) => other.id === m.id);
        return old ? { ...m, x: old.x + (m.x - old.x) * t, y: old.y + (m.y - old.y) * t } : m;
      });
    }
    // Present local footwork between snapshots. The next authoritative pose
    // corrects it, and only the server decides hits, cover and the payout.
    const buttons = buttonsHeld();
    const forward = Number(!!(buttons & 1)) - Number(!!(buttons & 2));
    const side = Number(!!(buttons & 8)) - Number(!!(buttons & 4));
    const stride =
      t * (interval / 1000) * (p.flags & 1 ? 55 : 140) * (forward && side ? Math.SQRT1_2 : 1);
    const targetX = Math.max(
      -138,
      Math.min(138, current.x + stride * (Math.sin(yaw) * forward + Math.cos(yaw) * side)),
    );
    const targetY = Math.max(
      -98,
      Math.min(98, current.y + stride * (Math.cos(yaw) * forward - Math.sin(yaw) * side)),
    );
    const blend = 1 - Math.exp(-dt / 0.026);
    const x = cameraX + (targetX - cameraX) * blend,
      y = cameraY + (targetY - cameraY) * blend;
    cameraX = inPillar(x, cameraY) ? current.x : x;
    cameraY = inPillar(cameraX, y) ? current.y : y;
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
    approachDoor,
    portalOpen: () => !!portal && bill.open && action === "join",
    requestCard(index) {
      requestedSite = index;
      requestUntil = performance.now() + 12000;
      scan();
    },
    departing(target) {
      requestedSite = -1;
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
