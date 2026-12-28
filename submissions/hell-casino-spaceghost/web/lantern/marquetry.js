import { weight } from "./ellipse.js";
// The first pass samples Blood's degree-four spherical harmonic field on
// the MAP01 grid. Re-evaluate only when the eye moves. A turn in place
// changes the set of cells in view, but the outgoing direction at each
// sample is identical. Both engines use the same world-space response.
import { bay, left, right, bottom, aisles } from "./tiles.js";

const width = 2*(right-left), height = 2*aisles.length;
const grid = `
const vec2 start = vec2(${left*bay}.,${bottom*bay}.);
const vec2 extent = vec2(${width*bay/2}.,${height*bay/2}.);`;

const harmonics = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec3 eye;
uniform sampler2DArray field;
in vec2 uv;
out vec4 light;
${grid}

void main() {
  ivec2 tile = ivec2(gl_FragCoord.xy);
  vec4 dc = texelFetch(field, ivec3(tile, 0), 0);
  vec3 pos = vec3(start+uv*extent, dc.a*255.-128.);
  vec3 d = normalize((pos-eye).xzy*vec3(1.,1.,-1.));
  float x = d.x, y = d.y, z = d.z;
  float xx = x*x, yy = y*y, zz = z*z;
  float bands[24] = float[24](
    -0.48860251*y, 0.48860251*z, -0.48860251*x,
    1.09254843*x*y, -1.09254843*y*z, 0.31539157*(3.*zz-1.),
    -1.09254843*x*z, 0.54627422*(xx-yy),
    -0.59004359*y*(3.*xx-yy), 2.89061144*x*y*z, -0.4570458*y*(5.*zz-1.),
    0.37317633*z*(5.*zz-3.), -0.4570458*x*(5.*zz-1.),
    1.44530572*z*(xx-yy), -0.59004359*x*(xx-3.*yy),
    2.50334294*x*y*(xx-yy), -1.77013077*y*z*(3.*xx-yy),
    0.9461747*x*y*(7.*zz-1.), -0.66904654*y*z*(7.*zz-3.),
    0.10578555*(zz*(35.*zz-30.)+3.), -0.66904654*x*z*(7.*zz-3.),
    0.47308735*(xx-yy)*(7.*zz-1.), -1.77013077*x*z*(xx-3.*yy),
    0.62583574*(xx*xx-6.*xx*yy+yy*yy));
  vec3 response = .5+(dc.rgb-.5)*(.28209479/.15);
  for (int i=0; i<24; i++) {
    vec3 sh = texelFetch(field, ivec3(tile, i+1), 0).rgb;
    response += ((sh*255.-128.)/128.)*bands[i];
  }
  light = vec4(response,1.);
}`;

// A visplane has constant elevation. Intersect each camera ray with
// that plane analytically, including both derivatives of the footprint.
// At a stair tread the neighbouring fragment can be on another plane.
const material = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
uniform vec3 eye;
uniform int loaded;
uniform vec2 forward;
uniform vec2 resolution;
uniform sampler2D openings;
uniform sampler2D illumination;
uniform sampler2DArray finishes;
in vec2 uv;
out vec4 color;
${grid}
${weight}

vec3 grain(vec2 world, vec2 dx, vec2 dy, int layer) {
  float side = float(textureSize(finishes,0).x);
  vec3 mip = textureGrad(finishes, vec3(world,layer), dx, dy).rgb;
  dx *= side;
  dy *= side;
  float footprint = max(length(dx),length(dy));
  if (footprint >= 1.65) return mip;
  vec2 p = fract(world)*side-.5;
  vec2 spread = (dx*dx+dy*dy)/12.+vec2(.22);
  float shear = (dx.x*dx.y+dy.x*dy.y)/12.;
  vec4 sum = vec4(0.);
  ivec2 base = ivec2(floor(p));
  for (int j=-1; j<=2; ++j) for (int i=-1; i<=2; ++i) {
    ivec2 at = base+ivec2(i,j);
    vec2 d = p-vec2(at);
    vec4 texel = texelFetch(finishes, ivec3(at & (int(side)-1),layer),0);
    sum += weighted(texel,d,spread,shear);
  }
  return mix(sum.rgb/sum.a,mip,smoothstep(.85,1.65,footprint));
}

void main() {
  int code = int(texture(openings, vec2(1.-uv.y,uv.x)).r*255.+.5);
  if (code == 0 || code == 255 || uv.y >= .5) discard;
  int layer = (code & 7)-1;
  if (layer < 0 || (loaded & (1<<layer)) == 0) discard;
  float y = float((code>>3)*4-48);
  vec2 ray = (uv-.5)*vec2(2.,1.25);
  float depth = (y-eye.z)/ray.y;
  if (depth <= 0.) discard;
  vec2 right = vec2(forward.y,-forward.x);
  vec2 offset = (forward+ray.x*right)*depth;
  vec2 world = eye.xy+offset;
  vec2 dx = right*(2.*depth/resolution.x);
  vec2 dy = offset*(-1.25/(ray.y*resolution.y));
  vec3 shade = textureLod(illumination, (world-start)/extent, 0.).rgb;
  vec3 dye = grain(world/128., dx/128., dy/128., layer);
  vec3 fabric = dye*mix(vec3(1.), shade*(255./128.), .92);
  // Keep a little of the native detail below the lit surface.
  const float alpha = .92;
  color = vec4(fabric*alpha,alpha);
}`;

