// Walk the real floor, buy a hand at each table, stand up and cross the return portal.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const [base, mode = "webgl2", photos] = process.argv.slice(2);
if (!base || !["classic", "webgl2", "webgpu"].includes(mode))
  throw Error("Supply a game URL, renderer and optional screenshot directory");
const flags =
  mode === "webgpu"
    ? [
        "--enable-unsafe-webgpu",
        "--use-angle=swiftshader",
        "--use-vulkan=swiftshader",
        "--enable-features=Vulkan",
      ]
    : ["--disable-webgpu"];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true,
  args: [
    "--no-proxy-server",
    "--enable-unsafe-swiftshader",
    "--disable-gpu-watchdog",
    ...flags,
  ],
});
const page = await browser.newPage({ viewport: { width: 1040, height: 650 } });
const sockets = [],
  faults = [];
page.on("websocket", (socket) => sockets.push(new URL(socket.url()).pathname));
page.on("pageerror", (e) => faults.push(e.message));
await page.addInitScript(() => {
  document.addEventListener("world:floor", ({ detail }) => {
    if (!detail.self) return;
    const pos = detail.project(detail.self, detail.self);
    window.tablePose = {
      x: pos.x * 50,
      y: -pos.z * 50,
      salon: detail.room.key,
      layer: detail.layer,
    };
  });
});
async function cross(key, predicate, arg) {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(predicate, arg, { polling: 20, timeout: 7000 });
  } finally {
    await page.keyboard.up(key);
  }
}
async function painted() {
  if (mode === "classic") return;
  const colors = await page.waitForFunction(
    () => {
      const glass = document.querySelector(".lantern-glass:not([hidden])");
      if (!glass || !document.body.classList.contains("splat-table"))
        return false;
      const ctx = new OffscreenCanvas(32, 20).getContext("2d");
      ctx.drawImage(glass, 0, 0, 32, 20);
      const pixels = ctx.getImageData(0, 0, 32, 20).data;
      const opaque = new Set();
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i + 3] > 160)
          opaque.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
      return opaque.size > 32 && opaque.size;
    },
    null,
    { polling: 150, timeout: 45000 },
  );
  assert((await colors.jsonValue()) > 32);
  assert.equal(
    await page.locator("#scene").getAttribute("data-renderer"),
    "gaussian-splat-" + mode,
  );
}
async function photograph(name) {
  if (!photos) return;
  // The worker presents asynchronously after the server confirms the seat.
  await page.waitForTimeout(300);
  await page.screenshot({ path: photos + "/" + name + ".jpg", quality: 87 });
}
try {
  const url = new URL(base);
  if (mode === "classic") url.searchParams.set("renderer", "classic");
  await page.goto(url.href);
  await page.locator("#boardPacket").click();
  await page.waitForFunction(
    () => window.tablePose && !document.querySelector("#pop").disabled,
  );
  if (photos) await mkdir(photos, { recursive: true });
  const start = await page.evaluate(() => window.tablePose);
  const rooms = [
    ["Hold’em Keep", "crown-keep"],
    ["Five-Card Front", "signal-yard"],
    ["The Widow’s Twenty-One", "winter-garden"],
  ];
  for (const [name, key] of rooms) {
    await page.locator("#directory").click();
    await page
      .getByRole("button", { name: "Walk to " + name, exact: true })
      .click();
    await page.locator('#scene[data-table-world="' + key + '"]').waitFor();
    await page.locator("#sit:visible").waitFor();
    await painted();
    const entrance = await page.evaluate(() => window.tablePose);
    await cross("d", (x) => window.tablePose.x > x + 12, entrance.x);
    assert.equal(
      await page.locator("#scene").getAttribute("data-table-world"),
      key,
    );
    await cross("a", (x) => window.tablePose.x <= x + 6, entrance.x);
    if (key === "winter-garden") {
      await page.keyboard.down("d");
      try {
        await page.waitForTimeout(700);
      } finally {
        await page.keyboard.up("d");
      }
      assert.equal(
        await page.locator("#scene").getAttribute("data-table-world"),
        key,
      );
    }
    if (await page.locator("#walkChair").isVisible())
      await page.locator("#walkChair").click();
    await page.locator("#sit:visible").waitFor();
    await photograph(key);
    if (key === "signal-yard") {
      await page.locator("#chairMark").click();
      await page.waitForFunction(
        () =>
          window.tablePose.y > 70 && !document.querySelector("#seat").hidden,
      );
    }
    await page.locator("#sit").click();
    if (key === "winter-garden") {
      await page.locator('#widowTable[data-phase="1"]').waitFor();
      await page.locator("#widowActions button").first().click();
      await page.locator('#widowActions button[data-key="s"]').waitFor();
      await painted();
      if (mode !== "classic") assert.equal(await page.locator(".hud").isVisible(), false);
      await photograph("seated-garden");
      await page.locator("#widowLeave").click();
      await page.getByRole("button", { name: /^Forfeit / }).click();
      await page.locator("#widowTable").waitFor({ state: "hidden" });
    } else {
      await page.locator("#solo").click();
      await page.locator("#actions button").first().waitFor();
      assert((await page.locator("#pokerMine .playingCard").count()) >= 2);
      await painted();
      if (key === "crown-keep") await photograph("seated-keep");
      await page.locator("#leave").click();
      await page.getByRole("button", { name: "Confirm forfeit" }).click();
      await page.locator("#returnPortal").waitFor();
    }
    assert.equal(
      await page.locator("#scene").getAttribute("data-table-world"),
      key,
    );
    if (key === "crown-keep") {
      // The underlying salon receives continuous movement in both directions across the arch.
      await cross(
        "s",
        () =>
          !document.querySelector("#scene").dataset.tableWorld &&
          window.tablePose.y < -276,
      );
      if (mode !== "classic")
        await page.waitForFunction(() => document.querySelector(".lantern-glass:not([hidden])")?.style.clipPath.startsWith("polygon"));
      await cross(
        "w",
        (k) => document.querySelector("#scene").dataset.tableWorld === k,
        key,
      );
    }
    if (key === "signal-yard") {
      await page.locator("#doorMark:visible").waitFor();
      if (mode !== "classic") {
        // The model leaves the arch open so the stock Doom frame shows through.
        await page.waitForFunction(() => {
          const c = document.querySelector(".lantern-glass:not([hidden])");
          if (!c) return false;
          const ctx = new OffscreenCanvas(64,40).getContext("2d");
          ctx.drawImage(c,0,0,64,40);
          const rgba = ctx.getImageData(12,12,40,12).data;
          let open = 0;
          for (let i=3; i<rgba.length; i+=4) if (rgba[i]<96) open++;
          return open >= 3 && open < 360;
        }, null, { polling: 150, timeout: 12000 });
      }
      await photograph("return-portal");
      await page.locator("#doorMark").click();
    } else await page.locator("#returnPortal").click();
    await page.waitForFunction(
      () =>
        !document.querySelector("#scene").dataset.tableWorld &&
        window.tablePose.y < -282,
    );
    const end = await page.evaluate(() => window.tablePose);
    assert.equal(end.salon, start.salon);
    assert.equal(end.layer, start.layer);
    console.log(key, "walked, seated, played and returned to", end.salon);
  }
  assert.deepEqual(sockets, ["/ws"]);
  assert.deepEqual(faults, []);
} catch (error) {
  console.error(
    "Last deck state",
    await page.evaluate(() => ({
      ...window.tablePose,
      scene: { ...document.querySelector("#scene").dataset },
      location: document.querySelector("#locationName").textContent,
      message: document.querySelector("#feedback").textContent,
    })),
  );
  throw error;
} finally {
  await browser.close();
}
