// All repeated furnishings share geometry, material and one instanced draw per shape.
import * as T from "./vendor/three.js";
import { deck } from "./map.js";
export const DESKS = [101, 102].map((tag) => deck.anchors.get(tag).x);
const box = new T.BoxGeometry(),
  round = new T.CylinderGeometry(0.5, 0.5, 1, 24);
const post = new T.CylinderGeometry(0.5, 0.5, 1, 8),
  ball = new T.SphereGeometry(0.5, 10, 7);
const cone = new T.ConeGeometry(0.5, 1, 8),
  crown = new T.IcosahedronGeometry(0.5, 0);
export const shapes = { box, round, post, ball, cone, crown };
const dummy = new T.Object3D();
export function matrix(x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  dummy.position.set(x, y, z);
  dummy.scale.set(w, h, d);
  dummy.rotation.set(rx, ry, rz);
  dummy.updateMatrix();
  return dummy.matrix;
}
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function texture(w, h, paint) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function batch(parent) {
  const bins = new Map();
  function put(
    shape,
    color,
    x,
    y,
    z,
    w,
    h,
    d,
    rx = 0,
    ry = 0,
    rz = 0,
    lit = false,
  ) {
    const key = shape + (lit ? "-glow" : "");
    if (!bins.has(key)) bins.set(key, { shape, lit, items: [] });
    bins
      .get(key)
      .items.push([matrix(x, y, z, w, h, d, rx, ry, rz).clone(), color]);
  }
  function finish() {
    const ink = new T.Color();
    for (const { shape, lit, items } of bins.values()) {
      const material = lit
        ? new T.MeshBasicMaterial()
        : new T.MeshStandardMaterial({ roughness: 0.82, metalness: 0.08 });
      const mesh = new T.InstancedMesh(shapes[shape], material, items.length);
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, ink.set(c));
      });
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }
  return { put, finish };
}
function woodenDeck() {
  const t = texture(1024, 512, (g, w, h) => {
    const roll = random(77);
    g.fillStyle = "#614134";
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 16; row++)
      for (let i = -1; i < 5; i++) {
        const x = i * 256 + (row % 3) * 84,
          y = row * 32;
        const light = Math.round(35 + roll() * 12);
        g.fillStyle = "hsl(25 38% " + light + "%)";
        g.fillRect(x + 1, y + 1, 254, 30);
        for (let k = 0; k < 24; k++) {
          const yy = y + 2 + roll() * 27;
          g.strokeStyle =
            roll() > 0.48 ? "rgba(62,32,22,.16)" : "rgba(255,211,145,.14)";
          g.beginPath();
          g.moveTo(x, yy);
          g.bezierCurveTo(x + 55, yy - 4, x + 130, yy + 5, x + 254, yy);
          g.stroke();
        }
        g.fillStyle = "#4d342e";
        for (const xx of [x + 5, x + 247])
          for (const yy of [y + 5, y + 26]) g.fillRect(xx, yy, 2, 2);
      }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}
function slab(scene, outline, y, depth, color) {
  const shape = new T.Shape();
  outline.forEach(([x, z], i) =>
    i ? shape.lineTo(x, -z) : shape.moveTo(x, -z),
  );
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ color, roughness: 0.75 }),
  );
  mesh.position.y = y;
  scene.add(mesh);
}
function panel(parent, map, w, h, x, y, z, flat = false) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  mesh.position.set(x, y, z);
  if (flat) mesh.rotation.x = -Math.PI / 2;
  parent.add(mesh);
  return mesh;
}
function enamel(text, sub) {
  return texture(1024, 192, (g, w, h) => {
    g.fillStyle = "#142e2a";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#c7a06a";
    g.lineWidth = 6;
    g.strokeRect(7, 7, w - 14, h - 14);
    g.lineWidth = 1;
    g.strokeRect(17, 17, w - 34, h - 34);
    g.fillStyle = "#fae5b5";
    g.textAlign = "center";
    g.font = "bold 82px Georgia";
    g.fillText(text, w / 2, 108);
    g.font = "22px Georgia";
    g.fillText(sub, w / 2, 153);
  });
}
function felt(kind) {
  return texture(768, 480, (g, w, h) => {
    const roll = random(44 + kind);
    g.fillStyle = kind ? "#562b3b" : "#18544a";
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.488, h * 0.483, 0, 0, 7);
    g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 18000; i++) {
      g.fillStyle = i % 2 ? "rgba(255,233,186,.045)" : "rgba(13,18,17,.055)";
      g.fillRect(roll() * w, roll() * h, 2, 1);
    }
    g.strokeStyle = "#bc9b64";
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.449, h * 0.437, 0, 0, 7);
    g.stroke();
    g.setLineDash([2, 8]);
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.43, h * 0.409, 0, 0, 7);
    g.stroke();
    g.setLineDash([]);
    g.textAlign = "center";
    g.fillStyle = "rgba(242,219,161,.52)";
    g.font = "54px Georgia";
    g.fillText(kind ? "♠" : "♜", w / 2, h * 0.43);
    g.font = "bold 26px Georgia";
    g.fillText(kind ? "FIVE-CARD FRONT" : "HOLD’EM KEEP", w / 2, h * 0.54);
    g.font = "17px Georgia";
    g.fillText(
      kind ? "PORT   ·   CENTER   ·   STARBOARD" : "FORTRESS TABLE",
      w / 2,
      h * 0.63,
    );
    g.restore();
  });
}
function glowMap() {
  return texture(64, 64, (g, w, h) => {
    const k = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    k.addColorStop(0, "rgba(255,225,147,.97)");
    k.addColorStop(0.2, "rgba(255,183,85,.35)");
    k.addColorStop(1, "rgba(255,146,47,0)");
    g.fillStyle = k;
    g.fillRect(0, 0, w, h);
  });
}
const brass = 0xb68c4e,
  cream = 0xead7ac,
  teal = 0x213e3b,
  red = 0x742e36,
  wood = 0x5b352b,
  iron = 0x263336;
