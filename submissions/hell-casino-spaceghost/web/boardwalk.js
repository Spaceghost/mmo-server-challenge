// Ground and gallery share world coordinates. Only the ground has rails.
// The chart is a gzip copy of the same 400 by 400 file the server loads.
import { inflate } from "./gzip.js";

const width = 400, scale = 25;
const cell = x => Math.max(0, Math.min(width - 1, Math.floor(x / scale)));
const index = ({ x, y }) => cell(y) * width + cell(x);
const center = k => ({
  x: ((k % width) + .5) * scale,
  y: (Math.floor(k / width) + .5) * scale,
});
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function boardwalk(text) {
  const [free, hotspot, ...lines] = text.trimEnd().split(/\r?\n/);
  if (free !== "free 3" || hotspot !== "hotspot 2" || lines.length !== width ||
      lines.some(row => !/^[457]{400}$/.test(row))) throw Error("Invalid quay chart");
  const floor = lines.join("");
  const toward = new Int32Array(floor.length);
  const queue = new Int32Array(floor.length);
  let stop = -1;
  function plan(finish) {
    const goal = index(finish);
    if (stop === goal) return;
    if (floor[goal] !== "7") throw Error("The chart does not cover this stop");
    toward.fill(-1);
    let end = 0;
    function link(from, i) {
      if (toward[i] === -1 && floor[i] !== "4") {
        toward[i] = from;
        queue[end++] = i;
      }
    }
    link(goal, goal);
    for (let head = 0; head < end; ++head) {
      const at = queue[head];
      if (at % width) link(at, at - 1);
      if ((at + 1) % width) link(at, at + 1);
      link(at, at - width);
      link(at, at + width);
    }
    stop = goal;
  }
  // Leave room for the last five-unit stride and the rounding of the
  // direction sent by the guide. Never cut the corner of a railing.
  function straight(a, b) {
    const d = distance(a, b);
    if (d > 500) return false;
    const ticks = Math.ceil(d / 3);
    for (let i = 1; i < ticks; ++i) {
      const x = a.x + (b.x - a.x) * i / ticks;
      const y = a.y + (b.y - a.y) * i / ticks;
      for (let r = cell(y - 9); r <= cell(y + 9); r++)
        for (let c = cell(x - 9); c <= cell(x + 9); c++)
          if (floor[r * width + c] === "4") return false;
    }
    return true;
  }
  function path(start, finish) {
    plan(finish);
    let k = index(start);
    // A guest upstairs may stand over a rail. Walk to an open cell
    // first. The guide only requests LAYER 0 after the stop is confirmed.
    if (toward[k] < 0) {
      let best = Infinity;
      for (let i = 0; i < toward.length; ++i) {
        if (toward[i] < 0) continue;
        const d = distance(start, center(i));
        if (d < best) { best = d; k = i; }
      }
    }
    const turns = [center(k)];
    let last = turns[0];
    while (k !== stop) {
      const next = center(toward[k]);
      if (!straight(turns.at(-1), next)) turns.push(last);
      k = toward[k];
      last = next;
    }
    if (turns.at(-1) !== last) turns.push(last);
    turns.push({ x: finish.x, y: finish.y, remaining: 0 });
    for (let n = turns.length - 2; n >= 0; --n)
      turns[n].remaining = distance(turns[n], turns[n + 1]) + turns[n + 1].remaining;
    return turns;
  }
  return { floor, path };
}

export async function openChart(canvas) {
  const packed = await inflate(new URL("./maps/quays.txt.gz", import.meta.url));
  const chart = boardwalk(await packed.text());
  const paper = document.createElement("canvas");
  paper.width = paper.height = canvas.width;
  const ink = paper.getContext("2d");
  const factor = paper.width / width;
  ink.scale(factor, factor);
  // Draw the static railings once. The route and two enamel pins can
  // then follow the confirmed positions without rerasterising the map.
  const vellum = ink.createRadialGradient(180, 140, 32, 198, 196, 285);
  vellum.addColorStop(0, "#ffedc7");
  vellum.addColorStop(.77, "#ebd1a0");
  vellum.addColorStop(1, "#cfa268");
  ink.fillStyle = vellum;
  ink.fillRect(0, 0, width, width);
  ink.fillStyle = "#8760394a";
  for (let i = 0; i < width; i += 16) {
    ink.fillRect(i, 0, .5, width);
    ink.fillRect(0, i, width, .5);
  }
  ink.fillStyle = "#22524e";
  for (let i = 0; i < chart.floor.length; ++i)
    if (chart.floor[i] === "4") ink.fillRect(i % width, Math.floor(i / width), 1, 1);
  ink.fillStyle = "#79532a";
  for (let i = 0; i < chart.floor.length; ++i)
    if (chart.floor[i] === "7") ink.fillRect(i % width, Math.floor(i / width), 1, 1);
  ink.strokeStyle = "#76562d";
  ink.strokeRect(3, 3, 394, 394);
  ink.lineWidth = .4;
  ink.strokeRect(5, 5, 390, 390);
  for (let i = 8; i < 400; i += 16) {
    ink.fillRect(i - .5, 1, 1, 4);
    ink.fillRect(i - .5, 395, 1, 4);
    ink.fillRect(1, i - .5, 4, 1);
    ink.fillRect(395, i - .5, 4, 1);
  }
  for (let turn = 0; turn < 4; turn++) {
    ink.beginPath();
    ink.moveTo(1, 1);
    ink.lineTo(22, 1);
    ink.lineTo(1, 22);
    ink.fill();
    ink.beginPath();
    ink.arc(7, 7, 2.5, 0, 2 * Math.PI);
    ink.fillStyle = "#edcf89";
    ink.fill();
    ink.fillStyle = "#79532a";
    ink.translate(width, 0);
    ink.rotate(Math.PI / 2);
  }
  const c = canvas.getContext("2d");
  c.scale(factor, factor);
  function show(from, to, points) {
    c.drawImage(paper, 0, 0, width, width);
    c.beginPath();
    c.moveTo(from.x / scale, from.y / scale);
    for (const p of points) c.lineTo(p.x / scale, p.y / scale);
    c.lineJoin = "round";
    c.lineCap = "round";
    c.lineWidth = 6;
    c.strokeStyle = "#f9e1a7";
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = "#992e27";
    c.stroke();
    for (const p of [to, from]) {
      const cart = p === to;
      c.save();
      c.translate(p.x / scale, p.y / scale);
      const shade = c.createRadialGradient(0, 1, 3, 0, 1, 19);
      shade.addColorStop(0, "#301609bc");
      shade.addColorStop(1, "#30160900");
      c.fillStyle = shade;
      c.fillRect(-20, -20, 40, 40);
      c.beginPath();
      if (cart) { c.rotate(Math.PI / 4); c.rect(-7, -7, 14, 14); }
      else c.arc(0, 0, 7, 0, Math.PI * 2);
      c.fillStyle = cart ? "#992e27" : "#183e39";
      c.strokeStyle = "#fff2c9";
      c.fill();
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = "#ffde8f";
      c.beginPath();
      c.arc(0, 0, 2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }
  return { path: chart.path, show };
}
