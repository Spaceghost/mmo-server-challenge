// Doom's surfaces[x][y] indexes the same signed-height facet as the
// grain and light pass. Only polished horizontal faces can reflect.
// Numbers match the one-based finish IDs in doom/engine/facets.h.
import { dyeCache } from "./dye.js";

const finish = [
  null,
  { shine: .11, gain: .65, rough: true },   // teak
  { shine: .16, gain: .65, rough: true },   // parquet
  { shine: .29, gain: .96, rough: false },  // marble
  null, null,                               // runner, damask
  { shine: .40, gain: .82, rough: true },   // iron
];

export function floorMask(doom, memory) {
  const src = doom._casino_floor?.();
  if (!src || !doom._casino_facets) return;
  const facets = doom._casino_facets();
  return {
    columns: new Uint8Array(memory, src, 640*400),
    planes: new Uint8Array(memory, facets, 1024),
  };
}

// The native wall clips are vertical runs. Intersect them with the floor
// codes under this pose. A wall, a higher step and the runner can all
// interrupt a reflection in the same column.
export function floorPaths({ columns, planes }, feet, floor, end, x0, x1, rows, start) {
  const result = [];
  // Coalesce identical neighbours. On an open stretch of marble this
  // gives Canvas one rectangle for the whole pose, even at the rail.
  let last = 0, left, right, high, low;
  function flush() {
    if (last) (result[last] ??= new Path2D()).rect(left,high,right-left,low-high);
  }
  for (let x = x0; x <= x1; ++x) {
    const band = rows ? rows[start+x] : 400 << 16;
    const bottom = Math.min(band >>> 16, end);
    if ((band & 65535) > floor || bottom <= floor) continue;
    const column = 400*x;
    for (let y = floor; y < bottom;) {
      const code = columns[column+y], first = y++;
      while (y < bottom && columns[column+y] === code) ++y;
      if (!code || code === 255) continue;
      const p = 4*code, material = planes[p];
      if (planes[p+1] !== 2 || !finish[material]) continue;
      const height = planes[p+2] + 256*planes[p+3] - (planes[p+3] >= 128 ? 65536 : 0);
      if (height !== feet) continue;
      if (material !== last || x !== right || first !== high || y !== low) {
        flush();
        last = material;
        left = x;
        high = first;
        low = y;
      }
      right = x+1;
    }
  }
  flush();
  return result;
}

// Project a rectangle of level floor, clipping the edges at the eye
// before perspective division. The camera can be outside a doorway.
export function floorPanel(eye, yaw, x, south, north, z = 0) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  function ray(east, y) {
    const dx = east-eye.x, dy = y-eye.y;
    return { right: dx*cos-dy*sin, depth: dx*sin+dy*cos };
  }
  const path = new Path2D();
  let start = true;
  function corner(right, depth) {
    const u = 320+320*right/depth, v = 200+(eye.horizon || 0)+320*(eye.h-z)/depth;
    if (start) path.moveTo(u,v);
    else path.lineTo(u,v);
    start = false;
  }
  let a = ray(-x,north);
  for (const b of [ray(-x,south), ray(x,south), ray(x,north), a]) {
    if ((a.depth < 1) !== (b.depth < 1)) {
      const t = (1-a.depth)/(b.depth-a.depth);
      corner(a.right+t*(b.right-a.right),1);
    }
    if (b.depth >= 1) corner(b.right,b.depth);
    a = b;
  }
  path.closePath();
  return path;
}

const dye = dyeCache(40,.18,.89,1024*1024);
const neutral = [64,64,64,64,64,64];