const finishes = ["HCPLANK","HCPARQ","HCTILE","HCRUNNER","HCDAMASK","HCIRON"];
const side = 1024;

function fabrics(gl, bitmap) {
  // Allocate the array once, then retrieve only the finishes visible in
  // MAP01. Missing layers retain their native appearance independently.
  const t = gl.TEXTURE_2D_ARRAY;
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(t, gl.createTexture());
  gl.texStorage3D(t, Math.log2(side)+1, gl.RGBA8, side, side, finishes.length);
  gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const ext = gl.getExtension("EXT_texture_filter_anisotropic");
  if (ext) gl.texParameterf(t,ext.TEXTURE_MAX_ANISOTROPY_EXT,
    Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  if (gl.getError() !== gl.NO_ERROR) throw Error("Floor array unavailable");
  let pending = 0, loaded = 0, ready = 0;
  async function upload(i) {
    const image = await bitmap(finishes[i]);
    try {
      if (image.width !== side || image.height !== side) throw Error("Wrong floor dimensions");
      gl.activeTexture(gl.TEXTURE3);
      gl.texSubImage3D(t,0,0,0,i,side,side,1,gl.RGBA,gl.UNSIGNED_BYTE,image);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot load "+finishes[i]);
      loaded |= 1<<i;
    } finally {
      image.close();
    }
  }
  return visible => {
    for (let i=0; i<finishes.length; ++i) {
      if (!((visible & ~pending) & (1<<i))) continue;
      pending |= 1<<i;
      upload(i).catch(e => console.warn("Keeping "+finishes[i],e.message));
    }
    // Generate one mip chain even when several requests completed
    // together. The camera stays valid until this changes the layer mask.
    if (loaded !== ready) {
      gl.activeTexture(gl.TEXTURE3);
      gl.generateMipmap(t);
      ready = loaded;
    }
    return visible & ready;
  };
}

export async function floorGlass(gl, link, bitmap) {
  const samples = await bitmap("footlights");
  try {
    if (samples.width !== width || samples.height !== height*25) throw Error("Wrong lighting grid");
    const t = gl.TEXTURE_2D_ARRAY;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(t,gl.createTexture());
    gl.texStorage3D(t,1,gl.RGBA8,width,height,25);
    gl.texSubImage3D(t,0,0,0,0,width,height,25,gl.RGBA,gl.UNSIGNED_BYTE,samples);
    gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot upload the lighting grid");
  } finally {
    samples.close();
  }
  const prepare = fabrics(gl,bitmap);
  const light = link(gl, harmonics);
  gl.uniform1i(gl.getUniformLocation(light, "field"),2);
  const point = gl.getUniformLocation(light,"eye");
  const floor = link(gl, material);
  gl.uniform1i(gl.getUniformLocation(floor,"openings"),1);
  gl.uniform1i(gl.getUniformLocation(floor,"finishes"),3);
  gl.uniform1i(gl.getUniformLocation(floor,"illumination"),4);
  const eye = gl.getUniformLocation(floor,"eye");
  const forward = gl.getUniformLocation(floor,"forward");
  const resolution = gl.getUniformLocation(floor,"resolution");
  const loaded = gl.getUniformLocation(floor,"loaded");
  const kind = gl.TEXTURE_2D;
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(kind, texture);
  gl.texStorage2D(kind, 1, gl.RGBA8, width,height);
  gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const field = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, field);
  try {
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,kind,texture,0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error("Cannot shade the floor");
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  let x0, y0, h0;
  function draw({x,y,h}, yaw, layers) {
    if (x !== x0 || y !== y0 || h !== h0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, field);
      gl.viewport(0,0,width,height);
      gl.useProgram(light);
      gl.uniform3f(point,x,y,h);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      x0=x; y0=y; h0=h;
    }
    const { width: w, height: v } = gl.canvas;
    gl.viewport(0,0,w,v);
    gl.useProgram(floor);
    gl.uniform1i(loaded,layers);
    gl.uniform3f(eye,x,y,h);
    gl.uniform2f(forward,Math.sin(yaw),Math.cos(yaw));
    gl.uniform2f(resolution,w,v);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  return { prepare, draw };
}
