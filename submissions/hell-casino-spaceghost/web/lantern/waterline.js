import { weight } from "./ellipse.js";
import { surfaceGlass } from "./marquetry.js";

// The distant shore has no measurable parallax. Its Gaussians live on
// a cylinder centred on the viewer. Analytically invert the projection
// at each ray, so even the last splat across the seam has neighbours.
// A WebGL2 background can sit behind either WebGPU or WebGL deck glass.
const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(2.*uv - 1., 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D shore;
uniform sampler2D openings;
uniform float heading;
in vec2 uv;
out vec4 color;
${weight}

void main() {
  const float radius = 4096. / 6.28318530718;
  vec2 ray = (uv - .5)*vec2(2., 1.25);
  float y = 484. - ray.y*radius*inversesqrt(1. + ray.x*ray.x);
  // Foreshorten the near ripples beyond the lip of the gunwale.
  if (y > 628.) y = 724. - 96.*exp((628. - y)/96.);
  vec2 p = vec2(radius*(heading + atan(ray.x) - .15707963268), y);
  vec2 dx = dFdx(p), dy = dFdy(p);
  // Doom emits one column at a time, top to bottom. The nearest mask
  // sample is authoritative even on a one-pixel gap between posts.
  if (texture(openings, vec2(1.-uv.y, uv.x)).r < .999) discard;
  vec2 pitch = 1. / vec2(4096.,724.);
  float footprint = max(length(dx), length(dy));
  vec3 coarse = textureGrad(shore, p*pitch, dx*pitch, dy*pitch).rgb;
  if (footprint >= 1.5) { color = vec4(coarse,1.); return; }

  // Add the projected pixel's covariance J J^T / 12 to each ellipse.
  // The inverse and determinant supply the exponent and area weight.
  vec2 spread = (dx*dx + dy*dy)/12. + vec2(.22);
  float shear = (dx.x*dx.y + dy.x*dy.y)/12.;
  vec4 sum = vec4(0.);
  p -= .5;
  ivec2 base = ivec2(floor(p));
  for (int j=-1; j<=2; j++) for (int i=-1; i<=2; i++) {
    ivec2 at = base + ivec2(i,j);
    vec2 d = p - vec2(at);
    vec4 texel = texelFetch(shore, ivec2(at.x & 4095,clamp(at.y,0,723)),0);
    sum += weighted(texel, d, spread, shear);
  }
  color = vec4(mix(sum.rgb/sum.a, coarse, smoothstep(.85,1.5,footprint)), 1.);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw Error(gl.getShaderInfoLog(shader));
  return shader;
}

function link(gl, source) {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER,vertex], [gl.FRAGMENT_SHADER,source]]) {
    const shader = compile(gl,type,src);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  return program;
}

