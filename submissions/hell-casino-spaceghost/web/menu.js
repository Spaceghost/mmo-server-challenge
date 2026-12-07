import "./saloon-sound.js";
const $ = (id) => document.getElementById(id);
let playing = false,
  loading = false,
  entry;
const title = $("titleScreen"),
  game = $("voyage"),
  board = $("boardPacket");
function showTitle() {
  if (!playing || document.querySelector("dialog[open]")) return;
  window.dispatchEvent(new Event("blur"));
  game.hidden = true;
  title.hidden = false;
  board.textContent = "Return to the promenade";
  board.focus();
}
function showDeck() {
  game.hidden = false;
  title.hidden = true;
  $("scene").focus();
  try {
    sessionStorage.setItem("hellcasino-aboard", "yes");
  } catch {}
}
async function embark(toWidow = false) {
  if (loading) return;
  loading = true;
  board.disabled = $("playWidow").disabled = true;
  $("boardingNote").textContent = toWidow
    ? "Drawing up a chair…"
    : "Opening the gangway…";
  try {
    entry = await import("./game.js");
    playing = true;
    showDeck();
    await entry.enterPacket(toWidow);
    $("boardingNote").textContent = "";
  } catch (error) {
    game.hidden = true;
    title.hidden = false;
    $("boardingNote").textContent =
      "The gangway could not open. Try boarding again.";
    console.error(error);
  } finally {
    loading = false;
    board.disabled = $("playWidow").disabled = false;
  }
}
board.onclick = () => embark();
$("playWidow").onclick = () => embark(true);
$("menuGuide").onclick = () => $("titleGuide").showModal();
$("titleGuide").querySelector("button").onclick = () => $("titleGuide").close();
$("openMenu").onclick = showTitle;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
    if (playing && !title.hidden) embark();
    else if (!game.hidden) showTitle();
  }
});
try {
  if (
    performance.getEntriesByType("navigation")[0]?.type === "reload" &&
    sessionStorage.getItem("hellcasino-aboard") === "yes"
  )
    embark();
} catch {}
