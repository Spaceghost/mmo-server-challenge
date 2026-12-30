// Re-evaluate the actual SPZ from an eye below the floor. In SPZ
// coordinates north is -Z. In the light map north is the second axis.
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in ivec4 shape;
layout(location=1) in uvec2 paint;
layout(location=2) in uvec3 sh0;
layout(location=3) in uvec3 sh1;
layout(location=4) in uvec3 sh2;
layout(location=5) in uvec3 sh3;
layout(location=6) in uvec3 sh4;
layout(location=7) in uvec3 sh5;
layout(location=8) in vec2 corner;
uniform vec4 pose[10];
uniform vec3 observer;
uniform vec4 patchView;
uniform vec2 surface;
out vec2 delta;
flat out vec4 energy;

vec4 bytesOf(uint word) {
  return vec4((uvec4(word)>>uvec4(0,8,16,24))&255u);
}
vec3 band(uvec3 c, vec4 y) {
  vec4 a = bytesOf(c.x)-128., b = bytesOf(c.y)-128., d = bytesOf(c.z)-128.;
  return mat4x3(a.xyz,vec3(a.w,b.xy),vec3(b.zw,d.x),d.yzw)*y;
}

// Same order and normalization as glassworks/harmonics.blood. The
// direction is the ray from the virtual eye to this particular splat.
vec3 tint(vec3 ray) {
  float x = ray.x, y = ray.y, z = ray.z;
  float xx = x*x, yy = y*y, zz = z*z;
  vec3 sh = band(sh0,vec4(-.48860251*y,.48860251*z,-.48860251*x,1.09254843*x*y));
  sh += band(sh1,vec4(-1.09254843*y*z,.31539157*(3.*zz-1.),-1.09254843*x*z,.54627422*(xx-yy)));
  sh += band(sh2,vec4(-.59004359*y*(3.*xx-yy),2.89061144*x*y*z,-.4570458*y*(5.*zz-1.),.37317633*z*(5.*zz-3.)));
  sh += band(sh3,vec4(-.4570458*x*(5.*zz-1.),1.44530572*z*(xx-yy),-.59004359*x*(xx-3.*yy),2.50334294*x*y*(xx-yy)));
  sh += band(sh4,vec4(-1.77013077*y*z*(3.*xx-yy),.9461747*x*y*(7.*zz-1.),
    -.66904654*y*z*(7.*zz-3.),.10578555*(zz*(35.*zz-30.)+3.)));
  sh += band(sh5,vec4(-.66904654*x*z*(7.*zz-3.),.47308735*(xx-yy)*(7.*zz-1.),
    -1.77013077*x*z*(xx-3.*yy),.62583574*(xx*xx-6.*xx*yy+yy*yy)));
  vec3 dc = (bytesOf(paint.y).rgb/255.-.5)*(.28209479/.15);
  vec3 rgb = clamp(.5+dc+sh/128.,0.,1.);
  return mix(rgb/12.92,pow((rgb+.055)/1.055,vec3(2.4)),step(.04045,rgb));
}

vec4 rotation(uint bits) {
  int major = int(bits >> 30);
  vec4 q = vec4(0.);
  for (int i=3;i>=0;--i) {
    if (i == major) continue;
    float n = float(bits&511u)*(.70710678/511.);
    q[i] = (bits&512u) == 0u ? n : -n;
    bits >>= 10;
  }
  q[major] = sqrt(max(0.,1.-dot(q,q)));
  return q;
}

mat3 basis(vec4 q) {
  float x=q.x,y=q.y,z=q.z,w=q.w;
  return mat3(
    1.-2.*(y*y+z*z), 2.*(x*y+z*w), 2.*(x*z-y*w),
    2.*(x*y-z*w), 1.-2.*(x*x+z*z), 2.*(y*z+x*w),
    2.*(x*z+y*w), 2.*(y*z-x*w), 1.-2.*(x*x+y*y));
}

