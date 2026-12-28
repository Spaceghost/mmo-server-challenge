// Exercise the real WAD and shader without sending movement to the game.
// readPixels follows a forced draw in this turn, before the buffer is presented.
import assert from "node:assert/strict";
import { graphicsArgs } from "./graphics.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base] = process.argv.slice(2);
if (!base) throw Error("Pass the game URL on a local bridge");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, args: graphicsArgs("webgl2"),
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let images = 0;
  await page.route("**/waterline.webp", r => ++images === 1 ? r.continue() : r.abort());
  const url = new URL("/river-test", base);
  await page.route(url.href, r => r.fulfill({ contentType: "text/html", body: "<!doctype html><body>" }));
  await page.goto(url.href);
  const result = await page.evaluate(async () => {
    const [{ default: createDoom }, { resources }, { mapBytes, deck }, { waterline }] = await Promise.all([
      import("/doom/engine.js"), import("/doom/resources.js"), import("/map.js"), import("/lantern/waterline.js"),
    ]);
    const [d, wad] = await Promise.all([createDoom(), resources(mapBytes)]);
    d.FS.writeFile("/doom2.wad", new Uint8Array(wad));
    d._casino_boot();
    if (!d._casino_tick()) throw Error("No MAP01");
    const anchor = document.createElement("canvas");
    document.body.append(anchor);
    const river = waterline({ capture: true });
    const frame = (mode = 14) => {
      d._casino_frame(mode | 2048);
      const ptr = d._casino_sky();
      return ptr ? new Uint8Array(d.HEAPU8.buffer, ptr, 640*400) : null;
    };
    const pose = (x,y,a) => {
      if (!deck.nav.canWalk(x,y)) throw Error("Off the promenade");
      d._casino_pose(x,y,a);
    };
    const counts = [];
    pose(0,-165,90);
    if (river.draw(anchor, frame(), 0, 640)) throw Error("Loaded on boarding");
    if (performance.getEntriesByName(new URL("/lantern/waterline.webp", location.href).href).length)
      throw Error("Unexpected preload");
    pose(1820,3104,0);
    d._casino_frame(14);
    if (d._casino_sky()) throw Error("Legacy frame captured a sky");
    const east = frame().slice();
    if (!east[250] || east[251]) throw Error("Overpainted the top of the brass rail");
    d._casino_peer(0,1870,3104,1,1);
    const active = frame(13);
    if (active.some((v,i) => v !== east[i])) throw Error("The visitor changed a sky column");
    d._casino_peer(0,0,0,0,0);
    d._casino_map(1);
    if (frame()) throw Error("Sky on automap");
    d._casino_map(0);
    d._casino_table(1);
    if (frame()) throw Error("Sky over table");
    d._casino_table(0);
    const pause = () => new Promise(r => setTimeout(r, 50));
    const draw = (mask, yaw, pixels = 640) => river.draw(anchor, mask, yaw, pixels);
    const turn = Math.PI/2;
    for (let i=0; !draw(east, turn); ++i) {
      if (i > 300) throw Error("The shore never appeared");
      await pause();
    }
    const canvas = anchor.previousElementSibling, gl = canvas.getContext("webgl2");
    if (!canvas.classList.contains("waterline") || canvas.width !== 640 || canvas.height !== 400)
      throw Error("Expected a 1:1 mask");
    function read(mask, record=true) {
      const out = new Uint8Array(640*400*4);
      gl.readPixels(0,0,640,400,gl.RGBA,gl.UNSIGNED_BYTE,out);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Could not read the sky");
      let count = 0;
      for (let i=0; i<mask.length; i++) {
        const x = i % 640, y = 399 - Math.floor(i/640);
        if (out[i*4+3] !== mask[x*400+y]) throw Error("Mask mismatch at "+x+","+y);
        if (out[i*4+3]) count++;
      }
      if (record) counts.push(count);
      return out;
    }
    const moon = read(east);
    // Turn through both joins. The heading must wrap with one moon per turn.
    draw(east, -turn);
    const town = read(east);
    draw(east, turn + 2*Math.PI);
    const again = read(east);
    let changed = 0, worst = 0;
    for (let i=0; i<moon.length; i++) {
      if (Math.abs(moon[i] - town[i]) > 20) changed++;
      worst = Math.max(worst, Math.abs(moon[i] - again[i]));
    }
    // One frame of the recorder, with the mask from the live engine.
    // Only the water below the horizon may change over time. Disable
    // motion again and verify the original image byte for byte.
    function exposed(seconds, x=1820) {
      const camera = { x, y:3104, h:41 };
      if (!river.draw(anchor, east, turn, 640, {camera,seconds}) || !river.ready())
        throw Error("Missing reflection");
      return read(east, false);
    }
    const crest = exposed(.25), trough = exposed(.66);
    const moved = exposed(.25,1828);
    const repeated = exposed(.25), still = exposed(null);
    let ripples = 0, parallax = 0;
    for (let i=0; i<moon.length; i++) {
      const above = i >= 200*640*4;
      if (still[i] !== moon[i] || repeated[i] !== crest[i]) throw Error("Non-repeatable exposure");
      if (above && (crest[i] !== moon[i] || trough[i] !== moon[i] || moved[i] !== moon[i]))
        throw Error("Waves above the horizon");
      if (Math.abs(crest[i]-trough[i]) > 3) ++ripples;
      if (Math.abs(crest[i]-moved[i]) > 3) ++parallax;
    }
    pose(1880,3104,0);
    const rail = frame(13);
    draw(rail, turn);
    read(rail);
    if (draw(null,turn) || !canvas.hidden) throw Error("Visible without sky");
    if (!draw(rail,turn,1500) || canvas.hidden || canvas.width < 960)
      throw Error("Failed to reopen after a resize");
    const loss = gl.getExtension("WEBGL_lose_context");
    if (loss) {
      loss.loseContext();
      await pause();
      if (draw(rail,turn) || canvas.isConnected) throw Error("Lost device covered the native engine");
    } else river.hide();
    // The second painter sees a refused download. Keep the native pixels
    // and avoid issuing a request every frame.
    const blocked = waterline();
    for (let i=0; i<12; i++) {
      if (blocked.draw(anchor, rail, turn, 640)) throw Error("Accepted missing art");
      await pause();
    }
    return { counts, changed, worst, ripples, parallax, lost: !!loss };
  });
  assert.equal(images, 2);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.counts, [153380,153380,153380,176124]);
  assert(result.changed > 100000, "Banks should differ");
  assert(result.worst <= 1, "Full turn should agree to one byte");
  console.log(result);
  assert(result.ripples > 1000 && result.parallax > 500, "Expected ripples with time and camera motion");
} finally {
  await browser.close();
}
