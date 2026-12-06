// A painted perspective for browsers whose graphics driver cannot create WebGL 2.
import { DESKS } from "./boat.js";
import { cardName } from "./world.js";
export function paintedWorld(canvas, interact) {
  const g = canvas.getContext("2d"),
    back = new Image();
  back.src = "riverboat.webp";
  let floor,
    table = null,
    lane = 1,
    burst = null;
  function point(x, z) {
    return [canvas.width * (0.5 + x / 47), canvas.height * (0.64 + z / 39)];
  }
  function oval(x, y, w, h, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, 7);
    g.fill();
  }
  function pin(id, xy, hide) {
    const el = document.getElementById(id);
    el.style.left = xy[0] + "px";
    el.style.top = xy[1] + "px";
    el.style.visibility = hide ? "hidden" : "visible";
  }
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.fillStyle = "#a39597";
    g.fillRect(0, 0, w, h);
    if (back.complete && back.naturalWidth)
      g.drawImage(back, 0, 0, w, h * 0.68);
    g.fillStyle = "#87664d";
    g.beginPath();
    g.moveTo(w * 0.04, h * 0.47);
    g.lineTo(w * 0.96, h * 0.47);
    g.lineTo(w * 1.08, h);
    g.lineTo(-w * 0.08, h);
    g.fill();
    g.strokeStyle = "#654b3a";
    for (let i = -4; i <= 25; i++) {
      g.beginPath();
      g.moveTo((w * i) / 22, h);
      g.lineTo(w * (0.19 + i / 34), h * 0.47);
      g.stroke();
    }
    for (const [i, x] of DESKS.entries()) {
      const [px, py] = point(x, 0);
      oval(px, py + 5, w * 0.096, h * 0.069, "#54372d");
      oval(px, py, w * 0.091, h * 0.064, i ? "#693c48" : "#25594c");
      pin(i ? "studTab" : "holdTab", [px, py - 5], table);
    }
    pin("nextDoor", point(-14, -6), table);
    pin("mirrorDoor", point(14, -6), table);
    pin("bell", point(2.5, -3.4), table);
    if (floor?.self) {
      const people = new Map(floor.people);
      people.set(floor.own, floor.self);
      for (const [id, q] of people) {
        if (!Number.isFinite(q.x)) continue;
        const local = floor.project(q, floor.self),
          [px, py] = point(local.x, local.z);
        g.fillStyle = id === floor.own ? "#933d41" : "#305c64";
        g.fillRect(px - 5, py - 14, 10, 15);
        oval(px, py - 16, 5, 6, "#c29673");
        oval(px, py - 21, 8, 2, "#e5c991");
      }
    }
    if (table) {
      oval(w * 0.5, h * 0.48, w * 0.48, h * 0.38, "#694531");
      oval(
        w * 0.5,
        h * 0.48,
        w * 0.46,
        h * 0.354,
        table.kind ? "#663c4b" : "#265548",
      );
      function row(cards, y, scale) {
        const size = Math.min(w / 9, 55) * scale;
        cards.forEach((id, i) => {
          const x = w / 2 + (i - (cards.length - 1) / 2) * size * 1.13;
          g.fillStyle = id === 255 ? "#73414d" : "#ffebc6";
          g.fillRect(x - size / 2, y - size * 0.6, size, size * 1.22);
          g.fillStyle =
            id !== 255 && [1, 2].includes(Math.floor(id / 13))
              ? "#a03234"
              : "#263f36";
          g.textAlign = "center";
          g.font = "bold " + size * 0.47 + "px Georgia";
          g.fillText(id === 255 ? "♧" : cardName(id), x, y + size * 0.13);
        });
      }
      if (!table.kind) row(table.board, h * 0.45, 0.85);
      row(table.foe.slice(0, table.kind ? 5 : 2), h * 0.29, 0.7);
      row(table.mine.slice(0, table.kind ? 5 : 2), h * 0.58, 1);
      g.fillStyle = "#efd39b";
      g.textAlign = "center";
      g.font = "13px Georgia";
      g.fillText(
        ["Port", "Center", "Starboard"][lane] + " · " + table.chips + " chips",
        w / 2,
        h * 0.68,
      );
    } else if (burst) {
      const age = performance.now() - burst.start;
      if (age > 540) {
        burst = null;
      } else {
        const [x, y] = point(burst.to.x, burst.to.z);
        for (let i = 0; i < 12; i++) {
          g.fillStyle = ["#f1cb73", "#e77c89", "#5da89b"][i % 3];
          g.fillRect(
            x + Math.cos(i) * age * 0.04,
            y - 15 + Math.sin(i) * age * 0.04,
            4,
            3,
          );
        }
        requestAnimationFrame(paint);
      }
    }
  }
  canvas.onclick = (e) => {
    const box = canvas.getBoundingClientRect(),
      x = ((e.clientX - box.left) / box.width - 0.5) * 47,
      z = ((e.clientY - box.top) / box.height - 0.64) * 39;
    if (table) {
      interact(
        "lane",
        Math.max(
          0,
          Math.min(2, Math.floor(((e.clientX - box.left) / box.width) * 3)),
        ),
      );
      return;
    }
    if (floor?.self)
      for (const [id, q] of floor.people) {
        const a = floor.project(q, floor.self);
        if (id !== floor.own && Math.hypot(a.x - x, a.z - z) < 1) {
          interact("pop", id);
          return;
        }
      }
    if (Math.abs(z) < 2.5)
      for (const [i, dx] of DESKS.entries())
        if (Math.abs(x - dx) < 3.7) {
          interact("table", i);
          return;
        }
    interact("walk", x, z);
  };
  back.onload = paint;
  new ResizeObserver(paint).observe(canvas);
  canvas.dataset.renderer = "painted";
  paint();
  return {
    sync(d) {
      floor = d;
      paint();
    },
    setTable(t, l) {
      table = t;
      lane = l;
      paint();
    },
    emitBurst(e) {
      burst = { ...e, start: performance.now() };
      paint();
    },
    clearPops() {
      burst = null;
      paint();
    },
  };
}
