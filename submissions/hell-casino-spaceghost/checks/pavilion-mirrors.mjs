// Verify the actual SPZ samples independently of the direct-view renderer.
// A bridge URL adds the GPU checks for all three table rooms and both rings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { hallCloud } from "../web/lantern/mirror-cloud.js";
import { graphicsArgs } from "./graphics.mjs";

const rooms = ["crown-keep","signal-yard","winter-garden","boiler-ring","moonwake-ring"];
const visible = {};
async function compare(key) {
  const file = new URL("../web/lantern/"+key+".spz", import.meta.url);
  const source = await readFile(file);
  const vertices = await hallCloud(source);
  const bytes = Buffer.from(vertices.buffer);
  const raw = gunzipSync(source);
  const count = raw.readUInt32LE(8);
  const coord = (i,d) => raw.readIntLE(16+i*9+d*3,3);
  const rows = [];
  for (let i=0; i<count; ++i) if (coord(i,1)>51) rows.push(i);
  rows.sort((a,b) => coord(b,1)-coord(a,1));
  assert.equal(bytes.length,96*rows.length);
  for (let j=0; j<rows.length; ++j) {
    const i = rows[j], k = 24*j;
    for (let d=0;d<3;++d) assert.equal(vertices[k+d],coord(i,d)*16);
    assert.equal(vertices[k+3],raw.readInt32LE(16+16*count+4*i));
    assert.equal(vertices[k+4]&0xffffff,raw.readUIntLE(16+13*count+3*i,3));
    assert.equal(vertices[k+4]>>>24,raw[16+9*count+i]);
    assert.equal(vertices[k+5],raw.readUIntLE(16+10*count+3*i,3));
    const old = 16+20*count+72*i, now = j*96+24;
    assert.equal(bytes.compare(raw,old,old+72,now,now+72),0,"SH4 coefficients");
  }
  return rows.length;
}
for (const key of rooms) visible[key] = await compare(key);
console.log("Reflected Gaussians",visible);

const one = Buffer.alloc(16+92);
one.write("NGSP");
one.writeUInt32LE(3,4);
one.writeUInt32LE(1,8);
one[12] = 4;
one[13] = 12;
await assert.rejects(hallCloud(gzipSync(one)),/Empty/);
one[13] = 16;
await assert.rejects(hallCloud(gzipSync(one)),/Unsupported/);
one[13] = 12;
one.writeUInt32LE(500001,8);
await assert.rejects(hallCloud(gzipSync(one)),/Unsupported/);

const [base,backend = "webgl2"] = process.argv.slice(2);
if (base) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_BIN, args:graphicsArgs(backend),
  });
  try {
    const page = await browser.newPage();
    const errors = [], fetched = [];
    page.on("pageerror",e => errors.push(e.message));
    page.on("request", req => {
      const file = new URL(req.url()).pathname.split("/").pop();
      if (file.endsWith(".spz")) fetched.push(file);
    });
    const url = new URL("/mirror-test",base);
    await page.route(url.href,r => r.fulfill({ contentType:"text/html",body:"<!doctype html><body>" }));
    await page.goto(url.href);
    const coverage = await page.evaluate(async ({rooms,visible,backend}) => {
      const [{landing},{standFrame},{waterline,pavilionCamera}] = await Promise.all([
        import("/lantern/paint.js"), import("/lantern/stand-frame.js"), import("/lantern/waterline.js"),
      ]);
      const anchor = document.createElement("canvas");
      document.body.append(anchor);
      const floor = waterline({capture:true});
      const errors = [];
      const view = await landing(anchor,backend==="webgpu",() => errors.push("lost"),{capture:true});
      if (view.backend !== backend) throw Error("Wrong backend "+view.backend);
      const pause = () => new Promise(done => setTimeout(done,40));
      async function read(camera) {
        for (let i=0; i<250; ++i) {
          floor.draw(anchor,null,0,640,{camera,sky:false});
          if (!floor.ready()) { await pause(); continue; }
          const gl = anchor.previousElementSibling.getContext("webgl2");
          const data = new Uint8Array(640*400*4);
          gl.readPixels(0,0,640,400,gl.RGBA,gl.UNSIGNED_BYTE,data);
          if (gl.getError() || gl.isContextLost()) throw Error("Surface read failed");
          return data;
        }
        throw Error("Surface didn't load for "+camera.hall.key);
      }
      const coverage = {};
      try {
        let prior;
        // Return to the first room while its splat mesh is still cached.
        for (const key of [rooms[0],rooms[3],rooms[0],rooms[1],rooms[2],rooms[4]]) {
          const y = key.endsWith("-ring") ? -82 : -205;
          await view.select(key,[0,y,41,0,1280,800,1]);
          if (prior && standFrame(anchor,prior)) throw Error("Previous room still present");
          prior = key;
          const frame = standFrame(anchor,key);
          if (anchor.width <= 960) {
            if (frame) throw Error("Software device allocated a reflection");
            coverage[key] = "software";
            continue;
          }
          if (frame?.vertices.length !== visible[key]*24) throw Error("Missing cloud for "+key);
          const delta = async x => {
            const eye = pavilionCamera(key,x,y,41);
            const a = await read(eye);
            const b = await read({...eye,image:frame});
            let changed = 0;
            const diffs = new Int16Array(a.length);
            for (let i=0;i<a.length;++i) {
              if (a[i]===b[i]) continue;
              if (i%4===3 || i>=640*200*4 || !a[i-i%4+3]) throw Error("Reflection outside floor");
              changed++;
              diffs[i] = b[i]-a[i];
            }
            if (changed < 1000) throw Error("No floor reflection for "+key);
            return {changed,diffs};
          };
          const a = await delta(0), moved = await delta(29), again = await delta(0);
          if (!moved.diffs.some((v,i)=>Math.abs(v-a.diffs[i])>4)) throw Error("Static reflection");
          if (again.diffs.some((v,i)=>Math.abs(v-a.diffs[i])>1)) throw Error("Unstable reflection");
          coverage[key] = a.changed;
        }
      } finally {
        view.dispose();
      }
      if (standFrame(anchor,rooms[4]) || errors.length) throw Error("Failed to release mirror");
      return coverage;
    },{rooms,visible,backend});
    assert.deepEqual(errors,[]);
    for (const key of rooms) assert.equal(fetched.filter(f=>f===key+".spz").length,1,key);
    console.log("Floor-only RGB changes",backend,coverage);
  } finally {
    await browser.close();
  }
}
