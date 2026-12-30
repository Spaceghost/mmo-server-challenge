// The canvas is premultiplied sRGB. Integrate in linear light with
// exact integer sums, then premultiply again on the final store.
// Sixteen 65535 * 255 terms fit in 28 bits. Split the 12 bits of
// coverage between the three spare nibbles so a full 4096 by 2560
// frame fits within the standard 128 MiB storage binding limit.
const shader = `
struct Pixel {
  r: u32,
  g: u32,
  b: u32,
}
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> sum: array<Pixel>;
@group(0) @binding(2) var<storage,read> result: array<Pixel>;
@group(0) @binding(3) var<uniform> count: f32;

fn coverage(p: Pixel) -> u32 {
  return (p.r >> 28) | ((p.g >> 24) & 240u) | ((p.b >> 20) & 3840u);
}
fn light(p: Pixel) -> vec3u {
  return vec3u(p.r,p.g,p.b) & vec3u(0x0fffffffu);
}

@compute @workgroup_size(8,8)
fn collect(@builtin(global_invocation_id) at: vec3u) {
  let size = textureDimensions(source);
  if (any(at.xy >= size)) { return; }
  let texel = textureLoad(source, at.xy, 0);
  let a = u32(round(255. * texel.a));
  if (a == 0u) { return; }
  let value = min(vec3f(1.),texel.rgb/texel.a);
  let linear = select(pow((value+.055)/1.055,vec3f(2.4)), value/12.92,
                      value <= vec3f(.04045));
  let i = at.y*size.x + at.x;
  let old = sum[i];
  let colour = light(old) + a*vec3u(round(65535.*linear));
  let alpha = coverage(old) + a;
  sum[i] = Pixel(colour.r | ((alpha & 15u) << 28),
                 colour.g | ((alpha & 240u) << 24),
                 colour.b | ((alpha & 3840u) << 20));
}

@vertex fn triangle(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let xy = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(2.*xy-1., 0., 1.);
}

@fragment fn resolve(@builtin(position) xy: vec4f) -> @location(0) vec4f {
  let p = result[u32(xy.y) * textureDimensions(source).x + u32(xy.x)];
  let a = f32(coverage(p));
  if (a == 0.) { return vec4f(0.); }
  let v = vec3f(light(p)) / (65535.*a);
  let srgb = select(1.055*pow(v,vec3f(1./2.4))-.055, 12.92*v,
                    v <= vec3f(.0031308));
  return vec4f(srgb,1.) * (a/(255.*count));
}`;

// One surface for the current projection, one for the running total.
// A projection is consumed before this task returns the canvas to the
// compositor. No device-to-host transfer on either live renderer.
export async function webgpu(canvas, device) {
  const context = canvas.getContext("webgpu");
  const config = context.getConfiguration?.();
  if (!config || !(config.usage & GPUTextureUsage.COPY_SRC) ||
      !["rgba8unorm", "bgra8unorm"].includes(config.format)) return;
  // Use the same pipelines across resizes and room changes.
  const { format } = config;
  const module = device.createShaderModule({ code: shader });
  const [collect, resolve] = await Promise.all([
    device.createComputePipelineAsync({
      layout: "auto", compute: { module, entryPoint: "collect" },
    }),
    device.createRenderPipelineAsync({
      layout: "auto", vertex: { module, entryPoint: "triangle" },
      fragment: { module, entryPoint: "resolve", targets: [{ format }] },
    }),
  ]);
  return () => {
    const { width, height } = canvas;
    const bytes = width * height * 12;
    if (bytes > device.limits.maxStorageBufferBindingSize) return;
    const size = { width, height };
    const frame = device.createTexture({
      size, format, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });
    const buffer = device.createBuffer({
      size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const total = device.createBuffer({
      size: 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const source = { binding: 0, resource: frame.createView() };
    const add = device.createBindGroup({
      layout: collect.getBindGroupLayout(0),
      entries: [source, { binding: 1, resource: { buffer } }],
    });
    const finish = device.createBindGroup({
      layout: resolve.getBindGroupLayout(0),
      entries: [source, { binding: 2, resource: { buffer } },
        { binding: 3, resource: { buffer: total } }],
    });
    const count = new Float32Array(1);
    return {
      take(n, present) {
        const target = context.getCurrentTexture();
        const encoder = device.createCommandEncoder();
        if (n === 1) encoder.clearBuffer(buffer);
        encoder.copyTextureToTexture({ texture: target }, { texture: frame }, size);
        const pass = encoder.beginComputePass();
        pass.setPipeline(collect);
        pass.setBindGroup(0, add);
        pass.dispatchWorkgroups(Math.ceil(width/8), Math.ceil(height/8));
        pass.end();
        if (present) {
          count[0] = n;
          device.queue.writeBuffer(total, 0, count);
          const render = encoder.beginRenderPass({ colorAttachments: [{
            view: target.createView(), loadOp: "clear", storeOp: "store",
            clearValue: { r:0, g:0, b:0, a:0 },
          }] });
          render.setPipeline(resolve);
          render.setBindGroup(0, finish);
          render.draw(3);
          render.end();
        }
        device.queue.submit([encoder.finish()]);
      },
      dispose() {
        frame.destroy();
        buffer.destroy();
        total.destroy();
      },
    };
  };
}