export function buildBoat(scene) {
  const b = batch(scene),
    p = b.put;
  const edges = deck.map.linedefs.filter((l) => l.leftSidedef < 0);
  const advance = new Map(edges.map((l) => [l.startVertex, l.endVertex]));
  const outline = [];
  let vertex = edges[0].startVertex;
  do {
    const at = deck.map.vertices[vertex];
    outline.push([at.x / deck.units, -at.y / deck.units]);
    vertex = advance.get(vertex);
  } while (vertex !== edges[0].startVertex && outline.length <= edges.length);
  slab(scene, outline, -2.4, 2.12, 0x253c3f);
  slab(scene, outline, -0.96, 0.25, red);
  slab(scene, outline, -0.26, 0.16, brass);
  slab(scene, outline, -0.1, 0.1, 0xb17d50);
  const deckSurface = new T.Mesh(
    new T.PlaneGeometry(43, 17.5),
    new T.MeshStandardMaterial({ map: woodenDeck(), roughness: 0.85 }),
  );
  deckSurface.rotation.x = -Math.PI / 2;
  deckSurface.position.set(-0.4, 0.016, 0);
  scene.add(deckSurface);
  // Inlaid running strip and the edge of the open promenade.
  for (const z of [-3.8, 3.8]) {
    p("box", 0xe2bd79, 0, 0.03, z, 39, 0.025, 0.055);
    p("box", wood, 0, 0.031, z + 0.12, 39, 0.025, 0.11);
  }
  for (let x = -19; x <= 19; x += 2) {
    p("box", brass, x, 0.042, 0, 0.19, 0.022, 0.19, 0, Math.PI / 4);
    for (const z of [-8.4, 8.4]) {
      p("post", cream, x, 0.62, z, 0.13, 1.24, 0.13);
      p("ball", brass, x, 1.27, z, 0.18, 0.18, 0.18);
      for (const dx of [-0.65, 0.65])
        p("post", teal, x + dx, 0.6, z, 0.045, 1.02, 0.045);
    }
  }
  for (const z of [-8.4, 8.4])
    for (const h of [0.24, 1.1])
      p("box", h > 0.5 ? brass : teal, 0, h, z, 40, 0.085, 0.085);
  // The two galleries and wheelhouse share a cutaway front facing the player.
  p("box", teal, 0, 1.53, -6.35, 34, 3.06, 2.8);
  p("box", 0x924a3c, 0, 0.35, -4.9, 34, 0.7, 0.16);
  p("box", cream, 0, 3.2, -6.0, 35.2, 0.32, 4.6);
  p("box", brass, 0, 3.41, -5.95, 35.25, 0.1, 4.68);
  p("box", 0xc9af88, 0, 4.05, -6.63, 25.5, 1.35, 2.0);
  p("box", teal, 0, 4.88, -6.57, 26.7, 0.29, 3.1);
  p("box", brass, 0, 5.06, -6.57, 26.8, 0.1, 3.15);
  for (let i = -15; i <= 15; i += 2.5) {
    p("box", wood, i, 1.64, -4.87, 1.48, 1.8, 0.14);
    for (const dx of [-0.32, 0.32])
      p(
        "box",
        0xffc983,
        i + dx,
        1.69,
        -4.775,
        0.55,
        1.39,
        0.055,
        0,
        0,
        0,
        true,
      );
    p("box", cream, i, 1.65, -4.71, 1.4, 0.09, 0.06);
    p("box", cream, i, 0.9, -4.74, 1.58, 0.12, 0.13);
    p("post", cream, i - 1.05, 1.47, -4.42, 0.13, 2.93, 0.13);
    p("box", brass, i - 1.05, 2.85, -4.42, 0.29, 0.2, 0.29);
    if (i >= -10 && i <= 10) {
      p("box", teal, i, 4.07, -5.59, 1.51, 0.97, 0.1);
      p("box", 0xe5c18b, i, 4.07, -5.5, 1.26, 0.73, 0.07, 0, 0, 0, true);
    }
  }
  for (let i = -13; i <= 13; i += 0.8)
    p("post", cream, i, 3.76, -4.4, 0.075, 0.78, 0.075);
  p("box", brass, 0, 4.15, -4.4, 26.5, 0.105, 0.1);
  p("box", cream, 0, 5.62, -6.25, 5.1, 1.14, 2.4);
  p("box", teal, 0, 6.29, -6.2, 5.9, 0.24, 2.88);
  for (let i = -2; i <= 2; i++)
    p("box", 0xeab973, i, 5.64, -5.01, 0.74, 0.65, 0.1, 0, 0, 0, true);
  for (const x of [-8.8, 8.8]) {
    p("round", iron, x, 6.44, -6.3, 0.98, 4.1, 0.98);
    for (const h of [4.65, 7.69, 8.24])
      p("round", brass, x, h, -6.3, 1.12, 0.13, 1.12);
    p("round", red, x, 8.04, -6.3, 1.03, 0.43, 1.03);
    p("round", iron, x, 8.6, -6.3, 1.34, 0.36, 1.34);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      p(
        "cone",
        iron,
        x + Math.cos(a) * 0.55,
        8.95,
        -6.3 + Math.sin(a) * 0.55,
        0.26,
        0.52,
        0.26,
      );
    }
  }
  // The wheel is an independent moving part.
  const wheel = new T.Group();
  wheel.position.set(-22, 0.2, 0);
  scene.add(wheel);
  const wb = batch(wheel);
  for (const z of [-3.2, 3.2])
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      wb.put(
        "box",
        brass,
        1.52 * Math.cos(a),
        1.52 * Math.sin(a),
        z,
        3.05,
        0.115,
        0.12,
        0,
        0,
        a,
      );
    }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    wb.put(
      "box",
      red,
      3.02 * Math.cos(a),
      3.02 * Math.sin(a),
      0,
      0.38,
      0.52,
      7,
      0,
      0,
      a,
    );
  }
  wb.finish();
  // Brass-framed passages with a glimpse of another illuminated room inside.
  const arches = [
    [-14.2, -3.45],
    [14.2, -3.45],
    [0, -3.95],
  ];
  for (const [x, z] of arches) {
    p("box", wood, x, 1.58, z, 2.65, 3.16, 0.35);
    p("box", 0x122a30, x, 1.63, z + 0.2, 2.22, 2.94, 0.14);
    for (let depth = 0; depth < 3; depth++) {
      const w = 2.08 - depth * 0.43,
        h = 2.8 - depth * 0.45,
        c = depth === 0 ? brass : depth === 1 ? 0x79968c : 0xdeb978;
      for (const sign of [-1, 1])
        p(
          "box",
          c,
          x + (sign * w) / 2,
          h / 2 + 0.1,
          z + 0.3 + depth * 0.018,
          0.085,
          h,
          0.055,
        );
      p(
        "box",
        c,
        x,
        h + 0.09,
        z + 0.3 + depth * 0.018,
        w + 0.065,
        0.085,
        0.055,
      );
    }
    p("box", 0xffd99a, x, 2.05, z + 0.38, 0.18, 0.48, 0.035, 0, 0, 0, true);
  }
  panel(
    scene,
    enamel("HELL CASINO", "MISSISSIPPI  •  PACKET LINE"),
    7.3,
    1.2,
    0,
    3.6,
    -3.2,
  );
  // Outline stockings of lamps as luminous glass. Only the shared sun lights the scene.
  const glow = glowMap(),
    bulbs = [];
  for (const x of [-18, -10, -2, 6, 14, 19])
    for (const z of [-4.0, 7.7]) {
      p("post", teal, x, 1.04, z, 0.12, 2.08, 0.12);
      p("post", brass, x, 1.88, z, 0.27, 0.16, 0.27);
      p("post", 0xffdc98, x, 2.26, z, 0.34, 0.64, 0.34, 0, 0, 0, true);
      p("cone", teal, x, 2.69, z, 0.53, 0.32, 0.53);
      const halo = new T.Sprite(
        new T.SpriteMaterial({
          map: glow,
          blending: T.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.48,
        }),
      );
      halo.position.set(x, 2.28, z);
      halo.scale.set(1.8, 1.8, 1);
      scene.add(halo);
      bulbs.push(halo);
    }
  // Ship's bell and the two real felt tables.
  p("post", brass, 2.5, 0.65, -2.85, 0.17, 1.3, 0.17);
  p("cone", brass, 2.5, 1.53, -2.85, 0.68, 0.45, 0.68);
  for (const [kind, x] of DESKS.entries()) {
    for (const dx of [-1.5, 1.5])
      p("round", wood, x + dx, 0.55, 0, 0.58, 1.1, 0.58);
    p("round", brass, x, 1.03, 0, 7.1, 0.18, 4.26);
    p("round", wood, x, 1.18, 0, 7.38, 0.27, 4.5);
    p("round", brass, x, 1.33, 0, 7.04, 0.09, 4.22);
    p("round", kind ? 0x573241 : 0x255b4e, x, 1.39, 0, 6.92, 0.09, 4.1);
    panel(scene, felt(kind), 6.92, 4.12, x, 1.443, 0, true);
    for (const [dx, dz] of [
      [-2.45, 1.75],
      [2.45, 1.75],
      [-2.45, -1.72],
      [2.45, -1.72],
    ]) {
      p("round", brass, x + dx, 0.42, dz, 0.18, 0.67, 0.18);
      p("round", wood, x + dx, 0.11, dz, 0.58, 0.13, 0.58);
      p("round", red, x + dx, 0.84, dz, 0.84, 0.26, 0.84);
    }
  }
  // Scrollwork, striped canvas awnings, and a dealer visible from the aisle.
  for (let x = -15; x <= 15; x += 2.5) {
    for (let j = 0; j < 6; j++)
      p(
        "box",
        j % 2 ? 0x963f43 : cream,
        x - 1.04 + j * 0.42,
        2.65,
        -4.33,
        0.425,
        0.12,
        1.12,
        0.19,
      );
    for (const dir of [-1, 1])
      p(
        "box",
        brass,
        x + dir * 0.35,
        3.64,
        -4.38,
        0.055,
        0.75,
        0.055,
        0,
        0,
        dir * 0.72,
      );
  }
  for (const x of DESKS) {
    p("post", 0x28413c, x, 1.04, -2.14, 0.55, 1.1, 0.41);
    p("box", cream, x, 1.38, -1.94, 0.2, 0.34, 0.04);
    p("ball", 0xaf7859, x, 1.85, -2.12, 0.42, 0.51, 0.42);
    p("post", cream, x, 2.12, -2.14, 0.66, 0.09, 0.59);
    p("post", cream, x, 2.26, -2.14, 0.44, 0.24, 0.4);
    p("post", red, x, 2.19, -2.14, 0.45, 0.07, 0.41);
    for (const sign of [-1, 1]) {
      p(
        "post",
        cream,
        x + sign * 0.3,
        1.36,
        -2.03,
        0.16,
        0.57,
        0.18,
        0,
        0,
        sign * 0.42,
      );
      p("ball", 0xaf7859, x + sign * 0.43, 1.18, -1.9, 0.14, 0.16, 0.14);
    }
  }
  const displays = DESKS.map((x, kind) => {
    const group = new T.Group();
    group.position.x = x;
    scene.add(group);
    const models = batch(group),
      add = models.put;
    if (kind === 0) {
      // The battlements are stacks of playable chips, with raiders at three gates.
      for (const dx of [-1.35, 0, 1.35])
        for (const dz of [-0.56, 0.58]) {
          for (let i = 0; i < 5; i++)
            add(
              "round",
              i % 2 ? 0xe5be78 : 0x457c63,
              dx,
              1.52 + i * 0.12,
              dz,
              0.52,
              0.13,
              0.52,
            );
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            add(
              "box",
              0xe6ca91,
              dx + Math.cos(a) * 0.19,
              2.11,
              dz + Math.sin(a) * 0.19,
              0.14,
              0.18,
              0.14,
            );
          }
        }
      for (const dx of [-0.7, 0.7])
        for (let i = 0; i < 3; i++)
          add(
            "box",
            i % 2 ? 0xd3ad6e : 0x78996f,
            dx,
            1.53 + i * 0.11,
            0.56,
            0.95,
            0.12,
            0.19,
          );
      for (let i = 0; i < 6; i++)
        add("cone", red, (i - 2.5) * 0.47, 1.61, -1.03, 0.23, 0.34, 0.23);
    } else {
      for (let i = -1; i <= 1; i++) {
        const x = i * 1.54;
        add("box", brass, x, 1.49, 0, 0.19, 0.035, 2.47);
        for (const z of [-0.98, 0.95]) {
          add("box", z < 0 ? 0x934353 : 0x4e7766, x, 1.71, z, 0.51, 0.48, 0.51);
          add("cone", brass, x, 2.12, z, 0.72, 0.48, 0.72);
        }
        for (let j = 0; j < 4; j++)
          add(
            "ball",
            j % 2 ? 0xdd9c91 : 0x9bc4a4,
            x + ((j % 2) - 0.5) * 0.38,
            1.58,
            -0.4 + j * 0.26,
            0.19,
            0.24,
            0.19,
          );
      }
    }
    models.finish();
    return group;
  });
  b.finish();
  return { wheel, bulbs, displays };
}
export function buildRiver(scene) {
  const water = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, tint: { value: new T.Color(0x315756) } },
    vertexShader:
      "varying vec3 place; void main(){vec4 p=modelMatrix*vec4(position,1.0);place=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}",
    fragmentShader: `uniform float time; uniform vec3 tint; varying vec3 place;
    void main(){vec2 p=place.xz;float ripple=sin(p.x*.64+p.y*2.7+time*1.15+sin(p.y*.62-time*.4))*sin(p.y*.92+time*.9);
    float haze=clamp(length(p)/230.,0.,.88);vec3 c=mix(tint*(.8+.21*ripple),vec3(.35,.35,.41),haze);
    float glint=smoothstep(.80,.97,ripple)*(.11+.3*exp(-abs(p.x+20.)*.035));c+=vec3(.8,.54,.27)*glint;
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }`,
  });
  const river = new T.Mesh(new T.PlaneGeometry(700, 700), water);
  river.rotation.x = -Math.PI / 2;
  river.position.y = -2.0;
  scene.add(river);
  const sky = new T.Mesh(
    new T.SphereGeometry(280, 28, 12),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { horizon: { value: new T.Color(0xe3ae91) } },
      vertexShader:
        "varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 ray;uniform vec3 horizon;void main(){float y=normalize(ray).y;vec3 c=mix(horizon,vec3(.12,.17,.27),smoothstep(-.02,.42,y));c=mix(c,vec3(.075,.12,.19),smoothstep(.40,.9,y));gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }`,
    }),
  );
  scene.add(sky);
  const m = new T.Mesh(
    new T.SphereGeometry(5.5, 30, 16),
    new T.MeshBasicMaterial({ color: 0xffdeb1 }),
  );
  m.position.set(-57, 12, -113);
  scene.add(m);
  const b = batch(scene),
    roll = random(813);
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < 95; i++) {
      const x = (i - 47) * 3.2 + roll() * 3,
        z = -47 - layer * 29 - roll() * 8,
        h = 2 + roll() * 7;
      b.put("ball", layer ? 0x455561 : 0x334f4b, x, -2, z, 6.5, h * 0.62, 4);
      b.put("post", 0x3e514d, x, h * 0.28 - 1.7, z, 0.42, h * 0.68, 0.38);
      for (let k = 0; k < 3; k++)
        b.put(
          "crown",
          layer ? 0x495b62 : 0x35564f,
          x + (roll() - 0.5) * 2,
          h * 0.61 - 1 + k * 0.82,
          z,
          2.4 - k * 0.22,
          h * 0.65 - k * 0.38,
          2,
        );
    }
  // Long charcoal hull and the illuminated windows of two distant packet boats.
  for (const [x, z] of [
    [-44, -34],
    [32, -54],
  ]) {
    b.put("box", 0x344347, x, -1.62, z, 12, 0.8, 3);
    b.put("box", 0xa69180, x, -0.9, z, 9, 0.74, 2.5);
    for (let i = -4; i <= 4; i++)
      b.put(
        "box",
        0xf0c382,
        x + i,
        -0.79,
        z + 1.28,
        0.4,
        0.31,
        0.07,
        0,
        0,
        0,
        true,
      );
    b.put("box", 0x3d474a, x, -0.45, z, 10, 0.2, 2.7);
    b.put("post", 0x394147, x - 2, 0.41, z, 0.36, 1.6, 0.36);
  }
  b.finish();
  return { water, sky };
}
