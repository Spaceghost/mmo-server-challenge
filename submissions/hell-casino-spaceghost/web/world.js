import * as T from "./vendor/three.js";
import {
  buildBoat,
  buildRiver,
  DESKS,
  matrix,
  shapes,
  texture,
} from "./boat.js";
import { deck } from "./map.js";

const suits = ["♣", "♦", "♥", "♠"],
  ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export function cardName(id) {
  return id === 255
    ? "Face down"
    : ranks[id % 13] + " " + suits[Math.floor(id / 13)];
}
const anchors = [
  ["holdTab", -6.32, 2.35, 0],
  ["studTab", 6.32, 2.35, 0],
  ["nextDoor", -14.2, 3.5, -3.35],
  ["mirrorDoor", 14.2, 3.5, -3.35],
  ["bell", 2.5, 2, -2.8],
];
function makeCards(scene) {
  const stock = new Map(),
    hand = new T.Group();
  scene.add(hand);
  const geometry = new T.PlaneGeometry(0.69, 0.95);
  function face(id) {
    if (stock.has(id)) return stock.get(id);
    const map = texture(128, 176, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, 10);
      g.fillStyle = id === 255 ? "#e2c892" : "#fff3d3";
      g.fill();
      g.strokeStyle = "#967446";
      g.lineWidth = 3;
      g.stroke();
      if (id === 255) {
        g.fillStyle = "#623343";
        g.fillRect(8, 8, 112, 160);
        g.strokeStyle = "#c5a379";
        for (let j = -150; j < 220; j += 15) {
          g.beginPath();
          g.moveTo(9, j);
          g.lineTo(118, j + 109);
          g.stroke();
          g.beginPath();
          g.moveTo(9, j + 109);
          g.lineTo(118, j);
          g.stroke();
        }
        g.fillStyle = "#693444";
        g.fillRect(41, 62, 46, 52);
        g.fillStyle = "#ead19d";
        g.font = "bold 35px Georgia";
        g.textAlign = "center";
        g.fillText("H", 64, 101);
        return;
      }
      const suit = Math.floor(id / 13),
        rank = ranks[id % 13];
      g.fillStyle = suit === 1 || suit === 2 ? "#a43235" : "#203633";
      g.textAlign = "left";
      g.font = "bold 33px Georgia";
      g.fillText(rank, 8, 33);
      g.font = "25px Georgia";
      g.fillText(suits[suit], 10, 59);
      g.textAlign = "center";
      g.font = "73px Georgia";
      g.fillText(suits[suit], w / 2, 113);
      g.save();
      g.translate(w - 8, h - 10);
      g.rotate(Math.PI);
      g.font = "bold 30px Georgia";
      g.textAlign = "left";
      g.fillText(rank, 0, 23);
      g.restore();
    });
    const m = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    stock.set(id, m);
    return m;
  }
  const slots = Array.from({ length: 15 }, () => {
    const m = new T.Mesh(geometry, face(255));
    m.rotation.x = -Math.PI / 2;
    hand.add(m);
    return m;
  });
  const mini = new T.InstancedMesh(
    shapes.post,
    new T.MeshStandardMaterial({ roughness: 0.65 }),
    96,
  );
  mini.frustumCulled = false;
  scene.add(mini);
  const miniBox = new T.InstancedMesh(
    shapes.box,
    new T.MeshStandardMaterial({ roughness: 0.72 }),
    30,
  );
  miniBox.frustumCulled = false;
  scene.add(miniBox);
  const ink = new T.Color();
  let signature = "";
  function update(t, lane) {
    const sig = t
      ? [
          t.kind,
          t.who,
          t.rev,
          t.hand,
          t.phase,
          lane,
          ...t.mine,
          ...t.board,
          ...t.foe,
          ...t.def,
          ...t.other,
          t.chips,
          t.enemy,
          t.pot,
        ].join(",")
      : "";
    if (sig === signature && (t || mini.count === 0)) return;
    signature = sig;
    hand.visible = Boolean(t);
    mini.count = 0;
    miniBox.count = 0;
    if (!t) return;
    const cx = DESKS[t.kind];
    hand.position.x = cx;
    let used = 0;
    function row(cards, z, spacing, size = 1) {
      cards.forEach((id, i) => {
        const m = slots[used++];
        m.visible = true;
        m.material = face(id);
        m.position.set((i - (cards.length - 1) / 2) * spacing, 1.47, z);
        m.scale.setScalar(size);
      });
    }
    if (!t.kind) row(t.board, 0, 0.76, 0.96);
    row(t.mine.slice(0, t.kind ? 5 : 2), 0.98, 0.78, 0.94);
    row(t.foe.slice(0, t.kind ? 5 : 2), -0.98, 0.64, 0.74);
    for (let i = used; i < slots.length; i++) slots[i].visible = false;
    const put = (mesh, ma, color) => {
      const i = mesh.count++;
      mesh.setMatrixAt(i, ma);
      mesh.setColorAt(i, ink.set(color));
    };
    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 1.76;
      for (const side of [0, 1]) {
        const n = (side ? t.other : t.def)[i],
          z = side ? -1.58 : 1.56,
          c = side ? 0x934454 : 0x347a6c;
        put(
          miniBox,
          matrix(px, 1.51, z, 0.97, 0.1, 0.2),
          !side && i === lane ? 0xf1c56d : 0x997c56,
        );
        for (let j = 0; j < Math.min(n, 9); j++)
          put(
            mini,
            matrix(
              px + ((j % 3) - 1) * 0.23,
              1.59 + Math.floor(j / 3) * 0.11,
              z,
              0.22,
              0.14,
              0.22,
            ),
            c,
          );
      }
      if (t.kind)
        put(
          miniBox,
          matrix(px, 1.46, 0, 0.18, 0.025, 1.15),
          i === lane ? 0xd6b776 : 0x97766a,
        );
      if (!t.kind && t.raidLane === i && t.phase === 1)
        for (let j = 0; j < Math.min(4, t.raid); j++)
          put(
            mini,
            matrix(px + (j - 1.5) * 0.13, 1.52, -0.46, 0.12, 0.15, 0.12),
            0xc45b43,
          );
    }
    for (const [x, z, n, c] of [
      [-2.56, 0.65, t.chips, 0x3d8c7a],
      [2.55, -0.65, t.enemy, 0xb35e5d],
      [2.66, 0.37, t.pot, 0xd1ab62],
    ]) {
      for (let j = 0; j < Math.min(12, Math.ceil(n / 5)); j++)
        put(
          mini,
          matrix(cx + x, 1.5 + j * 0.068, z, 0.39, 0.072, 0.39),
          j % 3 === 2 ? 0xe5c696 : c,
        );
    }
    for (const mesh of [mini, miniBox]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  update(null, 1);
  return update;
}
function actorBatch(scene, cap) {
  const defs = [
    ["post", 0, 0.57, 0, 0.54, 0.67, 0.39, "coat"],
    ["ball", 0, 1.09, 0, 0.38, 0.45, 0.37, "skin"],
    ["post", 0, 1.35, 0, 0.58, 0.075, 0.52, "hat"],
    ["post", 0, 1.45, 0, 0.39, 0.18, 0.36, "hat"],
    ["post", 0, 1.39, 0, 0.41, 0.045, 0.38, "band"],
    ["box", -0.14, 0.2, 0, 0.14, 0.4, 0.18, "leg"],
    ["box", 0.14, 0.2, 0, 0.14, 0.4, 0.18, "leg"],
    ["box", 0, 0.78, 0.205, 0.16, 0.27, 0.04, "vest"],
    ["ball", 0, 1.08, 0.18, 0.105, 0.11, 0.12, "skin"],
    ["post", -0.29, 0.64, 0.005, 0.13, 0.46, 0.15, "coat"],
    ["post", 0.29, 0.64, 0.005, 0.13, 0.46, 0.15, "coat"],
    ["ball", -0.29, 0.4, 0.035, 0.13, 0.15, 0.14, "skin"],
    ["ball", 0.29, 0.4, 0.035, 0.13, 0.15, 0.14, "skin"],
    ["box", -0.14, 0.064, 0.065, 0.17, 0.1, 0.27, "leg"],
    ["box", 0.14, 0.064, 0.065, 0.17, 0.1, 0.27, "leg"],
  ];
  const meshes = defs.map(([shape]) => {
    const m = new T.InstancedMesh(
      shapes[shape],
      new T.MeshStandardMaterial({ roughness: 0.86 }),
      cap,
    );
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return m;
  });
  const ink = new T.Color(),
    palette = [
      "#3f616b",
      "#7e4552",
      "#536345",
      "#736282",
      "#616f88",
      "#915944",
    ];
  function paint(actors, now, hiddenID) {
    const ids = [];
    let index = 0;
    for (const a of actors.values()) {
      if (a.id === hiddenID) continue;
      if (index >= cap) break;
      ids.push(a.id);
      const stride = a.speed * Math.sin(now * 9 + a.id) * 0.36;
      const colors = {
        coat: a.self ? "#813735" : palette[a.id % palette.length],
        skin: ["#ba8261", "#986449", "#d6aa84", "#85593f"][a.id % 4],
        hat: a.self ? "#e5cda5" : "#363c41",
        band: "#a0784d",
        leg: "#393737",
        vest: "#e3c8a1",
      };
      defs.forEach(([, lx, ly, lz, w, h, d, key], i) => {
        const co = Math.cos(a.angle),
          si = Math.sin(a.angle);
        const strideZ = i === 5 ? stride : i === 6 ? -stride : 0;
        meshes[i].setMatrixAt(
          index,
          matrix(
            a.x + lx * co + (lz + strideZ * 0.25) * si,
            ly + a.speed * 0.026 * Math.sin(now * 10) ** 2,
            a.z - lx * si + (lz + strideZ * 0.25) * co,
            w,
            h,
            d,
            strideZ,
            a.angle,
          ),
        );
        if (a.recolor) meshes[i].setColorAt(index, ink.set(colors[key]));
      });
      a.recolor = false;
      index++;
    }
    for (const m of meshes) {
      m.count = index;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    return ids;
  }
  return {
    meshes,
    paint,
    dispose() {
      for (const m of meshes) {
        scene.remove(m);
        m.dispose();
        m.material.dispose();
      }
    },
  };
}
export function createWorld(canvas, interact) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  let resolution = Math.min(devicePixelRatio || 1, 1.35),
    slow = 0;
  renderer.setPixelRatio(resolution);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.12, 360);
  scene.fog = new T.Fog(0xb69d91, 36, 135);
  scene.add(new T.HemisphereLight(0xffefd6, 0xb07b61, 2.05));
  const sun = new T.DirectionalLight(0xffe0a6, 2.4);
  sun.position.set(-18, 28, -12);
  scene.add(sun);
  const boat = buildBoat(scene),
    river = buildRiver(scene),
    cards = makeCards(scene);
  const actors = new Map();
  let capacity = 32,
    crowd = actorBatch(scene, capacity),
    ids = [];
  const ring = new T.Mesh(
    new T.TorusGeometry(0.46, 0.026, 6, 36),
    new T.MeshBasicMaterial({ color: 0xffdc80 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  const effects = new T.InstancedMesh(
    shapes.box,
    new T.MeshBasicMaterial(),
    128,
  );
  effects.frustumCulled = false;
  effects.count = 0;
  scene.add(effects);
  const bursts = [],
    colors = [0xffdb71, 0x71ccb4, 0xed7291, 0xd59dec];
  let clock = 0;
  const ink = new T.Color();
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const pointer = new T.Vector2(),
    hit = new T.Vector3(),
    v = new T.Vector3(),
    target = new T.Vector3(0, 0.9, -1),
    desired = new T.Vector3();
  let table = null,
    lane = 1,
    own = 0,
    roomId = "",
    width = 1,
    height = 1,
    last = 0,
    first = true;
  let preview = null,
    eye = true,
    yaw = deck.spawn.yaw,
    pitch = -0.06,
    drag = null,
    dragged = false;
  const popper = new T.Group();
  camera.add(popper);
  scene.add(camera);
  popper.position.set(0.27, -0.24, -0.56);
  for (const [z, r, h, color] of [
    [0, 0.053, 0.19, 0x945044],
    [-0.075, 0.059, 0.029, 0xe3bf71],
    [-0.15, 0.068, 0.18, 0x5d7c68],
    [-0.24, 0.083, 0.045, 0xd9b873],
  ]) {
    const shell = new T.Mesh(
      shapes.round,
      new T.MeshStandardMaterial({ color, metalness: 0.26, roughness: 0.55 }),
    );
    shell.rotation.x = Math.PI / 2;
    shell.scale.set(r * 2, h, r * 2);
    shell.position.z = z;
    popper.add(shell);
  }
  popper.rotation.set(0.2, 0.29, -0.14);
  function heading() {
    document.dispatchEvent(
      new CustomEvent("world:heading", { detail: { yaw, eye } }),
    );
  }
  function toggleView() {
    if (table || preview !== null) return;
    eye = !eye;
    for (const a of actors.values()) a.recolor = true;
    heading();
  }
  document.getElementById("view").onclick = toggleView;
  document.addEventListener("keydown", (e) => {
    if (
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      document.querySelector("dialog[open]")
    )
      return;
    const key = e.key.toLowerCase();
    if (key === "v") toggleView();
    if (eye && !table && preview === null && (key === "q" || key === "x")) {
      yaw += ((key === "q" ? -1 : 1) * Math.PI) / 8;
      heading();
    }
  });
  document.addEventListener("world:face", (e) => {
    if (eye) {
      yaw = e.detail;
      heading();
    }
  });
  canvas.addEventListener("pointerdown", (e) => {
    drag = {
      x: e.clientX,
      y: e.clientY,
      originalX: e.clientX,
      originalY: e.clientY,
    };
    dragged = false;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || !eye || table || preview !== null) return;
    if (Math.hypot(e.clientX - drag.originalX, e.clientY - drag.originalY) > 4)
      dragged = true;
    if (dragged) {
      canvas.setPointerCapture(e.pointerId);
      yaw += (e.clientX - drag.x) * 0.006;
      pitch = Math.max(
        -0.85,
        Math.min(0.7, pitch - (e.clientY - drag.y) * 0.004),
      );
      heading();
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  window.addEventListener("pointerup", () => {
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => {
    drag = null;
  });
  heading();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const markerCache = new Map();
  const occupiedPins = [];
  function marker(id, x, y, z) {
    const el = document.getElementById(id);
    if (!el) return;
    v.set(x, y, z).project(camera);
    let hidden =
      Boolean(table) ||
      preview !== null ||
      v.z < 0 ||
      v.z > 1 ||
      v.z <= -1 ||
      Math.abs(v.x) > 0.94 ||
      Math.abs(v.y) > 1.05;
    const tx = Math.round(((v.x + 1) * width) / 2),
      ty = Math.round(((1 - v.y) * height) / 2),
      isDoor = id === "nextDoor" || id === "mirrorDoor";
    if (
      !hidden &&
      occupiedPins.some(
        (p) =>
          Math.abs(p.x - tx) < (isDoor ? 105 : 82) && Math.abs(p.y - ty) < 30,
      )
    )
      hidden = true;
    if (!hidden) occupiedPins.push({ x: tx, y: ty });
    const key = tx + "," + ty + "," + hidden;
    if (markerCache.get(id) !== key) {
      el.style.visibility = hidden ? "hidden" : "visible";
      el.style.left = tx + "px";
      el.style.top = ty + "px";
      markerCache.set(id, key);
    }
  }
  function sync(detail) {
    const { self, people, project, room } = detail;
    own = detail.own;
    if (room.key !== roomId) {
      roomId = room.key;
      river.water.uniforms.tint.value.set(room.water);
      river.sky.material.uniforms.horizon.value.set(room.sky);
      scene.fog.color.set(room.sky);
    }
    const seen = new Set();
    function place(id, q, isSelf) {
      if (!Number.isFinite(q?.x)) return;
      const pos = project(q, self);
      let a = actors.get(id);
      if (!a) {
        a = {
          id,
          self: isSelf,
          angle: 0,
          speed: 0,
          x: pos.x,
          z: pos.z,
          recolor: true,
        };
        actors.set(id, a);
      }
      if (Math.hypot(pos.x - a.x, pos.z - a.z) > 8) {
        a.x = pos.x;
        a.z = pos.z;
      }
      a.tx = pos.x;
      a.tz = pos.z;
      seen.add(id);
    }
    if (self) place(own, self, true);
    if (self) for (const [id, q] of people) if (id !== own) place(id, q, false);
    let removed = false;
    for (const id of actors.keys())
      if (!seen.has(id)) {
        actors.delete(id);
        removed = true;
      }
    if (actors.size > capacity) {
      crowd.dispose();
      while (capacity < actors.size) capacity *= 2;
      crowd = actorBatch(scene, capacity);
      removed = true;
    }
    if (removed) for (const a of actors.values()) a.recolor = true;
  }
  function setTable(t, l, chair = null) {
    table = t;
    preview = chair;
    boat.displays.forEach((d, i) => {
      d.visible = !t || i !== t.kind;
    });
    lane = l;
    cards(t, lane);
  }
  function emitBurst({ from, to }) {
    if (!table) {
      bursts.push({ from, to, start: performance.now() / 1000 });
      if (bursts.length > 6) bursts.shift();
    }
  }
  function render(ms) {
    requestAnimationFrame(render);
    if (document.hidden || ms - last < 29) return;
    if (last && ms - last > 80) slow++;
    else slow = Math.max(0, slow - 1);
    if (slow >= 9 && resolution > 0.62) {
      resolution = Math.max(0.62, resolution * 0.78);
      renderer.setPixelRatio(resolution);
      slow = 0;
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const dt = Math.min(0.08, (ms - last) / 1000 || 0);
    last = ms;
    clock += dt;
    const smooth = 1 - Math.exp(-dt * 12);
    for (const a of actors.values()) {
      const dx = a.tx - a.x,
        dz = a.tz - a.z;
      a.speed = Math.min(1, Math.hypot(dx, dz) * 3);
      if (a.speed > 0.07) a.angle = Math.atan2(dx, dz);
      a.x += dx * smooth;
      a.z += dz * smooth;
    }
    const me = actors.get(own),
      kind = table?.kind ?? preview,
      focus = kind !== null;
    ids = crowd.paint(actors, clock, eye || focus ? own : 0);
    ring.visible = !!me && !eye && !focus;
    if (me) ring.position.set(me.x, 0.07, me.z);
    const tight = w / h < 0.95,
      camScale = Math.max(1, 1.35 / (w / h));
    const cx = focus ? DESKS[kind] : me?.x || 0,
      cz = focus ? 0 : (me?.z ?? deck.spawn.z);
    const fps = eye && !focus;
    popper.visible = fps;
    document.querySelector("#voyage").classList.toggle("eye", fps);
    const lens = focus ? 46 : fps ? 73 : 48;
    if (camera.fov !== lens) {
      camera.fov = lens;
      camera.updateProjectionMatrix();
    }
    if (focus) {
      desired.set(cx, 1.47, 0.54);
      target.lerp(desired, first ? 1 : 1 - Math.exp(-dt * 6));
      desired.set(cx + 0.05, 1.47 + 5.95 * camScale, 3.7 * camScale);
    } else if (fps) {
      const floor = deck.sectorAt(cx, cz).floorHeight / deck.units;
      const level =
        1.69 +
        floor +
        (me?.speed || 0) * (reduced.matches ? 0 : 0.045) * Math.sin(clock * 8);
      desired.set(
        cx + Math.sin(yaw) * 8,
        level + Math.sin(pitch) * 8,
        cz - Math.cos(yaw) * 8,
      );
      target.lerp(desired, first ? 1 : 1 - Math.exp(-dt * 15));
      desired.set(cx, level, cz);
    } else {
      desired.set(cx * (tight ? 0.65 : 0.16), 1.65, cz * 0.12 - 1.7);
      target.lerp(desired, first ? 1 : 1 - Math.exp(-dt * 6));
      const zoom = tight ? 1.3 : 1;
      desired.set(cx * 0.18 + 2.0 * zoom, 8.6 * zoom, cz * 0.12 + 27.7 * zoom);
    }
    camera.position.lerp(
      desired,
      first ? 1 : 1 - Math.exp(-dt * (fps ? 12 : 5)),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
    first = false;
    if (!reduced.matches) {
      boat.wheel.rotation.z = -clock * 0.37;
      river.water.uniforms.time.value = clock;
    }
    occupiedPins.length = 0;
    for (const args of anchors) marker(...args);
    let used = 0;
    const now = ms / 1000;
    while (bursts.length && now - bursts[0].start > 0.62) bursts.shift();
    for (const b of bursts) {
      const age = Math.max(0, (now - b.start) / 0.62),
        travel = reduced.matches ? 1 : Math.min(1, age * 3.6),
        spread = reduced.matches ? 0.45 : Math.max(0, age - 0.24) * 1.56;
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4,
          x = b.from.x + (b.to.x - b.from.x) * travel + Math.cos(a) * spread,
          z = b.from.z + (b.to.z - b.from.z) * travel + Math.sin(a) * spread;
        const y =
          1.25 + Math.sin(a * 0.7) * spread + Math.sin(travel * Math.PI) * 0.45;
        if (used < 128) {
          effects.setMatrixAt(
            used,
            matrix(x, y, z, 0.12, 0.062, 0.044, a, age * 7, a),
          );
          effects.setColorAt(used++, ink.set(colors[i % 4]));
        }
      }
    }
    effects.count = used;
    if (used) {
      effects.instanceMatrix.needsUpdate = true;
      effects.instanceColor.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  canvas.addEventListener("click", (e) => {
    if (dragged) {
      dragged = false;
      return;
    }
    const box = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    if (!table && preview === null) {
      const found = ray
        .intersectObjects(crowd.meshes, false)
        .find((h) => ids[h.instanceId] !== own);
      if (found) {
        interact("pop", ids[found.instanceId]);
        return;
      }
    }
    plane.constant = table ? -1.46 : 0;
    if (!ray.ray.intersectPlane(plane, hit)) return;
    if (table) {
      const local = hit.x - DESKS[table.kind];
      if (Math.abs(local) < 3.5 && Math.abs(hit.z) < 2.18)
        interact(
          "lane",
          Math.max(0, Math.min(2, Math.round(local / 1.75) + 1)),
        );
      return;
    }
    for (let i = 0; i < 2; i++)
      if (((hit.x - DESKS[i]) / 3.72) ** 2 + (hit.z / 2.6) ** 2 <= 1) {
        interact("table", i);
        return;
      }
    if (Math.abs(hit.x) < 2.1 && Math.abs(hit.z + 3.9) < 2.35) {
      interact("directory");
      return;
    }
    if (eye && preview === null) {
      interact("fire");
      return;
    }
    if (Math.abs(hit.x) <= 22 && Math.abs(hit.z) <= 8.6)
      interact("walk", hit.x, hit.z);
  });
  canvas.dataset.renderer = "three";
  requestAnimationFrame(render);
  return {
    sync,
    setTable,
    emitBurst,
    clearPops: () => {
      bursts.length = 0;
    },
  };
}