async function bitmap(name) {
  const response = await fetch(new URL("./"+name+".webp", import.meta.url));
  if (!response.ok) throw Error("No "+name+" splats");
  // The fourth channel stores ellipse axes or a height, never opacity.
  return createImageBitmap(await response.blob(),
    { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

async function openShore(gl) {
  const bank = await bitmap("waterline");
  try {
    if (bank.width !== 4096 || bank.height !== 724) throw Error("Invalid shore dimensions");
    const program = link(gl, fragment);
    const heading = gl.getUniformLocation(program,"heading");
    const t = gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(t, gl.createTexture());
    gl.texParameteri(t, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(t, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bank);
    gl.generateMipmap(t);
    gl.uniform1i(gl.getUniformLocation(program,"openings"),1);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Could not upload the river");
    return angle => {
      gl.useProgram(program);
      gl.uniform1f(heading, angle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  } finally {
    bank.close();
  }
}

function view() {
  const canvas = document.createElement("canvas");
  canvas.className = "waterline";
  canvas.setAttribute("aria-hidden","true");
  canvas.hidden = true;
  const gl = canvas.getContext("webgl2", { alpha: true, depth: false, antialias: false });
  if (!gl) throw Error("WebGL2 unavailable");
  const t = gl.TEXTURE_2D;
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(t, gl.createTexture());
  gl.texStorage2D(t, 1, gl.R8, 400, 640);
  gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software = info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const last = new Uint32Array(400*640/4);
  let yaw, x, y, h, painted, refineAfter;
  function draw(mask, angle, pixels, shore, floor, camera, visible, facets) {
    const words = new Uint32Array(mask.buffer, mask.byteOffset, last.length);
    let i = 0;
    while (i < last.length && words[i] === last[i]) ++i;
    const layers = (shore ? 1 : 0) | (visible << 1);
    // Straight travel may change the floor even when the same material
    // covers the whole view. Orientation alone suffices for the distant bank.
    const moved = yaw !== angle || i < last.length || painted !== layers ||
      (floor && (Math.abs(camera.x-x) > .001 || Math.abs(camera.y-y) > .001 || camera.h !== h ||
        floor.changed(facets)));
    const now = performance.now();
    if (moved) refineAfter = now + 350;
    const target = !software && now >= refineAfter ? 2*pixels : pixels;
    const width = Math.min(software ? 960 : 4096, Math.max(640,Math.ceil(target/16)*16));
    if (!moved && canvas.width === width) return;
    if (i < last.length) {
      last.set(words);
      gl.activeTexture(gl.TEXTURE1);
      gl.texSubImage2D(t, 0, 0, 0, 400, 640, gl.RED, gl.UNSIGNED_BYTE, mask);
    }
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = width*5/8;
    }
    yaw = angle;
    painted = layers;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (shore) shore(angle);
    if (floor) {
      ({x,y,h} = camera);
      floor.draw(camera,angle,visible,facets);
    }
  }
  return {canvas,gl,draw};
}

// The river and deck share a column-major mask. Keep the native paint for
// either layer until its own data is ready. No transfer on the menu.
export function waterline() {
  let surface, shore, floor, failed = false;
  let requested = false, fitting = false;
  function hide() {
    if (surface) surface.canvas.hidden = true;
  }
  function fallback(e) {
    hide();
    surface?.canvas.remove();
    failed = true;
    console.warn("Keeping the painted deck", e.message || e.type);
  }
  function draw(anchor, mask, yaw, pixels, { camera, facets, sky = true, finishes = 0 } = {}) {
    if (!mask || failed) { hide(); return false; }
    try {
      if (sky && !requested) {
        // Avoid loading a panorama for a few distant pinholes.
        let count = 0;
        for (let i=0; i<mask.length; i+=32) if (mask[i] === 255 && ++count >= 80) break;
        if (count >= 80) requested = true;
      }
      if (!surface) {
        if (!requested && !camera) return false;
        surface = view();
        surface.canvas.addEventListener("webglcontextlost",fallback,{once:true});
      }
      const {canvas,gl} = surface;
      if (gl.isContextLost()) throw Error("Deck surface context lost");
      if (requested && shore === undefined) {
        shore = null;
        openShore(gl).then(pass => { shore=pass; })
          .catch(e => console.warn("Keeping the painted sky",e.message));
      }
      if (camera && facets && !fitting) {
        fitting = true;
        surfaceGlass(gl,link,bitmap).then(pass => { floor=pass; })
          .catch(e => console.warn("Keeping the painted surfaces",e.message));
      }
      const visible = camera && facets && floor ? floor.prepare(finishes) : 0;
      const river = sky && shore, boards = visible && floor;
      if (!river && !boards) { hide(); return false; }
      if (canvas.nextElementSibling !== anchor) anchor.before(canvas);
      surface.draw(mask,yaw,pixels,river,boards,camera,visible,facets);
      canvas.hidden = false;
      return !!river;
    } catch (e) {
      fallback(e);
      return false;
    }
  }
  return { draw, hide };
}
