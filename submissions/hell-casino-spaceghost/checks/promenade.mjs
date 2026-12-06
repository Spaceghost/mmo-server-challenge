// Optional browser check. Install playwright-core and set CHROME_BIN to a Chromium executable.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const urls = process.argv.slice(2);
if (!urls.length) throw Error("Pass a challenge or WebRTC browser URL.");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true,
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage",
    "--no-proxy-server",
  ],
});
async function board(url, name) {
  const page = await browser.newPage({ viewport: { width: 720, height: 480 } });
  await page.addInitScript(() => {
    // Observe the real browser transports while leaving game messages untouched.
    window.gameTraffic = { aims: [], uses: 0, moves: 0, deals: 0, joins: 0 };
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(...args) {
        super(...args);
        window.gameTraffic.joins++;
        let pending = new Uint8Array();
        this.addEventListener("message", ({ data }) => {
          const incoming = new Uint8Array(data);
          const bytes = new Uint8Array(pending.length + incoming.length);
          bytes.set(pending);
          bytes.set(incoming, pending.length);
          const view = new DataView(bytes.buffer);
          let i = 0;
          while (i + 3 <= bytes.length) {
            const n = view.getUint16(i, true);
            if (i + n + 2 > bytes.length) break;
            if (bytes[i + 2] === 0xa2) window.gameTraffic.deals++;
            i += n + 2;
          }
          pending = bytes.slice(i);
        });
      }
      send(bytes) {
        const view = new DataView(bytes);
        for (
          let i = 0;
          i + 3 <= view.byteLength;
          i += 2 + view.getUint16(i, true)
        ) {
          const op = view.getUint8(i + 2);
          if (op === 0xa4)
            window.gameTraffic.aims.push(view.getUint32(i + 3, true));
          if (op === 3) window.gameTraffic.uses++;
          if (op === 2) window.gameTraffic.moves++;
        }
        return super.send(bytes);
      }
    };
    const Peer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Peer {
      createDataChannel(...args) {
        const dc = super.createDataChannel(...args);
        window.lobbyChannel = dc;
        return dc;
      }
    };
  });
  const link = new URL(url);
  link.searchParams.set("name", name);
  await page.goto(link.toString(), { waitUntil: "domcontentloaded" });
  await page.locator("#scene[data-renderer]").waitFor({ timeout: 40000 });
  assert.equal(await page.locator("form").count(), 0);
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Aboard",
  );
  await page.locator("#pop:enabled").waitFor({ timeout: 25000 });
  return page;
}
try {
  for (const base of urls) {
    const url = new URL(base);
    url.searchParams.set("room", "pop-check-" + Date.now().toString(36));
    const a = await board(url, "Belle"),
      b = await board(url, "Jules");
    try {
      for (const p of [a, b])
        await p.waitForFunction(
          () => parseInt(document.querySelector("#guests").textContent) >= 2,
        );
      const rtc =
        (await a.locator("#floorStatus").innerText()) === "Lobby online";
      if (rtc) {
        const number = String(120000 + Math.floor(Math.random() * 800000));
        async function passage(p) {
          await p.locator("#directory").dispatchEvent("click");
          for (const d of number)
            await p
              .locator("#digits button")
              .getByText(d, { exact: true })
              .dispatchEvent("click");
          await p.locator("#goRoom").dispatchEvent("click");
          await p.waitForFunction(
            (n) =>
              new URL(location.href).searchParams.get("room") ===
                "salon-" + n &&
              document.querySelector("#floorStatus").textContent ===
                "Lobby online",
            number,
            { timeout: 25000 },
          );
        }
        await passage(a);
        await passage(b);
        const roomA = new URL(a.url()).searchParams,
          roomB = new URL(b.url()).searchParams;
        assert.equal(roomA.get("deck"), roomB.get("deck"));
        assert.equal(roomA.get("room"), roomB.get("room"));
        await a.waitForFunction(
          () => parseInt(document.querySelector("#guests").textContent) === 2,
        );
        assert.equal(await a.evaluate(() => window.gameTraffic.joins), 1);
      }
      // Repeat only until the first lossy event arrives. This also tolerates a lost initial status.
      await a.waitForFunction(
        () => {
          if (
            document
              .querySelector("#popStatus")
              .textContent.startsWith("You popped")
          )
            return true;
          document.body.dispatchEvent(
            new KeyboardEvent("keydown", { key: "f", bubbles: true }),
          );
          return false;
        },
        null,
        { polling: 450, timeout: 6500 },
      );
      await b
        .getByText(/showered you with confetti/)
        .waitFor({ timeout: 15000 });
      await b.locator("#pop").dispatchEvent("click");
      await a.getByText(/showered you with confetti/).waitFor();
      for (const p of [a, b])
        assert.equal(await p.locator("#bank").innerText(), "100");
      for (const p of [a, b]) {
        await p.locator("#holdTab").dispatchEvent("click");
        await p.locator("#sit:visible").waitFor({ timeout: 25000 });
      }
      await a.locator("#sit").dispatchEvent("click");
      await a.locator("#solo:visible:enabled").waitFor();
      await a.locator("#solo").dispatchEvent("click");
      await a.locator("#pop:disabled").waitFor();
      assert.equal(await a.locator("#popStatus").innerText(), "");
      await b.locator("#pop").dispatchEvent("click");
      await b.waitForTimeout(600);
      assert.equal(await a.locator("#popStatus").innerText(), "");
      assert.equal(await a.locator("#bank").innerText(), "75");
      const traffic = await a.evaluate(() => window.gameTraffic);
      assert(traffic.uses > 0);
      if (rtc) {
        assert(traffic.aims.every((id) => id === 0));
        assert.equal(traffic.moves, 0);
        await a.evaluate(() => window.lobbyChannel.close());
        await a.getByText("Lobby reconnecting", { exact: true }).waitFor();
      } else {
        assert(traffic.aims.some((id) => id > 0));
        assert(traffic.moves > 0);
      }
      await a.locator("#actions button:enabled").first().dispatchEvent("click");
      await a.waitForFunction(
        (old) => window.gameTraffic.deals > old,
        traffic.deals,
      );
      console.log(
        base,
        rtc ? "WebRTC" : "Challenge",
        "two-way confetti, seated protection, unchanged chip racks and live table decision passed",
      );
    } finally {
      await a.close();
      await b.close();
    }
  }
} finally {
  await browser.close();
}
