// Exercise the two ends of MAP01 using the same register, keys and stock bridge as a player.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);

const [base, backend = "webgl2", pictures] = process.argv.slice(2);
if (!base || !["webgpu", "webgl2", "classic"].includes(backend))
  throw Error(
    "Pass the stock bridge URL, webgl2/webgpu/classic and an optional screenshot directory.",
  );
const flags =
  backend === "webgpu"
    ? [
        "--enable-unsafe-webgpu",
        "--use-angle=swiftshader",
        "--use-vulkan=swiftshader",
        "--enable-features=Vulkan",
        "--disable-gpu-watchdog",
      ]
    : [
        "--disable-webgpu",
        ...(backend === "classic" ? ["--disable-webgl"] : []),
      ];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true,
  args: ["--no-proxy-server", "--enable-unsafe-swiftshader", ...flags],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [],
    requests = [],
    sockets = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (backend === "classic") {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "gpu", { value: undefined });
      Object.defineProperty(
        HTMLCanvasElement.prototype,
        "transferControlToOffscreen",
        { value: undefined },
      );
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...opts) {
        return kind.includes("webgl")
          ? null
          : original.call(this, kind, ...opts);
      };
    });
  }
  page.context().on("request", (r) => requests.push(r.url()));
  page.on("websocket", (s) => sockets.push(s.url()));
  await page.addInitScript(() => {
    document.addEventListener("world:floor", ({ detail: d }) => {
      if (!d.self) return;
      const where = d.project(d.self, d.self);
      window.landingPose = {
        y: -where.z * 50,
        room: Number(d.room.number),
        tickX: d.self.x,
        tickY: d.self.y,
      };
    });
  });
  const url = new URL(base);
  url.searchParams.delete("renderer");
  await page.goto(url.href);
  await page.locator("#boardPacket").click();
  await page.waitForFunction(
    () =>
      window.landingPose &&
      +document.querySelector("#scene").dataset.frames > 1,
  );
  assert(
    !requests.some((u) => /\/(gilt-stair|moon-deck)\.spz$/.test(u)),
    "boarding loaded the two distant stair models",
  );
  const initial = await page.evaluate(() => window.landingPose.room);
  await page.locator("#directory").click();
  await page.locator("#lanternRoute").click();
  await page.waitForFunction(
    () => Math.abs(window.landingPose.y) > 3350,
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(700);
  const start = await page.evaluate(() => window.landingPose);
  assert.equal(start.room, initial, "guided approach crossed the threshold");
  const north = start.y > 0;
  const other = initial + (north ? -25 : 25);
  const hasSplats = backend !== "classic";
  const scene = page.locator("#scene");
  const mode = hasSplats ? "gaussian-splat-" + backend : "doom-software";
  assert.equal(await scene.getAttribute("data-renderer"), mode);
  if (hasSplats) {
    for (const file of ["gilt-stair.spz", "moon-deck.spz"])
      assert(
        requests.some((u) => u.endsWith(file)),
        file,
      );
  }
  if (pictures) await mkdir(pictures, { recursive: true });
  async function witness(isNorth) {
    if (!hasSplats) return;
    const name = isNorth ? "gilt-stair" : "moon-deck";
    await page.waitForFunction(
      (n) => document.querySelector("#scene").dataset.landing === n,
      name,
    );
    // Read the painted canvas, independently of the renderer label. The runner
    // underfoot is red damask on the gilt stair and jade on the moon deck.
    const color = await page.waitForFunction(
      (warm) => {
        const canvas = document.querySelector(".lantern-glass");
        if (!canvas || canvas.hidden) return false;
        const meter = new OffscreenCanvas(32, 20);
        const ctx = meter.getContext("2d");
        ctx.drawImage(canvas, 0, 0, 32, 20);
        const rgba = ctx.getImageData(15, 16, 2, 2).data;
        const red = rgba[0],
          green = rgba[1];
        return (
          rgba[3] > 180 &&
          (warm ? red > 1.4 * green : green > 1.2 * red) && [
            red,
            green,
            rgba[2],
          ]
        );
      },
      isNorth,
      { polling: 150, timeout: 20000 },
    );
    console.log(name, "rendered RGB", await color.jsonValue());
    if (pictures)
      await page.screenshot({
        path: pictures + "/" + name + ".jpg",
        quality: 90,
      });
  }
  await witness(north);
  await page.keyboard.press("v");
  assert.equal(await scene.getAttribute("data-renderer"), "doom-software");
  await page.keyboard.press("v");
  async function cross(key, room) {
    await page.keyboard.down(key);
    try {
      await page.waitForFunction((n) => window.landingPose.room === n, room, {
        polling: 20,
        timeout: 8000,
      });
    } finally {
      await page.keyboard.up(key);
    }
  }
  await cross("w", other);
  await witness(!north);
  await cross("s", initial);
  assert.equal(await page.evaluate(() => window.landingPose.room), initial);
  assert.equal(sockets.length, 1);
  assert.equal(new URL(sockets[0]).pathname, "/ws");
  assert.deepEqual(errors, []);
  console.log(
    mode,
    "crossed",
    initial,
    "→",
    other,
    "→",
    initial,
    "through one stock bridge connection",
  );
} finally {
  await browser.close();
}
