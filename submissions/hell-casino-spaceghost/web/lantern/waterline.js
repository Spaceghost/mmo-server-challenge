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
  if (texture(openings, vec2(1.-uv.y, uv.x)).r < .5) discard;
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
    int axis = int(texel.a*255.+.5);
    vec2 q = (vec2(axis >> 4, axis & 15) - 7.)*(.139 / 7.);
    vec2 diag = spread + vec2(-q.x,q.x);
    float xy = shear - q.y;
    float inv = 1. / (diag.x*diag.y - xy*xy);
    float r2 = (dot(d*d, diag.yx) - 2.*xy*d.x*d.y)*inv;
    sum += vec4(texel.rgb,1.) * (sqrt(inv)*exp(-.5*r2));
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

async function openShore() {
  const response = await fetch(new URL("./waterline.webp", import.meta.url));
  if (!response.ok) throw Error("Missing Mississippi panorama");
  // The fourth channel stores two orientation coefficients. Never let
  // the image decoder use it to premultiply the three colour channels.
  const bank = await createImageBitmap(await response.blob(),
    { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  try {
    if (bank.width !== 4096 || bank.height !== 724) throw Error("Invalid shore dimensions");
    const canvas = document.createElement("canvas");
    canvas.className = "waterline";
    canvas.setAttribute("aria-hidden","true");
    canvas.hidden = true;
    const gl = canvas.getContext("webgl2", { alpha: true, depth: false, antialias: false });
    if (!gl) throw Error("WebGL2 unavailable");
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = compile(gl, type, src);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const heading = gl.getUniformLocation(program, "heading");
    const t = gl.TEXTURE_2D;
    gl.bindTexture(t, gl.createTexture());
    gl.texParameteri(t, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(t, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bank);
    gl.generateMipmap(t);
    gl.activeTexture(gl.TEXTURE1);
    gl.uniform1i(gl.getUniformLocation(program, "openings"), 1);
    gl.bindTexture(t, gl.createTexture());
    gl.texStorage2D(t, 1, gl.R8, 400, 640);
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Could not upload the river");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const software = info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    const last = new Uint32Array(400*640/4);
    let yaw, refineAfter;
    function draw(sky, angle, pixels) {
      const words = new Uint32Array(sky.buffer, sky.byteOffset, last.length);
      let i = 0;
      while (i < last.length && words[i] === last[i]) ++i;
      // Match the deck's two samples per axis once the view settles.
      // Straight travel can change the rail mask without changing yaw.
      const moved = yaw !== angle || i < last.length;
      const now = performance.now();
      if (moved) refineAfter = now + 350;
      const target = !software && now >= refineAfter ? 2 * pixels : pixels;
      const width = Math.min(software ? 960 : 4096, Math.max(640, Math.ceil(target/16)*16));
      if (!moved && canvas.width === width) return;
      if (i < last.length) {
        last.set(words);
        gl.texSubImage2D(t, 0, 0, 0, 400, 640, gl.RED, gl.UNSIGNED_BYTE, sky);
      }
      if (canvas.width !== width) {
        canvas.width = width;
        canvas.height = width*5/8;
        gl.viewport(0, 0, width, canvas.height);
      }
      yaw = angle;
      gl.uniform1f(heading, angle);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { canvas, gl, draw };
  } finally {
    bank.close();
  }
}

// Keep Doom's own sky until the river is ready. No transfer on the menu
// or in an interior with only distant pinholes above the rail.
export function waterline() {
  let shore, requested = false;
  function hide() {
    if (shore) shore.canvas.hidden = true;
  }
  function fallback(e) {
    hide();
    shore?.canvas.remove();
    shore = null;
    console.warn("Keeping the painted sky", e.message || e.type);
  }
  function draw(anchor, sky, yaw, pixels) {
    if (!sky) { hide(); return false; }
    if (!requested) {
      let count = 0;
      for (let i=0; i<sky.length; i+=32) if (sky[i] && ++count >= 80) break;
      if (count < 80) return false;
      requested = true;
      openShore().then(view => {
        shore = view;
        shore.canvas.addEventListener("webglcontextlost", fallback, { once: true });
      }).catch(fallback);
    }
    if (!shore) return false;
    try {
      if (shore.gl.isContextLost()) throw Error("River context lost");
      if (shore.canvas.nextElementSibling !== anchor) anchor.before(shore.canvas);
      shore.draw(sky, yaw, pixels);
      shore.canvas.hidden = false;
      return true;
    } catch (e) {
      fallback(e);
      return false;
    }
  }
  return { draw, hide };
}
