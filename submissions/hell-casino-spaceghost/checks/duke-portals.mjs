// Walk through both bubbles using the public player's real keyboard or touch pad.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, photos] = process.argv.slice(2);
if (!base) throw Error("Supply the game URL and an optional screenshot directory.");
if (photos) await mkdir(photos, { recursive: true });
const gpu = process.env.PORTAL_WEBGPU === "1";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--no-proxy-server", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog", ...(gpu
    ? ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"]
    : ["--disable-webgpu"])],
});
const errors = [], arenaPackets = [];
let frames = 0;

async function board({ touch = false, renderer, blockMap = false, mapRequest } = {}) {
  const page = await browser.newPage({ hasTouch: touch, isMobile: touch,
    viewport: touch ? { width: 390, height: 780 } : { width: 960, height: 600 } });
  page.setDefaultTimeout(gpu ? 35000 : 20000);
  page.on("pageerror", e => errors.push(e.message));
  page.on("websocket", ws => {
    if (new URL(ws.url()).pathname !== "/ws") return;
    let rest = Buffer.alloc(0);
    ws.on("framesent", ({payload}) => {
      rest = Buffer.concat([rest, Buffer.from(payload)]);
      while (rest.length >= 3) {
        const size = rest.readUInt16LE(0) + 2;
        if (rest.length < size) break;
        if (rest[2] === 0xac) arenaPackets.push(rest[2]);
        rest = rest.subarray(size);
      }
    });
  });
  await page.addInitScript(() => {
    window.openedCard = false;
    new MutationObserver(ms => {
      if (ms.some(m => m.target.id === "ringBill" && m.attributeName === "open")) window.openedCard = true;
      if (ms.some(m => m.target.id === "ringHud" && m.attributeName === "hidden") &&
          document.querySelector("#ringHud").hidden) window.returnPose = window.deckPose;
    }).observe(document, {subtree: true, attributes: true, attributeFilter: ["open", "hidden"]});
    document.addEventListener("world:floor", ({detail: d}) => {
      if (!d.self) return;
      const p = d.project(d.self, d.self);
      window.deckPose = {x: p.x * 50, y: -p.z * 50, room: d.room.key, layer: d.layer};
    });
  });
  const url = new URL(base);
  url.searchParams.set("room", "salon-" + (1000000 + Math.floor(Math.random() * 8000000)));
  if (renderer) url.searchParams.set("renderer", renderer);
  if (mapRequest) await page.route("**/build-engine/hellboat.grp.gz", mapRequest);
  if (blockMap) await page.route("**/build-engine/hellboat.grp.gz", r => r.abort());
  await page.goto(url.href);
  if (touch) await page.locator("#boardPacket").tap();
  else {
    await page.locator("#boardPacket").waitFor();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
  }
  await page.waitForFunction(() => window.deckPose && document.querySelector("#bank").textContent === "100");
  await page.locator('#scene[data-bubbles~="boarding"][data-bubbles~="lantern"]').waitFor();
  return page;
}
async function movement(page, touch) {
  if (!touch) return (key, down) => down ? page.keyboard.down(key) : page.keyboard.up(key);
  const device = await page.context().newCDPSession(page);
  return async (key, down) => {
    const r = await page.locator('#pad [data-key="' + key + '"]').boundingBox();
    assert(r, "touch movement pad is visible");
    await device.send("Input.dispatchTouchEvent", {type: down ? "touchStart" : "touchEnd",
      touchPoints: down ? [{x: r.x + r.width / 2, y: r.y + r.height / 2}] : []});
  };
}
const pose = page => page.evaluate(() => window.deckPose);
async function align(page, move, x) {
  // A core tick can strafe 28 Doom units. Release a short real key/pad
  // press before inspecting the next server pose, even on a slow renderer.
  for (let i = 0; i < 22; i++) {
    const dx = x - (await pose(page)).x;
    if (Math.abs(dx) < 24) return;
    const key = dx > 0 ? "d" : "a";
    await move(key, true);
    await new Promise(resolve => setTimeout(resolve, Math.abs(dx) > 80 ? 90 : 40));
    await move(key, false);
    await page.waitForTimeout(155);
  }
  throw Error("Could not align with bubble at " + x + " from " + JSON.stringify(await pose(page)));
}
async function cross(page, move, key, until, linger = 0) {
  await move(key, true);
  try {
    await page.waitForFunction(until, null, {polling: 10});
    if (linger) await page.waitForTimeout(linger);
  } catch (cause) {
    const state = await page.evaluate(() => ({deck: window.deckPose, view: {...document.querySelector("#scene").dataset},
      target: document.querySelector("#ringTarget").textContent, notice: document.querySelector("#bubbleNotice").textContent}));
    throw Error("Walking with " + key + " stopped at " + JSON.stringify(state), {cause});
  } finally { await move(key, false); }
}
async function cameraRoll(page, work) {
  if (!photos) return work();
  let running = true;
  const record = async () => {
    while (running) {
      await page.screenshot({ path: photos + "/" + String(frames++).padStart(3, "0") + ".jpg", quality: 90 });
      await page.waitForTimeout(90);
    }
  };
  const done = record();
  try { await work(); } finally { running = false; await done; }
}
async function walkGame(mode, {touch = false, retry = false, renderer, aisle = false} = {}) {
  const page = await board({touch, renderer, blockMap: retry});
  const move = await movement(page, touch);
  const start = await pose(page);
  if (aisle) {
    // On the surface the inward half of a sideways view still sees the destination.
    const projected = await page.evaluate(async () => {
      const {filmOutline, bubbleRadius, bubbleEye} = await import("/arena/bubbles.js");
      const ctx = document.createElement("canvas").getContext("2d");
      const camera = {x: 0, y: -bubbleRadius, h: bubbleEye, yaw: 1.6, horizon: 0};
      const outline = filmOutline(camera, {x: 0, y: 0});
      return [ctx.isPointInPath(outline.path, 60, 200), ctx.isPointInPath(outline.path, 580, 200)];
    });
    assert.deepEqual(projected, [true, false]);
    await align(page, move, 0);
    await cross(page, move, "w", () => window.deckPose.y > 75);
    await cross(page, move, "s", () => window.deckPose.y < -110);
    assert(await page.locator("#ringHud").isHidden(), "the aisle between entrances stays public");
  }
  await cameraRoll(page, async () => {
    if (photos) await page.waitForTimeout(450);
    await align(page, move, mode === "boarding" ? -64 : 64);
    if (renderer !== "classic") {
      // Stage on the near side in short strides. A software GPU can spend
      // several location ticks drawing one frame while the touch pad is down.
      for (let i = 0; i < 20 && (await pose(page)).y < -105; i++) {
        await move("w", true);
        await new Promise(resolve => setTimeout(resolve, 45));
        await move("w", false);
        await page.waitForTimeout(140);
      }
      // Verify the project's real splat layer in the window while the passenger
      // is still on the public side and the private game's clock has not started.
      try {
        await page.locator('#scene[data-bubble-splats="' + (gpu ? "webgpu" : "webgl2") + '"]').waitFor();
      } catch (cause) {
        const view = await page.locator("#scene").evaluate(el => ({...el.dataset}));
        throw Error("Waiting for a splat window at " + JSON.stringify({pose: await pose(page), view}), {cause});
      }
      assert(await page.locator("#ringHud").isHidden());
    }
    if (retry) {
      await cross(page, move, "w", () => document.querySelector("#bubbleNotice").textContent.includes("could not open"));
      assert(await page.locator("#ringHud").isHidden());
      await page.unroute("**/build-engine/hellboat.grp.gz");
      await cross(page, move, "s", () => window.deckPose.y < -95);
    }
    await cross(page, move, "w", () => !document.querySelector("#ringHud").hidden, 320);
    const entry = await pose(page);
    const ring = mode === "boarding" ? "boiler-ring" : "moonwake-ring";
    await page.locator('#scene[data-renderer="jfbuild-software"][data-level="HELLBOAT.MAP"][data-ring-key="' + ring + '"]').waitFor();
    if (renderer !== "classic") await page.locator('#scene[data-ring-splats="' + (gpu ? "webgpu" : "webgl2") + '"]').waitFor();
    await page.waitForFunction(() => parseInt(document.querySelector("#theirHP").textContent) > 0);
    assert.equal(await page.locator("#ringPot").textContent(), mode === "boarding" ? "Boarding Party" : "Last Lantern");
    if (!touch) {
      await page.keyboard.down("f");
      await page.waitForTimeout(460);
      await page.keyboard.up("f");
      // Turn until the return bubble is directly in the crosshair, then walk into the view.
      await cross(page, move, "x", () => document.querySelector("#ringTarget").textContent === "Promenade");
      await page.locator('#scene[data-bubbles="promenade"]').waitFor();
      if (photos) await page.waitForTimeout(400);
    }
    await cross(page, move, touch ? "s" : "w", () => document.querySelector("#ringHud").hidden);
    await page.locator("#scene:not([data-ring-key])").waitFor();
    await page.getByText(/Back on the promenade ·/).waitFor();
    // A held key continues moving after return. Sample the actual crossing,
    // before a slow browser can deliver the test driver's keyup/touchend.
    const end = await page.evaluate(() => window.returnPose);
    assert.equal(end.room, start.room);
    assert.equal(end.layer, start.layer);
    assert(Math.hypot(end.x - entry.x, end.y - entry.y) < 45, "back at the held public position " + JSON.stringify({entry, end}));
    assert.equal(await page.locator("#bank").textContent(), "100");
    assert.equal(await page.evaluate(() => window.openedCard), false, "a crossing never opened a dialog");
    if (photos) await page.waitForTimeout(480);
  });
  await page.close();
  console.log(mode, touch ? "touch pad" : "keyboard", renderer || "auto", retry ? "with native-map retry" : "", "passed");
}
try {
  await walkGame("boarding", {aisle: true, renderer: gpu ? "splat" : undefined});
  await walkGame("lantern", {renderer: "build"});
  if (!photos) {
    await walkGame("lantern", {touch: true});
    await walkGame("boarding", {renderer: "classic", retry: true});
    let releaseMap;
    const pending = new Promise(resolve => { releaseMap = resolve; });
    const waiting = await board({renderer: "classic", mapRequest: async route => {
      await pending;
      await route.continue();
    }});
    const move = await movement(waiting, false);
    await align(waiting, move, -64);
    await cross(waiting, move, "w", () => document.querySelector("#bubbleNotice").textContent.startsWith("Opening"));
    await cross(waiting, move, "s", () => document.querySelector("#bubbleNotice").textContent === "Back on the promenade." && window.deckPose.y < -95);
    releaseMap();
    await cross(waiting, move, "w", () => !document.querySelector("#ringHud").hidden);
    await waiting.locator('#scene[data-level="HELLBOAT.MAP"][data-ring-key="boiler-ring"]').waitFor();
    await waiting.close();
    // The optional directory walks the same floor and crosses the actual shell.
    const guided = await board({renderer: "classic"});
    await guided.locator("#dukeShortcut").click();
    await guided.locator('#dukeRoutes button[data-duke="lantern"]').click();
    await guided.locator('#scene[data-ring-key="moonwake-ring"][data-level="HELLBOAT.MAP"]').waitFor();
    assert.equal(await guided.evaluate(() => window.openedCard), false);
    await guided.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(arenaPackets, []);
  console.log("Walk-through bubbles, private combat and same-deck returns passed.");
} finally { await browser.close(); }
