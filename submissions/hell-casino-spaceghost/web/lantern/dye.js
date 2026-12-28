// Atlas coordinates and light from two heights identify a shaded pose.
// Keep a bounded set of recent poses, with no CPU readback of the artwork.
// The gain unit is 1/64. Bright punctual lights can add a second exposure.
export function dyeCache(limit, top = 0, bottom = 1, pixelBudget = Infinity) {
  const cache = new Map(), sources = new WeakMap();
  let serial = 0, pixels = 0;
  return function dye(sheet, x, y, w, h, levels) {
    if (!sources.has(sheet)) sources.set(sheet, ++serial);
    const key = [sources.get(sheet), x, y, w, h, ...levels].join();
    let cloth = cache.get(key);
    if (cloth) {
      cache.delete(key);
      cache.set(key, cloth);
      return cloth;
    }
    while (cache.size && (cache.size >= limit || pixels + w*h > pixelBudget)) {
      const first = cache.keys().next().value;
      cloth = cache.get(first);
      pixels -= cloth.width * cloth.height;
      cache.delete(first);
    }
    cloth ??= document.createElement("canvas");
    pixels += w*h;
    if (cloth.width !== w) cloth.width = w;
    if (cloth.height !== h) cloth.height = h;
    const c = cloth.getContext("2d");
    const stamp = () => c.drawImage(sheet, x,y,w,h, 0,0,w,h);
    c.globalCompositeOperation = "copy";
    stamp();
    const high = Math.max(64, ...levels);
    // Sample at pixel centres so the first and last rows receive their
    // exact exposure, including on short patches.
    const gradient = c.createLinearGradient(0,.5,0,h-.5);
    const colour = i => "rgb(" + levels.slice(i,i+3).map(v => Math.round(255*v/high)).join(" ") + ")";
    gradient.addColorStop(top, colour(0));
    gradient.addColorStop(bottom, colour(3));
    c.globalCompositeOperation = "multiply";
    c.fillStyle = gradient;
    c.fillRect(0,0,w,h);
    // Apply the common gain after tinting. Applying it before the tint
    // would clip a bright blue even when only the red channel is lit.
    if (high > 64) {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = Math.min(1, high/64 - 1);
      c.drawImage(cloth, 0, 0);
      c.globalAlpha = 1;
    }
    c.globalCompositeOperation = "destination-in";
    stamp();
    cache.set(key, cloth);
    return cloth;
  };
}
