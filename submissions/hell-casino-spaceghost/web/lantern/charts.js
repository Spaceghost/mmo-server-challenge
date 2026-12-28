// A room can meet both a riser and a lower ceiling over the same
// 32-unit edge. Store both charts and split at the height of the gap.
// The four quarters of the lookup correspond to the four wall normals.
import { bay, barriers, left, right, bottom, aisles } from "./tiles.js";

export function wallCharts() {
  const width = 2*(right-left), height = 2*aisles.length;
  const faces = new Int16Array(width*height*4);
  const charts = new Int16Array((barriers.length+1)*8);
  for (let i=0; i<barriers.length; ++i) {
    const [x,y,u,v,foot,head,s,t] = barriers[i];
    const nx = Math.sign(v-y), ny = Math.sign(x-u);
    const span = Math.abs(x-u)+Math.abs(y-v);
    const origin = nx ? Math.min(y,v) : Math.min(x,u);
    const id = i+1;
    // Chart origin and extent in the wall's local coordinates, then
    // the rotated rectangle in footlights.webp, in light samples.
    charts.set([origin*bay,foot,span*bay,head-foot,s,t,Math.ceil((head-foot)/16),span*2],id*8);
    const col = Math.min(x,u)-left + (nx < 0 ? -1 : 0) + (ny ? width/2 : 0);
    const row = Math.min(y,v)-bottom + (ny < 0 ? -1 : 0) + (nx+ny < 0 ? height/2 : 0);
    for (let k=0; k<span; ++k) {
      const j = 4*(row*width+col+(nx ? k*width : k));
      const other = faces[j];
      if (!other) {
        faces[j] = id;
        continue;
      }
      if (faces[j+1]) throw Error("More than two spans on a wall");
      const lower = foot < charts[other*8+1];
      faces[j] = lower ? id : other;
      faces[j+1] = lower ? other : id;
      const low = faces[j]*8, high = faces[j+1]*8;
      faces[j+2] = (charts[low+1]+charts[low+3]+charts[high+1])/2;
    }
  }
  return {faces,charts};
}
