let house;
const local = [null, null];
export function warmMobs() {
  if (!house) {
    house = new Image();
    house.src = new URL("mobs.webp", import.meta.url);
  }
}
export function setMobArt(family, sheet, rows) {
  local[family] = { sheet, rows };
}
export function mobTile(ctx, kind, frame, x, y, size) {
  warmMobs();
  const pack = local[Math.floor(kind / 3)],
    custom = pack?.rows[kind % 3],
    sheet = custom ? pack.sheet : house;
  if (!custom && (!sheet.complete || !sheet.naturalWidth)) return;
  const row = custom ? kind % 3 : kind;
  ctx.imageSmoothingEnabled = kind >= 3 && !custom;
  ctx.drawImage(sheet, frame * 160, row * 160, 160, 160, x - size / 2, y - size, size, size);
}
