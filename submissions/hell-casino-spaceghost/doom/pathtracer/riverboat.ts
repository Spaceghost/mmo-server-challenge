import { Renderer, Camera } from "./renderer";
import { TextureExtractor } from "./doom/textures";
import { WadParser } from "./doom/wad-parser";
import { setTextureAtlas, convertLevelToScene } from "./doom/level-converter";

export async function traceDeck(
  canvas: HTMLCanvasElement,
  wadBytes: ArrayBuffer,
  camera: Camera,
  lost: () => void,
) {
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  let active = true;
  device.lost.then(() => {
    if (active) lost();
  });
  const context = canvas.getContext("webgpu");
  if (!context) {
    device.destroy();
    return null;
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  const fallback =
    adapter.info?.isFallbackAdapter ||
    /swiftshader/i.test(adapter.info?.description || "");
  const budget = fallback ? 384 : 1440;
  const maxWidth = Math.min(
    budget,
    Math.max(
      320,
      Math.round(
        (canvas.clientWidth || document.documentElement.clientWidth || 960) *
          Math.min(devicePixelRatio, 1.5),
      ),
    ),
  );
  canvas.width = maxWidth;
  canvas.height = Math.round((maxWidth * 200) / 320);
  const close = () => {
    active = false;
    context.unconfigure();
    device.destroy();
  };
  try {
    device.pushErrorScope("validation");
    context.configure({ device, format, alphaMode: "opaque" });
    const wad = new WadParser(wadBytes),
      level = wad.parseLevel("MAP01");
    const materials = new Set(["SKY1"]);
    for (const s of level.sectors) {
      materials.add(s.floorTexture);
      materials.add(s.ceilingTexture);
    }
    for (const s of level.sidedefs) {
      materials.add(s.lowerTexture);
      materials.add(s.middleTexture);
      materials.add(s.upperTexture);
    }
    const textures = new TextureExtractor(wad);
    textures.extractAll(materials);
    const atlas = textures.buildAtlas();
    setTextureAtlas(atlas);
    const scene = convertLevelToScene(level);
    // The original ray tracer models sky sectors as area emitters. The casino is on a moonlit river.
    for (const material of scene.materials) {
      if (material.emissive.z === 3 && material.emissive.x === 1.5)
        material.emissive = { x: 0.19, y: 0.17, z: 0.3 };
    }
    const renderer = new Renderer(
      device,
      context,
      format,
      canvas.width,
      canvas.height,
      camera,
      scene.triangles,
      scene.materials,
      atlas,
    );
    renderer.samplesPerPixel = 1;
    renderer.maxBounces = 2;
    renderer.temporalFrames = 2;
    renderer.denoisePasses = 1;
    renderer.playerLightColor = { x: 12, y: 7, z: 4 };
    renderer.playerLightRadius = 0.15;
    renderer.playerLightFalloff = 0.65;
    await renderer.initialize();
    renderer.render();
    const problem = await device.popErrorScope();
    if (problem) throw Error(problem.message);
    await device.queue.onSubmittedWorkDone();
    let pending = false;
    return {
      draw(view: Camera) {
        if (pending || !active) return;
        renderer.updateCamera(view);
        renderer.render();
        pending = true;
        device.queue.onSubmittedWorkDone().then(
          () => {
            pending = false;
          },
          () => {
            if (active) lost();
          },
        );
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}
