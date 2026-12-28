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

// The same four wave vectors drive the spatial slope and the dispersion.
const kx = [.021, .055, -.075, .14];
const ky = [.043, -.016, .096, .21];
const moonBearing = 2*Math.PI*619/4096 + Math.PI/20;
const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D shore;
uniform sampler2D openings;
uniform float heading;
in vec2 uv;
out vec4 color;
${weight}

// East, north and elevation. This is the centre of the same lunar disc
// used by the Retina bake in moonlight.py, converted to map coordinates.
const vec3 moon = vec3(.80657,.40382,.43171);
uniform vec4 viewer; // x, y, eye above water, projected pixel width
uniform vec4 phase;

// Intersect the view ray with the water plane. The travelling waves
// perturb the distribution of surface normals, never the shore image.
vec3 glints(vec3 bank, vec2 ray, float row) {
  if (viewer.z <= 0. || row < 494.) return bank;
  vec2 f = vec2(sin(heading),cos(heading));
  vec2 right = vec2(f.y,-f.x);
  vec2 dir = f + ray.x*right;
  vec3 v = normalize(vec3(dir,ray.y));
  vec3 h = normalize(moon-v);
  if (h.z < .82) return bank;

  float reach = viewer.z/-ray.y;
  vec2 hit = viewer.xy+reach*dir;
  // Integrate each sinusoid over the projected pixel footprint. At
  // grazing angles an unfiltered wave can cross many crests per pixel.
  const vec4 kx = vec4(${kx});
  const vec4 ky = vec4(${ky});
  vec4 dx = (right.x*kx+right.y*ky)*(viewer.w*reach);
  vec4 dy = (dir.x*kx+dir.y*ky)*(viewer.w*reach/-ray.y);
  vec4 filterWidth = exp(-(dx*dx+dy*dy)/24.);
  vec4 wave = filterWidth*cos(hit.x*kx+hit.y*ky-phase);
  vec4 slope = wave*vec4(1.55,1.19,.45,.17);
  // Half-vector deviation in the tangent plane. Resolve a narrow
  // glitter lobe and a broader, faint sheen from the smaller ripples.
  vec2 d = h.xy/h.z + vec2(dot(kx,slope),dot(ky,slope));
  float d2 = dot(d,d);
  float strength = .72*exp(-d2*142.) + .155*exp(-d2*43.);
  float fade = smoothstep(494.,520.,row);
  return bank + (1.-bank)*vec3(1.,.83,.54)*strength*fade;
}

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
  if (footprint >= 1.5) { color = vec4(glints(coarse, ray, y),1.); return; }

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
  vec3 bank = mix(sum.rgb/sum.a, coarse, smoothstep(.85,1.5,footprint));
  color = vec4(glints(bank, ray, y),1.);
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
    const viewer = gl.getUniformLocation(program,"viewer");
    const phase = gl.getUniformLocation(program,"phase");
    // Deep-water dispersion, g = 245 map units per second squared.
    // Reduce the phase in double precision even on a long-running page.
    const omega = kx.map((x,i) => Math.sqrt(245*Math.hypot(x,ky[i])));
    const cycle = new Float32Array(4);
    return (angle, eye, seconds) => {
      gl.useProgram(program);
      gl.uniform1f(heading, angle);
      if (eye && seconds != null) {
        // The water sector in palace.py is 96 units below the main deck.
        gl.uniform4f(viewer, eye.x, eye.y, eye.h+96, 2/gl.drawingBufferWidth);
        for (let i = 0; i < 4; ++i) cycle[i] = (omega[i]*seconds)%(2*Math.PI);
        gl.uniform4fv(phase,cycle);
      } else gl.uniform4f(viewer,0,0,0,0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  } finally {
    bank.close();
  }
}

// The mask is stored in columns. Skip idle repaints for a skylight,
// a distant gap, or a room where even the horizon is above the sill.
function waterVisible(mask) {
  let count = 0;
  for (let x=0; x<640; x+=5) {
    for (let y=211; y<400; y+=8)
      if (mask[x*400+y] === 255 && ++count >= 12) return true;
  }
  return false;
}

function view(capture) {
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
  let yaw, x, y, h, painted, refineAfter, water, nextWave;
  function draw(mask, angle, pixels, shore, floor, camera, visible, facets, seconds) {
    const words = new Uint32Array(mask.buffer, mask.byteOffset, last.length);
    let i = 0;
    while (i < last.length && words[i] === last[i]) ++i;
    if (shore && (i < last.length || !(painted & 1))) water = waterVisible(mask);
    const running = shore && water && camera && seconds != null && (capture || !software)
      && Math.cos(angle-moonBearing) > 0;
    const layers = (shore ? 1 : 0) | (running ? 2 : 0) | (visible << 2);
    // Straight travel may change the floor even when the same material
    // covers the whole view. Orientation alone suffices for the distant bank.
    const moved = yaw !== angle || i < last.length || painted !== layers ||
      ((floor || running) && (Math.abs(camera.x-x) > .001 || Math.abs(camera.y-y) > .001 || camera.h !== h)) ||
      (floor && floor.changed(facets));
    const now = performance.now();
    if (moved) refineAfter = now + 350;
    const target = !capture && !software && now >= refineAfter ? 2*pixels : pixels;
    const width = Math.min(software ? 960 : 4096, Math.max(640,Math.ceil(target/16)*16));
    // A recorded frame is consumed synchronously. The next read may
    // happen after presentation and must not see an empty swap buffer.
    if (!capture && !moved && canvas.width === width && (!running || now < nextWave)) return;
    nextWave = now + 1000/30;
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
    if (camera) ({x,y,h} = camera);
    if (shore) shore(angle,camera,running ? seconds : null);
    if (floor) floor.draw(camera,angle,visible,facets);
  }
  return {canvas,gl,draw};
}

// The river and deck share a column-major mask. Keep the native paint for
// either layer until its own data is ready. No transfer on the menu.
export function waterline({capture = false} = {}) {
  let surface, shore, floor, failed = false;
  let requested = false, fitting = false, ready = false;
  function hide() {
    if (surface) surface.canvas.hidden = true;
  }
  function fallback(e) {
    hide();
    surface?.canvas.remove();
    failed = true;
    console.warn("Keeping the painted deck", e.message || e.type);
  }
  function draw(anchor, mask, yaw, pixels, { camera, facets, sky = true, finishes = 0, seconds } = {}) {
    ready = false;
    if (!mask || failed) { hide(); return false; }
    try {
      if (sky && !requested) {
        // Avoid loading a panorama for a few distant pinholes.
        let count = 0;
        for (let i=0; i<mask.length; i+=32) if (mask[i] === 255 && ++count >= 80) break;
        if (count >= 80 || capture) requested = true;
      }
      if (!surface) {
        if (!requested && !(camera && facets)) return false;
        surface = view(capture);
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
      surface.draw(mask,yaw,pixels,river,boards,camera,visible,facets,seconds);
      canvas.hidden = false;
      ready = (!sky || !requested || !!river) && visible === finishes;
      return !!river;
    } catch (e) {
      fallback(e);
      return false;
    }
  }
  return { draw, hide, ready: () => ready };
}
