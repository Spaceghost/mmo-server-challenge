// A ray can admit a tile through the nearest doorway even when most of
// its lights are behind a solid wall. Use MAP01 to write depth once before
// blending those splats. Doom keeps its own colours and sprite clipping.
import { Mesh, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial } from "./renderer.js";
import { bay, barriers } from "./tiles.js";

export function partition(scene) {
  const vertices = [];
  for (const [a,b,c,d,foot,head] of barriers) {
    // A tangent is axis-aligned. Recess the depth surface just enough
    // that a Gaussian centred on the panelling still covers the edge of
    // its footprint at a grazing angle.
    const dx = -6*Math.sign(d-b), dz = 6*Math.sign(c-a);
    const x = a*bay+dx, z = b*bay+dz, u = c*bay+dx, v = d*bay+dz;
    vertices.push(x,foot,-z, u,foot,-v, u,head,-v,
                  x,foot,-z, u,head,-v, x,head,-z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices,3));
  const material = new MeshBasicMaterial({colorWrite:false});
  const mesh = new Mesh(geometry,material);
  mesh.scale.setScalar(1/64);
  scene.add(mesh);
  return () => {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  };
}
