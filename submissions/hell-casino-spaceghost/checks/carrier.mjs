// The cart is optional scenery. Withhold a response, fail the first
// transfer and check actual painted pixels across a successful retry.
import assert from "node:assert/strict";
import { graphicsArgs } from "./graphics.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, backend = "webgl2"] = process.argv.slice(2);
assert(base && ["webgl2","webgpu"].includes(backend));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, args: graphicsArgs(backend), timeout: 90000,
});
try {
  const page = await browser.newPage();
  const url = new URL("carrier-test", base).href;
  await page.route(url, route => route.fulfill({contentType:"text/html", body:"<canvas></canvas>"}));
  let requests = 0, stalled;
  const warnings = [];
  page.on("console", m => {
    if (m.text().includes("without the chip cart")) warnings.push(m.text());
  });
  await page.route("**/lantern/chip-cart.spz", route => {
    if (++requests === 1) stalled = route;
    else return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async gpu => {
    const { landing } = await import("/lantern/paint.js");
    const canvas = document.querySelector("canvas");
    const screen = new OffscreenCanvas(320, 200).getContext("2d", {willReadFrequently:true});
    const pose = [-48, -112, 41, .458, 960, 600, 1, 0, undefined, 0];
    const stop = { x:90, y:168, h:0, yaw:0 };
    const view = window.view = await landing(canvas, gpu, () => { window.lost = true; }, {capture:true});
    await view.select("crown-keep", pose);
    window.snapshot = async (name, show, expected) => {
      // Give the asynchronous sorter a chance to settle. Read synchronously
      // after the draw so a swap can never supply an empty canvas.
      let stable = 0, started = performance.now();
      for (;;) {
        if (window.lost || performance.now()-started > 30000) throw Error("No frame for " + name);
        view.draw(...pose, show ? stop : null);
        const { ready, cartSplats, degree } = view.stats();
        if (!ready || degree !== 4) throw Error("Pavilion unavailable");
        if (!!cartSplats === expected && ++stable >= 12) {
          screen.clearRect(0,0,320,200);
          screen.drawImage(canvas,0,0,320,200);
          window[name] = screen.getImageData(0,0,320,200).data;
          return cartSplats;
        }
        await new Promise(requestAnimationFrame);
      }
    };
    await snapshot("emptyRoom", false, false);
    await snapshot("stalledRoom", true, false);
  }, backend === "webgpu");
  assert.equal(await page.evaluate(() => view.backend), backend);
  assert.equal(requests, 1);
  await stalled.fulfill({status:503});
  for (let i = 0; !warnings.length && i < 200; ++i) await page.waitForTimeout(25);
  assert.equal(warnings.length, 1);
  const samples = await page.evaluate(async () => {
    await snapshot("failedRoom", true, false);
    await snapshot("resetRoom", false, false);
    const count = await snapshot("arrived", true, true);
    await snapshot("departed", false, false);
    await snapshot("returned", true, true);
    // Ignore tiny floating-point differences. Count pixels whose colour
    // or alpha differs by at least 16 steps on any channel.
    function changed(a,b) {
      let n = 0;
      for (let i=0; i<a.length; i+=4) for (let k=i; k<i+4; ++k) {
        if (Math.abs(a[k]-b[k]) >= 16) { ++n; break; }
      }
      return n;
    }
    view.dispose();
    return { count, shown:changed(emptyRoom,arrived), waiting:changed(emptyRoom,stalledRoom),
      failed:changed(emptyRoom,failedRoom), gone:changed(emptyRoom,departed),
      repeat:changed(arrived,returned) };
  });
  console.log(backend, samples);
  assert.equal(requests, 2);
  assert(samples.count > 100000 && samples.shown > 250);
  for (const key of ["waiting","failed","gone","repeat"])
    assert(samples[key] < samples.shown/20, key);
} finally {
  await browser.close();
}
