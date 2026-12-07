const $ = (id) => document.getElementById(id);
let playing = false,
  loading = false;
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
async function embark() {
  if (playing) {
    showDeck();
    return;
  }
  if (loading) return;
  loading = true;
  board.disabled = true;
  board.textContent = "Opening the gangway…";
  try {
    await import("./game.js");
    playing = true;
    showDeck();
  } catch (error) {
    board.textContent = "Try the gangway again";
    board.disabled = false;
    $("boardingNote").textContent =
      "The gangway could not open. Board again to reload.";
    board.onclick = () => location.reload();
    console.error(error);
  }
  loading = false;
}
board.onclick = embark;
$("menuGuide").onclick = () => $("titleGuide").showModal();
$("titleGuide").querySelector("button").onclick = () => $("titleGuide").close();
$("openMenu").onclick = showTitle;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
    if (playing && !title.hidden) showDeck();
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
