import { shade } from "./dye.js";
import { gloveLight } from "./bounce.js";

// Install once, before the first toss. A missing die keeps PUFF's four
// native frames independently of whether the hand sheet is available.
export async function installDie(doom) {
  const response = await fetch(new URL("./tip.idx", import.meta.url));
  if (!response.ok) throw Error("No tip die");
  const ink = new Uint8Array(await response.arrayBuffer());
  if (ink.length !== 128*128) throw Error("Invalid tip die");
  doom.HEAPU8.set(ink, doom._casino_die());
}

// A short arc leaves the face clear even at the apex of a coin toss.
// The costume canvas already maps Doom's units to physical pixels.
export function drawSecondLine(ctx, sheet, p, elapsed, quiet, clearance = 0) {
  const size = Math.min(18, Math.max(12, 1750/p.depth));
  const t = quiet ? 0 : elapsed;
  // When a hat reaches the toolbar, move the arc beside the brim.
  const top = clearance + 1.3*size;
  const side = p.y*400 < top ? (p.x < .32 ? 1 : -1) : 0;
  const cx = p.x*640 + side*(2.4*size + 14*320/p.depth);
  const cy = Math.max(p.y*400, top);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  if (!quiet) ctx.globalAlpha *= Math.min(1, Math.max(0, (2.4-t)*3));
  for (let i = -2; i <= 2; ++i) {
    const wave = quiet ? 0 : Math.sin(4*t + i);
    const x = cx + size*(.91*i + .1*wave);
    const y = cy + size*(.12*i*i - .55 - .11*wave - .1*Math.sin(2*t));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.13*(i+wave));
    if (sheet) {
      ctx.drawImage(sheet, (i&1)*256, 0, 256, 256, -size/2, -size/2, size, size);
    } else {
      ctx.fillStyle = i&1 ? "#a8dbc1" : "#ffe59e";
      ctx.fillRect(-3, 2, 4, 2);
      ctx.fillRect(0, -4, 1, 7);
      ctx.fillRect(1, -4, 3, 2);
    }
    ctx.restore();
  }
  ctx.restore();
}

// Both native poses, reconstructed at eight samples per axis by Glassworks.
// Doom keeps the toss clock, seat and automap state. A missing or damaged
// sheet leaves the original HCHAND patch in the WAD's own sprite pass.
export async function loadGratuity() {
  const image = new Image();
  image.src = new URL("./gratuity.webp", import.meta.url);
  await image.decode();
  if (image.naturalWidth !== 1472 || image.naturalHeight !== 2176)
    throw Error("Invalid gratuity poses");
  const canvas = document.createElement("canvas");
  canvas.className = "gratuity";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  const c = canvas.getContext("2d");
  let previous;
  function hide() {
    if (!canvas.hidden) canvas.hidden = true;
  }
  function draw(pose, fields, key, x, y, h, yaw, quiet, pixels = 2560) {
    if (!pose) { hide(); return; }
    if (canvas.hidden) canvas.hidden = false;
    // Shade at a whole multiple of the Doom patch grid. Use the full
    // sheet on dense displays without taxing small ones on every turn.
    const scale = Math.max(4, Math.min(8, Math.ceil(pixels/640)));
    if (canvas.width !== scale*184) {
      canvas.width = scale*184;
      canvas.height = scale*136;
      c.setTransform(scale/4, 0, 0, scale/4, 0, 0);
      c.imageSmoothingQuality = "high";
      previous = null;
    }
    const levels = gloveLight(fields, key, x, y, h, yaw);
    const glint = pose === 1 && !quiet ? Math.round(84*Math.sin(2*yaw + x/180 + y/240)) : 0;
    if (previous && previous.pose === pose && previous.glint === glint &&
        levels.every((v,i) => v === previous.levels[i])) return;
    previous = { pose, glint, levels };
    function stamp() {
      c.drawImage(image, 0, (pose-1)*1088, 1472,1088, 0,0,736,544);
    }
    shade(c, stamp, 736, 544, levels);
    if (pose === 1) {
      c.save();
      // The reflection moves across the oblique face above the thumb.
      c.globalCompositeOperation = "source-atop";
      c.beginPath();
      c.rect(90,0,164,128);
      c.clip();
      c.beginPath();
      c.ellipse(171,82,68,75,-.46,0,Math.PI*2);
      const band = c.createLinearGradient(126+glint,60,216+glint,104);
      band.addColorStop(0,"#fff1b800");
      band.addColorStop(.52,"#fff1b83d");
      band.addColorStop(1,"#fff1b800");
      c.fillStyle = band;
      c.fill();
      c.restore();
    }
  }
  return { canvas, draw, hide };
}
