// The first pass samples Blood's degree-four spherical harmonic field on
// the MAP01 grid. Re-evaluate only when the eye moves. A turn in place
// changes the set of cells in view, but the outgoing direction at each
// sample is identical. Both engines use the same world-space response.
import { wallCharts } from "./charts.js";
import { weight } from "./ellipse.js";
import { bay, left, right, bottom, aisles } from "./tiles.js";

const width = 5*(right-left), height = 2*aisles.length;
const grid = `
const vec2 start = vec2(${left*bay}.,${bottom*bay}.);
const vec2 extent = vec2(${(right-left)*bay}.,${height*bay/2}.);`;

const harmonics = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec3 eye;
uniform sampler2DArray field;
out vec4 light;

// Six alpha channels store a signed position as pairs of nonzero
// base-128 digits. The RGB coefficients keep all 25 terms.
float coordinate(ivec2 tile, int layer) {
  float hi = texelFetch(field,ivec3(tile,layer),0).a;
  float lo = texelFetch(field,ivec3(tile,layer+1),0).a;
  vec2 digits = round(vec2(hi,lo)*255.)-1.;
  return dot(digits,vec2(128.,1.))-8192.;
}

void main() {
  ivec2 tile = ivec2(gl_FragCoord.xy);
  vec4 dc = texelFetch(field, ivec3(tile, 0), 0);
  if (dc.a == 1.) { light = vec4(.5,.5,.5,1.); return; }
  vec3 pos = vec3(coordinate(tile,0),coordinate(tile,2),coordinate(tile,4));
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

// The native mask selects a surface per fragment. Intersect each camera
// ray with that plane and differentiate the hit analytically. Adjacent
// fragments may be on a different stair tread or at right angles.
const material = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
uniform vec3 eye;
uniform int loaded;
uniform vec2 forward;
uniform vec2 resolution;
uniform sampler2D openings;
uniform highp usampler2D planes;
uniform highp isampler2D faces;
uniform highp isampler2D charts;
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

vec2 flatCoords(vec3 p, int axis) {
  return axis == 0 ? p.yz : (axis == 1 ? p.xz : p.xy);
}

// The two full grids start at the same corner of the map. Vertical
// charts have independent height and are rotated in the last fifth of
// the atlas. Clamp to texel centres so adjacent walls never share light.
vec3 lighting(vec3 world, int axis, bool overhead) {
  vec2 gridSize = extent/16.;
  vec2 size = vec2(textureSize(illumination,0));
  vec2 xy = world.xy-start;
  if (axis == 2) {
    vec2 p = clamp(xy/16.,vec2(.5),gridSize-.5);
    if (overhead) p.x += gridSize.x;
    return textureLod(illumination,p/size,0.).rgb;
  }
  bool negative = eye[axis] < world[axis];
  xy[axis] += negative ? -16. : 16.;
  ivec2 square = ivec2(floor(xy/32.));
  ivec2 bays = ivec2(gridSize*.5);
  if (any(lessThan(square,ivec2(0))) || any(greaterThanEqual(square,bays))) return vec3(.5);
  square += ivec2(axis*bays.x, negative ? bays.y : 0);
  ivec3 ids = texelFetch(faces,square,0).xyz;
  int id = ids.y != 0 && world.z > float(ids.z) ? ids.y : ids.x;
  if (id == 0) return vec3(.5);
  vec4 rect = vec4(texelFetch(charts,ivec2(0,id),0));
  vec4 page = vec4(texelFetch(charts,ivec2(1,id),0));
  vec2 p = ((flatCoords(world,axis)-rect.xy)/rect.zw).yx*page.zw;
  vec2 at = page.xy+clamp(p,vec2(.5),page.zw-.5);
  return textureLod(illumination,at/size,0.).rgb;
}

void main() {
  int code = int(texture(openings, vec2(1.-uv.y,uv.x)).r*255.+.5);
  if (code == 0 || code == 255) discard;
  uvec4 face = texelFetch(planes,ivec2(code,0),0);
  int layer = int(face.x)-1;
  if (layer < 0 || (loaded & (1<<layer)) == 0) discard;
  int axis = min(int(face.y),2);
  // Signed 16-bit intercept, little endian like the Wasm memory.
  float position = float(int(face.z)+256*int(face.w)-(face.w>=128u ? 65536 : 0));
  vec2 q = (uv-.5)*vec2(2.,1.25);
  vec2 right = vec2(forward.y,-forward.x);
  vec3 ray = vec3(forward+q.x*right,q.y);
  if (abs(ray[axis]) < 1.e-5) discard;
  float depth = (position-eye[axis])/ray[axis];
  if (depth <= 0.) discard;
  vec3 world = eye+depth*ray;
  vec3 du = vec3(2.*right/resolution.x,0.);
  vec3 dv = vec3(0.,0.,1.25/resolution.y);
  vec3 tilt = ray/ray[axis];
  vec2 dx = flatCoords(depth*(du-tilt*du[axis]),axis);
  vec2 dy = flatCoords(depth*(dv-tilt*dv[axis]),axis);
  vec3 shade = lighting(world,axis,face.y == 3u);
  vec3 dye = grain(flatCoords(world,axis)/128., dx/128., dy/128., layer);
  vec3 fabric = dye*mix(vec3(1.), shade*(255./128.), .92);
  // Keep a little native paint behind the gilt and stained glass.
  float alpha = axis < 2 ? .76 : (face.y == 3u ? .87 : .92);
  color = vec4(fabric*alpha,alpha);
}`;

const finishes = ["HCPLANK","HCPARQ","HCTILE","HCRUNNER","HCDAMASK","HCIRON",
  "MAHOGANY","ROSEWOOD","HCCOFF","HCGLASS"];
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
  if (gl.getError() !== gl.NO_ERROR) throw Error("Finish array unavailable");
  let pending = 0, loaded = 0, ready = 0;
  async function upload(i) {
    const image = await bitmap(finishes[i]);
    try {
      if (image.width !== side || image.height !== side) throw Error("Wrong finish dimensions");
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

export async function surfaceGlass(gl, link, bitmap) {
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
      throw Error("Cannot shade the deck");
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  gl.uniform1i(gl.getUniformLocation(floor,"planes"),5);
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(kind,gl.createTexture());
  gl.texStorage2D(kind,1,gl.RGBA8UI,256,1);
  gl.texParameteri(kind,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(kind,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  function indices(name,slot,w,h,data) {
    gl.uniform1i(gl.getUniformLocation(floor,name),slot);
    gl.activeTexture(gl.TEXTURE0+slot);
    gl.bindTexture(kind,gl.createTexture());
    gl.texImage2D(kind,0,gl.RGBA16I,w,h,0,gl.RGBA_INTEGER,gl.SHORT,data);
    gl.texParameteri(kind,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(kind,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  }
  const {faces,charts} = wallCharts();
  indices("faces",6,2*(right-left),height,faces);
  indices("charts",7,2,charts.length/8,charts);
  if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot upload the wall charts");
  const last = new Uint8Array(1024);
  function changed(facets) {
    for (let i=0; i<last.length; ++i) if (last[i] !== facets[i]) return true;
    return false;
  }
  let x0, y0, h0;
  function draw({x,y,h}, yaw, layers, facets) {
    if (changed(facets)) {
      gl.activeTexture(gl.TEXTURE5);
      gl.texSubImage2D(kind,0,0,0,256,1,gl.RGBA_INTEGER,gl.UNSIGNED_BYTE,facets);
      last.set(facets);
    }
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
  return { prepare, changed, draw };
}
