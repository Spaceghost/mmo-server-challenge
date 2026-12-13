// Board through the public entrance and use both doors with ordinary player controls.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, photos] = process.argv.slice(2);
if (!base) throw Error("Supply the game URL and an optional screenshot directory.");
if (photos) await mkdir(photos, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ["--no-proxy-server", "--disable-webgpu", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog"],
});
const errors = [];
let frame = 0;
async function record(page, count) {
  if (!photos) return;
  for (let i = 0; i < count; i++) {
    await page.screenshot({ path: photos + "/" + String(frame++).padStart(3, "0") + ".jpg", quality: 90 });
    await page.waitForTimeout(80);
  }
}
async function board(touch = false, renderer) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 780 } : { width: 960, height: renderer ? 390 : 600 },
    hasTouch: touch,
  });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    document.addEventListener("world:floor", ({ detail: d }) => {
      if (!d.self) return;
      const p = d.project(d.self, d.self);
      window.deckPose = { x: p.x * 50, y: -p.z * 50, room: d.room.key, layer: d.layer };
    });
  });
  const url = new URL(base);
  if (renderer) url.searchParams.set("renderer", renderer);
  url.searchParams.set("room", "salon-" + (1000000 + Math.floor(Math.random() * 8000000)));
  await page.goto(url.href);
  await page.locator("#boardPacket").click();
  await page.waitForFunction(
    () => window.deckPose && document.querySelector("#bank").textContent === "100",
  );
  for (const id of ["boardingDoor", "lanternDoor", "dukeShortcut"]) {
    const el = page.locator("#" + id);
    await el.waitFor({ state: "visible" });
    const r = await el.boundingBox();
    assert(r.x >= 0 && r.x + r.width <= page.viewportSize().width + 1, id + " fits at boarding");
    await page.waitForFunction((id) => {
      const button = document.getElementById(id),
        rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }, id);
  }
  return page;
}
const pose = (page) => page.evaluate(() => window.deckPose);
async function offer(page, mode) {
  await page.locator("#ringBill[open]").waitFor();
  assert.equal(await page.locator("#ringEvent").inputValue(), mode);
  assert.equal(await page.locator("#ringEngine").inputValue(), "build");
  assert.match(await page.locator("#ringBillPlace").textContent(), /Duke Nukem 3D/);
  assert.equal(await page.locator("#ringEnter").textContent(), "Play in Duke 3D");
  for (const id of ["ringEventChoice", "ringEngineChoice", "ringBuyIn"])
    assert(!(await page.locator("#" + id).isVisible()), id);
  const p = await pose(page);
  assert(Math.hypot(p.x - (mode === "boarding" ? -64 : 64), p.y - 25) <= 62);
  return p;
}
async function playing(page, key) {
  await page
    .locator(
      '#scene[data-level="HELLBOAT.MAP"][data-renderer="jfbuild-software"][data-ring-key="' + key + '"]',
    )
    .waitFor();
  await page.locator('#scene[data-ring-splats="webgl2"]').waitFor();
  await page.waitForFunction(() => Number.parseInt(document.querySelector("#theirHP").textContent) > 0);
  assert.equal(await page.locator("#bank").textContent(), "100");
  assert(!(await page.locator("#dukeShortcut").isVisible()));
}
async function back(page, entry) {
  await page.locator("#ringBreak").click();
  await page.getByRole("button", { name: "End drill", exact: true }).click();
  await page.getByRole("button", { name: "Back to deck", exact: true }).click();
  await page.locator("#scene:not([data-ring-key])").waitFor();
  await page.waitForTimeout(350);
  assert(!(await page.locator("#ringBill").isVisible()));
  const p = await pose(page);
  assert.equal(p.room, entry.room);
  assert.equal(p.layer, entry.layer);
  assert(Math.hypot(p.x - entry.x, p.y - entry.y) < 35);
  assert.equal(await page.locator("#bank").textContent(), "100");
}
try {
  const desktop = await board();
  const calls = [];
  desktop.on("request", (r) => calls.push(new URL(r.url()).pathname));
  await record(desktop, 7);
  await desktop.locator("#boardingDoor").click();
  if (photos)
    for (let i = 0; i < 12 && !(await desktop.locator("#ringBill").isVisible()); i++)
      await record(desktop, 1);
  const entry = await offer(desktop, "boarding");
  await desktop.locator("#ringLoadout").selectOption("5");
  await record(desktop, 5);
  // A missing native map must keep the guest at the entrance and allow a retry.
  await desktop.route("**/build-engine/hellboat.grp.gz", (route) => route.abort(), { times: 1 });
  await desktop.locator("#ringEnter").click();
  await desktop.getByText(/engine or map could not load/).waitFor();
  assert(!(await desktop.locator("#ringHud").isVisible()));
  await desktop.locator("#ringEnter").click();
  await playing(desktop, "boiler-ring");
  assert(calls.some((p) => p.endsWith("/build-engine/hellboat.grp.gz")));
  assert(calls.some((p) => p.endsWith("/build-engine/engine.wasm")));
  await record(desktop, 6);
  await desktop.keyboard.down("Space");
  await desktop.waitForFunction(() => document.querySelector("#theirHP").textContent === "1 aboard");
  await desktop.keyboard.up("Space");
  await record(desktop, 6);
  await back(desktop, entry);
  await desktop.getByRole("button", { name: "Duke Nukem 3D portals" }).click();
  await record(desktop, 6);
  await desktop.locator('#dukeRoutes [data-duke="lantern"]').click();
  const second = await offer(desktop, "lantern");
  await desktop.locator("#ringEnter").click();
  await playing(desktop, "moonwake-ring");
  await record(desktop, 8);
  await back(desktop, second);
  await desktop.close();

  const phone = await board(true);
  // Tap the painted doorway itself below its nameplate.
  const scene = await phone.locator("#scene").boundingBox();
  const p = await pose(phone),
    depth = 25 - p.y;
  await phone.touchscreen.tap(
    scene.x + scene.width * (0.5 + (64 - p.x) / (2 * depth)),
    scene.y + scene.height * 0.5,
  );
  const mobileEntry = await offer(phone, "lantern");
  await phone.locator("#ringEnter").tap();
  await playing(phone, "moonwake-ring");
  await back(phone, mobileEntry);
  await phone.locator("#dukeShortcut").tap();
  await phone.locator('#dukeRoutes [data-duke="lantern"]').tap();
  await offer(phone, "lantern");
  await phone.locator("#ringClose").tap();
  await phone.close();

  const walker = await board(false, "build");
  await walker.locator('#scene[data-renderer="jfbuild-software"]').waitFor();
  await walker.locator("#scene").focus();
  if ((await pose(walker)).x > -47) {
    await walker.keyboard.down("a");
    await walker.waitForFunction(() => window.deckPose.x < -47);
    await walker.keyboard.up("a");
  }
  await walker.keyboard.down("w");
  await offer(walker, "boarding");
  await walker.keyboard.up("w");
  await walker.keyboard.press("Escape");
  await walker.waitForTimeout(350);
  assert(!(await walker.locator("#ringBill").isVisible()));
  await walker.locator("#dukeShortcut").click();
  await walker.locator('#dukeRoutes [data-duke="boarding"]').click();
  const buildEntry = await offer(walker, "boarding");
  await walker.locator("#ringEnter").click();
  await playing(walker, "boiler-ring");
  await back(walker, buildEntry);
  assert.equal(await walker.locator("#scene").getAttribute("data-renderer"), "jfbuild-software");
  await walker.close();

  const joining = await browser.newPage({ viewport: { width: 960, height: 600 } });
  joining.setDefaultTimeout(30000);
  joining.on("pageerror", (e) => errors.push(e.message));
  const heldFrames = [];
  let release;
  await joining.routeWebSocket("**/ws", (client) => {
    const server = client.connectToServer();
    let held = true;
    server.onMessage((message) => (held ? heldFrames.push(message) : client.send(message)));
    release = () => {
      held = false;
      for (const frame of heldFrames) client.send(frame);
    };
  });
  await joining.goto(base);
  await joining.locator("#boardPacket").click();
  await joining.locator("#lanternDoor").click();
  assert.equal(await joining.locator("#lanternDoor").getAttribute("aria-busy"), "true");
  assert(!(await joining.locator("#ringBill").isVisible()));
  release();
  await joining.getByRole("button", { name: "Play in Duke 3D" }).waitFor();
  assert.equal(await joining.locator("#ringEvent").inputValue(), "lantern");
  assert.deepEqual(errors, []);
  console.log(
    "Both boarding doors, walk-up and touch entry, an early click during connection, native-map retry, WebGL2 ring splats, combat and same-deck returns passed.",
  );
} finally {
  await browser.close();
}
