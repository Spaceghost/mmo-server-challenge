// Fine Blood samples are only visible in the near field. Keep one level
// on the device. Beyond one texel per pixel the regular array already
// holds the appropriate Gaussian footprints and the full anisotropic mip chain.
export function closeups(gl, bitmap, names, software) {
  const side = 2048, target = gl.TEXTURE_2D_ARRAY;
  const all = (1 << names.length) - 1;
  let unavailable = software || gl.getParameter(gl.MAX_TEXTURE_SIZE) < side;
  let texture, active = false, visible = 0, loaded = 0, failed = 0, shown = 0;

  function allocate() {
    texture = gl.createTexture();
    gl.bindTexture(target, texture);
    gl.texStorage3D(target, 1, gl.RGBA8, side, side, names.length);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (!texture || gl.getError() !== gl.NO_ERROR) {
      unavailable = true;
      gl.deleteTexture(texture);
      throw Error("No room for the fine finishes");
    }
  }

  // Keep the regular image visible while a closer view downloads. A
  // single transfer bounds decode memory and lets us change rooms
  // without committing to an entire queue of obsolete requests.
  async function upload(layer) {
    const bit = 1 << layer;
    // A stalled request must not block a different finish or suspend
    // an offline capture indefinitely. The regular array stays bound.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let image;
    active = true;
    try {
      image = await bitmap(names[layer] + "-2x", controller.signal);
      if (image.width !== side || image.height !== side) throw Error("Wrong finish dimensions");
      gl.activeTexture(gl.TEXTURE14);
      if (!texture) allocate();
      gl.texSubImage3D(target,0,0,0,layer,side,side,1,gl.RGBA,gl.UNSIGNED_BYTE,image);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot upload " + names[layer]);
      loaded |= bit;
    } catch (e) {
      failed |= bit;
      console.warn("Keeping the regular finish", e.message);
    } finally {
      clearTimeout(timer);
      image?.close();
      active = false;
      next();
    }
  }
  function remaining() {
    return unavailable ? 0 : visible & ~(loaded | failed);
  }
  function next() {
    const bits = remaining();
    if (!active && bits) upload(31 - Math.clz32(bits & -bits));
  }
  return {
    prepare(layers, width) {
      visible = width >= 2048 && !navigator.connection?.saveData ? layers & all : 0;
      next();
      shown = visible & loaded;
      return shown;
    },
    changed: () => shown !== (visible & loaded),
    ready: () => !remaining(),
    revisit() { visible = failed = 0; },
  };
}
