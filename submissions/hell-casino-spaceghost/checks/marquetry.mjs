// Compare the browser pass to the actual Doom spans. Read before the
// compositor presents the drawing buffer, using a new pose for each read.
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
  const errors = [], fetches = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => {
    const name = new URL(req.url()).pathname.split("/").pop();
    if (/^(HC[A-Z]+|footlights|waterline)\.webp$/.test(name)) fetches.push(name);
  });
  // A missing patch must not suppress other surfaces or change the mask.
  await page.route("**/HCPLANK.webp", r =>
    fetches.filter(name => name === "HCPLANK.webp").length === 1 ? r.continue() : r.abort());
  const url = new URL("/flat-test", base);
  await page.route(url.href, r => r.fulfill({contentType:"text/html", body:"<!doctype html><body>"}));
  await page.goto(url.href);
  const result = await page.evaluate(async () => {
    const [{default: createDoom}, {resources}, {mapBytes}, {waterline}] = await Promise.all([
      import("/doom/engine.js"), import("/doom/resources.js"), import("/map.js"), import("/lantern/waterline.js"),
    ]);
    const [d, wad] = await Promise.all([createDoom(), resources(mapBytes)]);
    d.FS.writeFile("/doom2.wad", new Uint8Array(wad));
    d._casino_boot();
    if (!d._casino_tick()) throw Error("No MAP01");
    const anchor = document.createElement("canvas");
    document.body.append(anchor);
    const capture = (mode = 14) => {
      d._casino_frame(mode | 4096);
      const ptr = d._casino_floor();
      return ptr ? new Uint8Array(d.HEAPU8.buffer, ptr,640*400).slice() : null;
    };
    function pose(x,y) {
      const h = d._casino_pose(x,y,90);
      d._casino_frame(14 | 2048);
      if (d._casino_floor() || d._casino_finishes()) throw Error("Floor on a legacy frame");
      const mask = capture();
      const finishes = d._casino_finishes();
      if (!mask || !finishes || d._casino_sky()) throw Error("Missing floor");
      return {x,y,h,mask,finishes};
    }
    const planks = pose(-1936,-2448);
    d._casino_peer(0,-1936,-2372,1,1);
    if (capture(13).some((v,i) => v !== planks.mask[i])) throw Error("Visitor clipped the floor");
    d._casino_peer(0,0,0,0,0);
    d._casino_map(1);
    if (capture()) throw Error("Floor on automap");
    d._casino_map(0);
    d._casino_table(1);
    if (capture()) throw Error("Floor over table");
    d._casino_table(0);
    const plate = waterline(), pause = () => new Promise(r => setTimeout(r,40));
    function read(pass, camera, x) {
      const {mask,y,h,finishes} = camera;
      if (pass.draw(anchor, mask, 0, 640, {camera:{x,y,h}, sky:false, finishes}))
        throw Error("A floor-only draw replaced the sky");
      const canvas = anchor.previousElementSibling;
      if (!canvas || canvas.hidden) return null;
      if (canvas.width !== 640 || canvas.height !== 400) throw Error("Not a native size mask");
      const gl = canvas.getContext("webgl2");
      const data = new Uint8Array(640*400*4);
      gl.readPixels(0,0,640,400,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Could not read a frame");
      return data;
    }
    const counts = new Array(6).fill(0);
    async function coverage(pass, camera, skip = 0) {
      for (let i=0; i<250; ++i) {
        const data = read(pass,camera,camera.x+i*.02);
        let waiting = !data;
        if (data) for (let k=0; k<camera.mask.length; ++k) {
          const code = camera.mask[k], layer = code & 7;
          const offset = 4*((399-k%400)*640+Math.floor(k/400));
          const alpha = data[offset+3];
          if (code && (layer < 1 || layer > 6 || !(camera.finishes & 1<<(layer-1))))
            throw Error("Unexpected material "+code);
          if (!code || layer === skip) {
            if (alpha) throw Error("Painted outside a loaded flat");
          } else if (!alpha) waiting = true;
          else if (alpha < 233 || alpha > 236) throw Error("Unexpected opacity "+alpha);
        }
        if (!waiting) {
          for (const code of camera.mask) if (code && (code&7) !== skip) ++counts[(code&7)-1];
          return;
        }
        await pause();
      }
      throw Error("Unpainted spans at "+[camera.x,camera.y]);
    }
    await coverage(plate,planks);
    if (performance.getEntriesByType("resource").some(r => /\/HC(?!PLANK)/.test(r.name)))
      throw Error("Requested unseen finishes");

    // A lateral step of 23 pixels at this depth must move the grain by
    // 23 pixels. View-dependent illumination can still change slightly.
    const line = 50, shift = 23, before = read(plate, planks, planks.x);
    const after = read(plate, planks, planks.x+shift*planks.h/(200-line-.5));
    let aligned = 0, fixed = 0, n = 0;
    for (let x=0; x<640-shift; x++) {
      const k = (640*line+x)*4;
      if (!before[k+3] || !before[k+shift*4+3]) continue;
      for (let j=k; j<k+3; j++) {
        aligned += Math.abs(before[j+shift*4]-after[j]);
        fixed += Math.abs(before[j]-after[j]);
        ++n;
      }
    }
    for (const q of [[-464,-1808], [-1872,-272], [-48,1552], [1744,-1584], [-1040,-2448]])
      await coverage(plate,pose(...q));
    plate.hide();
    const fresh = waterline();
    const mixed = pose(-1040,-2448);
    if ((mixed.finishes & 33) !== 33) throw Error("Expected contiguous iron and teak");
    await coverage(fresh,mixed,1);
    return {counts,n,aligned:aligned/n,fixed:fixed/n};
  });
  assert.deepEqual(errors, []);
  assert.equal(fetches.filter(name => name === "HCPLANK.webp").length,2);
  assert.equal(fetches.filter(name => name === "waterline.webp").length,0);
  assert(result.counts.every(n => n>90000));
  assert(result.n>1000 && result.fixed>2 && result.aligned<result.fixed*.2, JSON.stringify(result));
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
