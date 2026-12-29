// Start the stock bridge and tide-bot on a fresh server before running.
// The crowd, layer acknowledgements and positions all come over /ws.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { boardPacket, graphicsArgs } from "./graphics.mjs";
import { watchBridge, untilFrame } from "./bridge.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, backend = "webgpu", engine = "doom", album] = process.argv.slice(2);
if (!base) throw Error("Supply a game URL with background clients.");
assert(["doom", "build"].includes(engine));
assert(["webgl2", "webgpu"].includes(backend));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, args: graphicsArgs(backend), timeout: 90000,
});
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 800}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const requests = [];
  page.on("request", req => {
    if (req.url().endsWith("/chip-cart.spz")) requests.push(req.url());
  });
  let sockets = 0, last, gaps = 0, ticks = 0, rows = 0, layer, cart, self;
  watchBridge(page, {
    open() { ++sockets; },
    received(op, data) {
      if (op === 0x82) rows += data.readUInt16LE(4);
      if (op === 0x86) cart = [data.readFloatLE(4), data.readFloatLE(8)];
      if (op !== 0x87) return;
      const tick = data.readUInt32LE(0);
      if (last !== undefined && ((tick-last) >>> 0) !== 1) ++gaps;
      last = tick;
      self = [data.readFloatLE(8), data.readFloatLE(12)];
      layer = data[17];
      ++ticks;
    },
  });
  await page.addInitScript(() => {
    localStorage.setItem("hellcasino-splats", "4k");
    document.addEventListener("world:floor", ({detail}) => {
      window.exchange = detail.exchange;
      window.besideCart = detail.self && !detail.guided &&
        !document.querySelector("#cashierPlatform").hidden;
    });
    document.addEventListener("world:heading", ({detail}) => {
      if (window.headings) window.headings.add(detail.yaw);
    });
    // Count native foreground draws, independent of both the server
    // tick clock and the offscreen splat worker's submission rate.
    const put = CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData = function(...args) {
      if (window.framesAt && this.canvas.id === "scene") {
        const {passengers, passengerPixels} = this.canvas.dataset;
        window.framesAt.push(performance.now());
        window.nearby.push(Number(passengers));
        window.pixels.push(Number(passengerPixels));
      }
      return put.apply(this, args);
    };
  });
  const url = new URL(base);
  url.searchParams.set("renderer", engine === "build" ? "build" : "splat");
  await boardPacket(page, url.href);
  const renderer = engine === "build" ? "jfbuild-software" : "doom-software";
  const layerView = page.locator('.deck-glass[data-ready="true"][data-degree="4"]:not([hidden])');
  const stand = page.locator('canvas[data-cart-splats][data-ready="true"][data-degree="4"]:not([hidden])');
  const ready = async () => {
    await page.locator('#scene[data-renderer="'+renderer+'"][data-deck-splats="'+backend+'"]')
      .waitFor({timeout:60000});
    await layerView.waitFor({timeout:60000});
  };
  await ready();
  const route = async button => {
    await page.locator("#directory").click();
    await page.locator(button).click();
    if (await page.locator('#register').isVisible()) await page.locator('#register .close').click();
  };
  async function photograph(name) {
    if (!album) return;
    await mkdir(album, {recursive:true});
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    await cdp.detach();
    await writeFile(album+"/"+name+".png", Buffer.from(data, "base64"));
  }
  await route("#cartRoute");
  // If the cart jumps during the walk, the guide follows the new location.
  await page.waitForFunction(() => window.besideCart && window.exchange &&
    Number(document.querySelector("#scene").dataset.passengers) >= 25,
    null, {timeout:120000});
  await stand.waitFor({timeout:30000});
  const first = cart;
  const distance = Math.hypot(self[0]-cart[0], self[1]-cart[1]);
  assert(distance <= 5, "The guide must reach the current exchange");
  assert.equal(layer, 0);
  await route("#cashierPlatform");
  await untilFrame(() => layer === 1);
  const { size, cartSplats, room } = await stand.evaluate(canvas => ({
    size: [canvas.width, canvas.height], cartSplats: +canvas.dataset.cartSplats,
    room: canvas.classList.contains("deck-glass") ? "promenade" : "pavilion",
  }));
  assert(cartSplats > 100000);
  await photograph("arrival");
  if (process.env.CASINO_VULKAN === "1") assert.deepEqual(size, [4096,2560]);
  await page.evaluate(() => {
    window.headings = new Set();
    window.nearby = [];
    window.pixels = [];
    window.framesAt = [performance.now()];
  });
  const start = { ticks, rows };
  for (let i = 0; i < 26; ++i) {
    await page.keyboard.press("x");
    await page.waitForTimeout(250);
  }
  const sample = await page.evaluate(() => {
    const times = [...window.framesAt, performance.now()];
    delete window.framesAt;
    const gaps = times.slice(1).map((t,i) => t-times[i]).sort((a,b) => a-b);
    const ms = times.at(-1) - times[0];
    return {
      headings: window.headings.size,
      guests: Math.max(...window.nearby),
      framesWithGuests: window.pixels.filter(n => n > 0).length,
      frames: window.nearby.length, ms: Math.round(ms),
      foregroundFPS: +(1000*window.nearby.length/ms).toFixed(1),
      gapP95ms: +gaps[Math.ceil(.95*gaps.length)-1].toFixed(1),
      gapMaxMs: +gaps.at(-1).toFixed(1),
    };
  });
  console.log(JSON.stringify({engine, backend, room, cartSplats, first, size, ...sample,
    ticks: ticks-start.ticks, rows: rows-start.rows, gaps, sockets}));
  assert(sample.headings >= 24);
  assert(sample.guests >= 25 && sample.framesWithGuests > 0);
  assert(ticks > start.ticks && rows > start.rows);
  await route("#cashierPlatform");
  await untilFrame(() => layer === 0);
  // The server moves the stop every 60 seconds. The selected route
  // visits a different salon on the next leg. No trip or reload needed.
  await page.waitForFunction(() => !window.exchange &&
    !document.querySelector("canvas[data-cart-splats]:not([hidden])"), null, {timeout:75000});
  assert.notDeepEqual(cart, first);
  await photograph("departure");
  console.log(JSON.stringify({ticks, rows, gaps, sockets, requests: requests.length, next: cart}));
  assert.equal(requests.length, 1);
  assert.equal(gaps, 0);
  assert.equal(sockets, 1);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
