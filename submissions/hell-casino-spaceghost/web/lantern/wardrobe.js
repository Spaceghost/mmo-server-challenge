import { dyeCache } from "./dye.js";
import { fabricLight } from "./bounce.js";

// A display-resolution layer just below the native foreground. Doom supplies
// the exact sprite order, rotation, gait, vertical clips and ownership of the
// pixels to replace. All distant and excess actors stay in its own pass.
const unit = 65536, stride = 650, width = 640, height = 400;

async function atlas(name, w, h) {
  const sheet = new Image();
  sheet.src = new URL("./" + name + ".webp", import.meta.url);
  await sheet.decode();
  if (sheet.naturalWidth !== w || sheet.naturalHeight !== h)
    throw Error("Invalid " + name + " sheet");
  return sheet;
}

export async function loadWardrobe() {
  const house = await atlas("wardrobe", 3072, 1728);
  // A solo visitor needs none of the four large translation sheets. Keep
  // the native actor until a whole five-view walk cycle is available.
  const guests = new Array(4);
  let requested = 0, loaded = 0;
  function request(pose) {
    if (pose < 12) return;
    const color = Math.floor((pose - 12)/25), bit = 1 << color;
    if (requested & bit) return;
    requested |= bit;
    atlas("livery-" + color, 1920, 3200).then(sheet => {
      guests[color] = sheet;
      loaded |= bit;
    }).catch(e => console.warn("Keeping Doom's native passenger", e.message));
  }
  const canvas = document.createElement("canvas");
  canvas.className = "wardrobe";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  const ctx = canvas.getContext("2d");
  const visible = new Uint8Array(65);
  const dye = dyeCache(32, .16, .96, 8*1024*1024);

  function fabric(pose, top, bottom) {
    const levels = top.concat(bottom).map(x => 2*Math.round(x/2));
    if (pose < 12)
      return dye(house, (pose%6)*512, Math.floor(pose/6)*864, 512, pose < 4 ? 864 : 800, levels);
    const frame = (pose-12)%25;
    const sheet = guests[Math.floor((pose-12)/25)];
    return dye(sheet, (frame%5)*384, Math.floor(frame/5)*640, 384, 640, levels);
  }

  function actor(rows, i, fields, key, origin, yaw) {
    const pose = rows[i], first = rows[i+1], last = rows[i+2];
    const east = rows[i+7]/unit - (origin?.x || 0);
    const north = rows[i+8]/unit - (origin?.y || 0);
    const feet = rows[i+9]/unit;
    const colour = h => fabricLight(fields, key, east, north, feet+h, yaw);
    const image = fabric(pose, colour(pose < 12 ? 82 : 64), colour(10));
    const left = first - rows[i+3]/rows[i+4];
    const xScale = unit/rows[i+4], yScale = rows[i+5]/unit;
    const top = rows[i+6]/unit;
    const clips = i+10;
    ctx.save();
    // Doom's floor and ceiling limits are piecewise constant in screen
    // columns. One path per sprite preserves even single-column railings.
    ctx.beginPath();
    for (let x = first; x <= last;) {
      const band = rows[clips+x], a = x++;
      while (x <= last && rows[clips+x] === band) ++x;
      const y = band & 65535, end = band >>> 16;
      if (end > y) ctx.rect(a, y, x-a, end-y);
    }
    ctx.clip();
    ctx.translate(left, top);
    ctx.scale(xScale/8, yScale/8);
    // Keep mip filtering for small figures. Use cubic reconstruction
    // when a close-up magnifies the eight-sample source.
    ctx.imageSmoothingQuality = yScale*canvas.width > 8*width ? "high" : "medium";
    ctx.drawImage(image, 0, 0);
    ctx.restore();
  }

  function hide() {
    if (!canvas.hidden) canvas.hidden = true;
  }

  // Call immediately after Doom has drawn the actor columns. The
  // foreground pass marks which owners survive wall and room clipping.
  function prepare(doom) {
    const n = doom._casino_costumes();
    if (!n) return null;
    const memory = doom.HEAPU8.buffer;
    const owners = new Uint8Array(memory, doom._casino_cloth(), width*height);
    const rows = new Int32Array(memory, doom._casino_wardrobe(), n*stride);
    for (let j = 0; j < n; ++j) request(rows[j*stride]);
    visible.fill(0);
    return { owners, visible, rows, n };
  }

  function draw(clothes, fields, key, origin, yaw, pixels) {
    if (!clothes || !clothes.visible.includes(1)) { hide(); return null; }
    const { rows, n, visible } = clothes;
    const w = Math.min(4096, Math.max(640, Math.ceil(pixels/16)*16));
    if (canvas.width !== w) {
      canvas.width = w;
      canvas.height = w*5/8;
    }
    const ratio = w/width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0,0,width,height);
    for (let j = 0; j < n; ++j) {
      if (visible[j+1]) actor(rows, j*stride, fields, key, origin, yaw);
    }
    if (canvas.hidden) canvas.hidden = false;
    return ctx;
  }
  return { canvas, prepare, draw, hide, get mode() { return 16 | (loaded << 5); } };
}
