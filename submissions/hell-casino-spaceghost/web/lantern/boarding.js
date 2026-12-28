// Start the deck and the native engines together on New Game. Keep
// graphics off the title screen's download path, and never make movement
// or a successful connection depend on an optional renderer.
export const quality = new URL(location.href).searchParams.get("renderer") || "auto";
export const useGlass = ["auto", "splat", "webgpu", "build"].includes(quality);

let opening;
export function startDeck() {
  if (!useGlass || opening) return;
  const slot = opening = {};
  slot.ready = import("./view.js")
    .then(({ openLantern }) => openLantern(() => slot.lost?.(), "promenade"))
    .then(view => {
      // A device can disappear between the first draw and the first
      // server update. A failed adapter during selection can still retry.
      slot.lost = () => { slot.failed = true; };
      return view;
    })
    .catch(error => console.warn("Using the native deck", error.message));
}

export async function takeDeck(lost) {
  const slot = opening;
  opening = null;
  if (!slot) return null;
  const view = await slot.ready;
  if (slot.failed) {
    view?.dispose();
    return null;
  }
  slot.lost = lost;
  return view;
}

export async function cancelDeck() {
  (await takeDeck(null))?.dispose();
}