void main() {
  int i = int(paint.y>>24)*2;
  vec4 piece = pose[i];
  mat3 frame = basis(pose[i+1]);
  vec3 p = piece.xyz+frame*vec3(shape.xyz)*(piece.w/1024.);
  p.y -= surface.x;
  vec3 ray = p-vec3(observer.x,-observer.z,-observer.y);
  if (p.y < 0. || ray.y < .01) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec2 slope = vec2(ray.x,-ray.z)/ray.y;
  vec2 centre = observer.xy+observer.z*slope;

  // Differentiate the ray/plane intersection and project the three
  // rotated axes. Keep the cross term for tilted and glancing splats.
  mat3 axes = frame*basis(rotation(uint(shape.w)));
  vec4 m = bytesOf(paint.x);
  vec3 sigma = 64.*piece.w*exp(m.xyz/16.-10.)*(observer.z/ray.y);
  vec3 a = (vec3(1.,-slope.x,0.)*axes)*sigma;
  vec3 b = (vec3(0.,-slope.y,-1.)*axes)*sigma;
  float xx=dot(a,a), xy=dot(a,b), yy=dot(b,b);
  float det = max(0.,xx*yy-xy*xy);
  // Integrate over the texel before the Cholesky factorization. The
  // determinant ratio keeps the footprint's integrated energy constant.
  // The image of a point H units above the plane moves by
  // 2*H*eye/(H+eye) for a small change in surface slope at normal
  // incidence. Tilt stretches it along the eye ray. Carry this extra
  // covariance through the same determinant correction as the pixel.
  if (surface.y > 0.) {
    bool iron = surface.x > 0. && (abs(centre.x)>112. || abs(centre.y)>80.);
    float roughness = iron ? .024 : surface.y;
    float gap = observer.z*p.y/ray.y;
    float blur = roughness*gap;
    float variance = blur*blur;
    float angle = dot(slope,slope);
    float stretch = min(angle,3.);
    float k = variance*stretch*(2.+stretch)/max(1.e-6,angle);
    xx += variance + k*slope.x*slope.x;
    xy += k*slope.x*slope.y;
    yy += variance + k*slope.y*slope.y;
  }
  xx += patchView.w;
  yy += patchView.w;
  float weight = (m.w/255.)*sqrt(det/max(xx*yy-xy*xy,1.e-16));
  float u = sqrt(xx), v = xy/u;
  mat2 root = mat2(u,v,0.,sqrt(max(0.,yy-v*v)));
  delta = (corner-.5)*7.1;
  vec2 f = (centre-patchView.xy+root*delta)*patchView.z;
  gl_Position=vec4(f,0.,1.);
  energy=vec4(tint(normalize(ray*frame)),1.)*weight;
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 delta;
flat in vec4 energy;
out vec4 color;
void main() {
  float power=exp(-.5*dot(delta,delta));
  if (energy.a*power<.5/255.) discard;
  color=energy*power;
}`;

// Looking across a board moves the reflection more rapidly along one
// axis than the other. The derivatives are in map units per screen pixel.
// Integrate the narrow coat and its broader lobe in premultiplied light.
export const reflected = `
uniform highp sampler2D instrument;
uniform vec4 mirrorArea;
uniform vec2 foot;
uniform bool pavilion;
vec3 lacquer(vec3 paint, vec3 p, vec2 dx, vec2 dy, int layer) {
  if (mirrorArea.z == 0. || abs(p.z)>.25 || (layer>2 && layer!=5)) return paint;
  vec2 st = (p.xy-mirrorArea.xy)*mirrorArea.z+.5;
  if (any(lessThan(st,vec2(0.))) || any(greaterThan(st,vec2(1.)))) return paint;
  vec2 ray = foot-eye.xy;
  // A virtual point at height H below the floor appears at fraction t
  // of its distance to the eye. Then t H = (1-t) eye.z. Estimate that
  // projected height along the line from the observer to the stand.
  float gap = max(0.,dot(foot-p.xy,ray)/max(dot(ray,ray),1.))*eye.z;
  bool tile = layer==2, iron = layer==5;
  float roughness = tile ? .012 : iron ? .024 : .04;
  // Pavilion splats already include their individual height and angle.
  float spread = pavilion ? .09 : .18+roughness*gap;
  vec2 pixel = vec2(length(dx),length(dy));
  float texels = float(textureSize(instrument,0).x)*mirrorArea.z;
  float level = log2(texels*max(max(pixel.x,pixel.y),spread*2.8));
  vec4 light = mix(textureLod(instrument,st,level),
                   textureLod(instrument,st,level+1.85),tile ? .12 : .23);
  vec3 v = normalize(eye-p);
  float glancing = 1.-v.z;
  // The mirror-backed enamel and brushed metal are brighter than
  // the varnish over the two wood finishes.
  float f0 = tile ? .29 : iron ? .4 : layer==1 ? .16 : .11;
  float fresnel = f0+(1.-f0)*glancing*glancing*glancing*glancing*glancing;
  float strength = tile ? .96 : iron ? .82 : .65;
  // The surface map stores sRGB. Match the transfer function used to
  // decode the splat colors before compositing the two in linear light.
  vec3 base = mix(paint/12.92, pow((paint+.055)/1.055,vec3(2.4)), step(.04045,paint));
  vec3 delta = light.rgb-base*light.a;
  vec3 coated = clamp(base+delta*(mirrorArea.w*strength*fresnel),0.,1.);
  return mix(12.92*coated,1.055*pow(coated,vec3(1./2.4))-.055,step(.0031308,coated));
}`;

// The map holds one room or a single instrument. Sight lines to the
// four stands are disjoint. Reuse one VBO and one texture across visits.
export function silver(gl,link,floor,software) {
  const t = gl.TEXTURE_2D;
  gl.uniform1i(gl.getUniformLocation(floor,"instrument"),13);
  const area = gl.getUniformLocation(floor,"mirrorArea");
  const foot = gl.getUniformLocation(floor,"foot");
  const pavilion = gl.getUniformLocation(floor,"pavilion");
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE13);
  gl.bindTexture(t,texture);
  gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texImage2D(t,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  let side, material, half;
  let view, patch, camera, geometry, target, vao, buffer, current, last, failed;
  let x0, y0, h0, size, strength, cx, cy, ex, ey;
  function setup() {
    view = link(gl,fragment,vertex);
    patch = gl.getUniformLocation(view,"patchView");
    camera = gl.getUniformLocation(view,"observer");
    geometry = gl.getUniformLocation(view,"pose[0]");
    material = gl.getUniformLocation(view,"surface");
    target = gl.createFramebuffer();
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,corners);
    gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8,2,gl.UNSIGNED_BYTE,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,t,texture,0);
    gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(t,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(t,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    half = gl.getExtension("EXT_color_buffer_float");
  }
  function resolution(size) {
    if (side === size) return;
    side = size;
    gl.texImage2D(t,0,half ? gl.RGBA16F : gl.RGBA8,side,side,0,
      gl.RGBA,half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,null);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error("No reflection target");
  }
  function reflect(x,y,h,frame) {
    gl.activeTexture(gl.TEXTURE13);
    if (!view) setup();
    gl.bindVertexArray(vao);
    if (current!==frame.vertices) {
      current = frame.vertices;
      buffer ??= gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,current,gl.STATIC_DRAW);
      for (let i=0;i<8;++i) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribDivisor(i,1);
        gl.vertexAttribIPointer(i,i===0 ? 4 : i===1 ? 2 : 3,
          i===0 ? gl.INT : gl.UNSIGNED_INT,96,i===1 ? 16 : 12*i);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot upload reflection splats");
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    resolution(software ? 160 : frame.room ? 1152 : 640);
    gl.viewport(0,0,side,side);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(view);
    // The rings rest .14 units above zero. The two stone floors
    // and the parquet meet their tables at zero.
    const ring = frame.room >= 4;
    const plane = ring ? .14 : 0;
    const wood = ring || frame.room === 2;
    const slope = frame.room ? (wood ? .04 : .012) : 0;
    gl.uniform2f(material,plane,slope);
    gl.uniform3f(camera,x,y,h-plane);
    gl.uniform4fv(geometry,frame.pose);
    gl.uniform4f(patch,cx,cy,2/size,(size/side)**2/12);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,current.length/24);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindVertexArray(null);
    gl.generateMipmap(t);
  }
  function draw(x,y,h,frame) {
    if (failed || (last===frame && x===x0 && y===y0 && h===h0)) return;
    last = frame;
    x0=x; y0=y; h0=h;
    strength = 0;
    if (!frame || h<=0) {
      if (buffer) {
        gl.bindVertexArray(vao);
        gl.deleteBuffer(buffer);
        gl.bindVertexArray(null);
        current = buffer = undefined;
      }
      return;
    }
    ex = frame.pose[0];
    ey = -frame.pose[2];
    const d = Math.hypot(ex-x,ey-y);
    if (d>=600) return;
    // Reserve the space between the stand and the observer for the
    // mirrored upper works, plus a margin around the foot on all sides.
    if (frame.room) {
      // Keep the walls, seats and pillars on a stable world grid.
      size = frame.room>=4 ? 304 : 512;
      cx = 0;
      cy = frame.room>=4 ? 0 : -18;
    } else {
      size = 94+.85*d;
      cx = ex+.425*(x-ex);
      cy = ey+.425*(y-ey);
    }
    try {
      reflect(x,y,h,frame);
      strength = Math.min(1,(600-d)/140);
    } catch(e) {
      if (gl.isContextLost()) throw e;
      failed = true;
      gl.bindTexture(t,texture);
      gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texImage2D(t,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      console.warn("Keeping a matte floor",e.message);
    }
  }
  function bind() {
    if (strength) {
      gl.uniform4f(area,cx,cy,1/size,strength);
      gl.uniform2f(foot,ex,ey);
      gl.uniform1i(pavilion,last.room ? 1 : 0);
    } else gl.uniform4f(area,0,0,0,0);
  }
  return {draw,bind,changed:frame=>!failed && last!==frame};
}
