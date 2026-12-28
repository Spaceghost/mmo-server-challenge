import { landing } from "./paint.js";

let view, deck, count, ready;
self.onmessage = async ({ data }) => {
  try {
    if (data.canvas) view = await landing(data.canvas, data.gpu, () =>
      self.postMessage({ lost: true }));
    if (data.place) {
      await view.select(data.place, data.pose);
      deck = data.place === "promenade";
      const stats = view.stats();
      count = stats.splats;
      ready = stats.ready;
      self.postMessage({ backend: view.backend, stats });
    } else {
      view.draw(...data.pose);
      const stats = deck && view.stats();
      const changed = stats && (stats.splats !== count || stats.ready !== ready);
      self.postMessage({ painted: true, stats: changed ? stats : null });
      if (changed) {
        count = stats.splats;
        ready = stats.ready;
      }
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
