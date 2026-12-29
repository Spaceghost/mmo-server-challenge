// Exercise each counter with an opaque actor behind it, then in front.
// Stall one actual model while the floor and other models keep arriving.
import assert from "node:assert/strict";
import { graphicsArgs } from "./graphics.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, backend = "webgl2"] = process.argv.slice(2);
assert(base && ["webgl2", "webgpu"].includes(backend));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, args: graphicsArgs(backend), timeout: 90000,
});
try {
  const page = await browser.newPage();
  const url = new URL("fitting-test", base).href;
  await page.route(url, route => route.fulfill({contentType:"text/html", body:"<canvas></canvas>"}));
  let held;
  await page.route("**/lantern/deck/doom-slots-01.spz", route => { held = route; });
  await page.goto(url);
  const covered = await page.evaluate(async () => {
    const { fittingClip } = await import("/lantern/parlor-clip.js");
    const { parlors } = await import("/lantern/fittings.js");
    const ctx = new OffscreenCanvas(1280, 800).getContext("2d", {willReadFrequently:true});
    ctx.scale(2, 2);
    const alpha = (x, y) => ctx.getImageData(Math.floor(2*x), Math.floor(2*y), 1, 1).data[3];
    let bit = 0;
    for (const [, north, rows] of parlors) {
      for (const [key, x, y] of rows) {
        const slot = key.includes("slots");
        const sign = slot && y < north ? 1 : -1;
        const yaw = sign > 0 ? Math.PI : 0;
        const eye = { x, y: y+sign*73, h:41, horizon: bit % 3 * 8 };
        const cut = fittingClip(eye, yaw, 1 << bit++);
        const test = (u, v, h, expected) => {
          const scale = 320/(73-v);
          const value = alpha(320+u*scale, 200+eye.horizon+(41-h)*scale);
          if (Math.abs(value-expected)>8)
            throw Error([key,u,v,h,expected,value].join(" "));
        };
        ctx.fillRect(0, 0, 640, 400);
        if (slot) {
          // A guest between the cabinet and the knobs is visible in
          // the narrow gaps. The stem and button tops obscure the coat.
          cut(ctx, 65, 0, 639);
          test(28, 9.9, 61.4, 0);
          test(0, 18, 30, 0);
          test(4.5, 18, 30, 255);
          test(0, 2, 55, 255);
        }
        cut(ctx, 160, 0, 639);
        if (slot) {
          test(28, 5.63, 47.75, 0);
          test(0, 2, 55, 0);
        } else {
          test(40, -9, 36, 0);
          if (key.endsWith("war")) {
            test(10, 0, 52, 0);
            test(0, 0, 52, 255);
          } else if (key.endsWith("roulette")) test(0, 0, 54.5, 0);
          else test(-8, 5, 40, 0);
        }
        test(0, 0, 6, 255);
        ctx.fillRect(0, 0, 640, 400);
        fittingClip(eye, yaw, 1 << (bit-1))(ctx, 22, 0, 639);
        const data = ctx.getImageData(0, 0, 1280, 800).data;
        for (let i = 3; i < data.length; i += 4)
          if (data[i] !== 255) throw Error("Clipped foreground at " + key);
      }
    }
    return bit;
  });
  assert.equal(covered, 30);

  await page.evaluate(async (gpu) => {
    const { landing } = await import("/lantern/paint.js");
    const view = window.view = await landing(document.querySelector("canvas"), gpu,
      () => { window.lost = true; }, {capture:true});
    window.pose = [-1600,-823,41,Math.PI,640,400,1];
    await view.select("promenade", pose);
  }, backend === "webgpu");
  const until = (test) => page.waitForFunction((status) => {
    if (window.lost) throw Error("Lost device");
    if (status === "left") { pose[1] = -743; pose[3] = 0; }
    view.draw(...pose);
    const { ready, degree, fittings } = view.stats();
    if (!ready || degree !== 4) return false;
    if (status === "left") return !(fittings & 1);
    if (status === "held") return !(fittings & 1) && !!fittings;
    return !!(fittings & 1);
  }, test, {timeout:60000, polling:65});
  await until("held");
  assert(held, "Missing slot model request");
  await held.continue();
  await until("loaded");
  await until("left");
  assert.equal(await page.evaluate(() => view.backend), backend);
  await page.evaluate(() => view.dispose());
  console.log(covered, "counter silhouettes verified in", backend, "including stalled and hidden models.");
} finally {
  await browser.close();
}