// The viewing angle varies with distance to the feet, including at
// the edges of the frame. Use the same light as the upright artwork.
export function mirrorTile(ctx, paths, tile, pose) {
  const { sheet, x, y, width, height, levels } = tile;
  const { depth, centre, above } = pose;
  const grazing = 1-above/Math.hypot(depth, (centre-320)*depth/320, above);
  const fade = Math.min(1, (768-depth)/384);
  for (let m = 1; m < paths.length; ++m) {
    if (!paths[m]) continue;
    const { shine, gain, rough } = finish[m];
    const image = dye(sheet, x, y+(rough ? height : 0), width, height, levels || neutral);
    ctx.save();
    ctx.clip(paths[m], "evenodd");
    ctx.globalAlpha *= fade*gain*(shine+(1-shine)*grazing**5);
    ctx.translate(pose.x, pose.y);
    ctx.scale(pose.sx, -pose.sy);
    ctx.imageSmoothingQuality = "medium";
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, -16, -16);
    ctx.restore();
  }
}

// The low oval and chair backs replace Doom's private table sectors.
// Omit a column if furniture cuts the sight line to the actor's feet.
function tablePaths(map, rows, i, depth, floor, end) {
  const path = new Path2D();
  let a, covered = false;
  for (let x = rows[i+1]; x <= rows[i+2]+1; ++x) {
    const free = x <= rows[i+2] && (rows[i+10+x]&65535) <= floor &&
      map.clip(x,depth) >= 400;
    if (free && a == null) a = x;
    if (!free && a != null) {
      path.rect(a,floor,x-a,end-floor);
      a = null;
      covered = true;
    }
  }
  const paths = [];
  if (covered) paths[map.material] = path;
  return paths;
}

export function costumeMirror(atlas) {
  const sheets = [];
  // Leave the upright actors and contact shadows intact if a reflection
  // sheet cannot be decoded. A solo visit needs none of the guest sheets.
  function request(pose) {
    const crew = pose < 12, key = crew ? 0 : 1+Math.floor((pose-12)/25);
    if (sheets[key]) return sheets[key];
    const sheet = sheets[key] = {};
    const source = crew ? atlas("floor-crew",960,992,"low")
      : atlas("floor-guests-"+(key-1),640,1920,"low");
    sheet.ready = source.then(image => { sheet.image = image; });
    sheet.ready.catch(e => console.warn("Keeping the contact shadows", e.message));
    return sheet;
  }

  function reflect(ctx, map, eye, rows, i, left, top, sx, sy, levels) {
    const feet = rows[i+9]/65536;
    const depth = 320/sy;
    if (depth >= 768 || eye.h <= feet || rows[i] >= 112) return;
    const sole = 200+(eye.horizon || 0)+(eye.h-feet)*sy;
    // A standing patch is parallel to the picture plane. Mirroring its
    // height in world space maps its top to 2*sole-top at the same depth.
    const floor = Math.max(0, Math.ceil(sole));
    const end = Math.min(400, Math.ceil(2*sole-top+8*sy));
    if (end <= floor) return;
    const pose = rows[i], crew = pose < 12;
    const cols = crew ? 6 : 5;
    const width = crew ? 160 : 128, stride = crew ? 248 : 192;
    if (map.panel && (feet || eye.fade === 0)) return;
    const paths = map.panel ? tablePaths(map, rows, i, depth, floor, end)
      : floorPaths(map, feet, floor, end, rows[i+1], rows[i+2], rows, i+10);
    if (!paths.length) return;
    const sheet = request(pose).image;
    if (!sheet) return;
    const id = crew ? pose : (pose-12)%25;
    const height = crew && pose >= 4 ? 232 : stride;
    const x = (id%cols)*width, y = Math.floor(id/cols)*2*stride;
    // Two texels per map unit. The horizontal scale carries the sign
    // for the three reversed directions of a passenger's gait.
    if (map.panel) {
      ctx.save();
      ctx.clip(map.panel);
      ctx.globalAlpha *= eye.fade ?? 1;
    }
    mirrorTile(ctx, paths, { sheet, x, y, width, height, levels }, {
      x: left, y: 2*sole-top, sx: sx/2, sy: sy/2,
      above: eye.h-feet, depth, centre: (rows[i+1]+rows[i+2]+1)/2,
    });
    if (map.panel) ctx.restore();
  }
  return { reflect, warm: pose => request(pose).ready };
}
