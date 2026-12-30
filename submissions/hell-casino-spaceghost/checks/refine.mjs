// node checks/refine.mjs http://localhost:8000/ webgpu 4096
// Exercise the public live renderer, including partial convergence,
// camera motion, parking the view and switching scenes.
import assert from "node:assert/strict";
import { graphicsArgs } from "./graphics.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, backend = "webgpu", size = "4096"] = process.argv.slice(2);
const width = Number(size);
assert([640, 1024, 2048, 4096].includes(width));
assert(["webgl2", "webgpu"].includes(backend));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, timeout: 120000, args: graphicsArgs(backend),
});
try {
  const page = await browser.newPage();
  const url = new URL("refine", base).href;
  await page.route(url, route => route.fulfill({
    contentType: "text/html", body: "<canvas></canvas>",
  }));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.text().startsWith("stationary ")) console.log(message.text());
  });
  await page.goto(url);
  const rows = await page.evaluate(async ({ width, backend }) => {
    const { landing } = await import("/lantern/paint.js");
    const canvas = document.querySelector("canvas");
    let lost = false;
    const view = await landing(canvas, backend === "webgpu", () => { lost = true; }, { reflect: () => {} });
    if (view.backend !== backend) throw Error("Wrong backend");
    if (view.samples !== undefined) throw Error("Capture enabled during play");
    const frame = () => new Promise(done => requestAnimationFrame(done));
    const ctx = new OffscreenCanvas(640, 400).getContext("2d", { willReadFrequently: true });
    function image() {
      ctx.clearRect(0, 0, 640, 400);
      ctx.drawImage(canvas, 0, 0, 640, 400);
      const pixels = ctx.getImageData(0, 0, 640, 400).data;
      let alpha = 0;
      for (let i = 3; i < pixels.length; i += 4) alpha += pixels[i];
      if (alpha < 20000 || lost) throw Error("No coverage or context lost");
      return pixels;
    }
    const views = [
      ["promenade", 0, -165, 41, .012],
      ["lantern", 2, 3870, 81, .15],
      ["crown-keep", -66, -158, 41, .2],
      ["boiler-ring", 0, -82, 41, .03],
    ];
    const rows = [];
    try {
      for (const [place, x, y, z, yaw] of views) {
        const pose = [x, y, z, yaw, width, width * 5 / 8, 1, 0, undefined, 0];
        await view.select(place, pose);
        const start = performance.now();
        const counts = [];
        let settled;
        do {
          if (view.draw(...pose) && view.stats().complete) {
            const { samples, degree } = view.stats();
            if (degree !== 4) throw Error("Missing fourth-order coefficients");
            counts.push(samples);
            if (samples === 16) {
              settled = image();
              break;
            }
          }
          if (lost || performance.now() - start > 120000) throw Error(place + " stalled " + counts.slice(-16));
          await frame();
        } while (true);
        const elapsed = Math.round(performance.now() - start);
        for (let i = 0; i < 6; ++i) {
          await frame();
          if (view.draw(...pose)) throw Error(place + " did not settle");
        }
        let turn;
        pose[3] += .45;
        for (let i = 0; i < 120; i++) {
          if (view.draw(...pose)) {
            if (view.stats().samples !== 1) throw Error(place + " kept samples across motion");
            turn = image();
            break;
          }
          await frame();
        }
        if (!turn) throw Error(place + " missed the turn");
        let change = 0;
        for (let i = 0; i < turn.length; ++i) change += Math.abs(turn[i] - settled[i]);
        if (change < 20000) throw Error(place + " stale projection");
        rows.push(counts.slice(-8));
        console.log("stationary " + [backend, place, elapsed, counts.slice(-8), change].join(" "));
        view.park();
        if (canvas.width > 640 || view.stats().samples !== 1) throw Error("Failed to park " + place);
      }
    } finally {
      view.dispose();
    }
    if (lost) throw Error("Lost device");
    return rows;
  }, { width, backend });
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 4);
  for (const row of rows) assert.deepEqual(row, [2, 4, 6, 8, 10, 12, 14, 16]);
} finally {
  await browser.close();
}
