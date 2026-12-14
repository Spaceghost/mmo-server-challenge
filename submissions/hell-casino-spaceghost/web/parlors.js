import { cue } from "./saloon-sound.js";
import { cardName } from "./cards.js";

const games = {
  slots: {id: 0, title: "River Bells", action: "Pull the lever", bets: ["Spin"],
    rules: "Three matching reels return 12 chips. A pair returns your chip."},
  roulette: {id: 1, title: "Single-zero roulette", action: "Spin the wheel", bets: ["Black", "Red"],
    rules: "Pick a colour. A match returns 2 chips. Zero goes to the house."},
  dice: {id: 2, title: "Over and Under", action: "Roll the dice", bets: ["Under seven", "Over seven", "Seven"],
    rules: "Two dice. Over or under returns 2 chips. Exactly seven returns 5."},
  war: {id: 3, title: "High Card", action: "Deal two cards", bets: ["Deal"],
    rules: "Draw against the dealer. Aces are high. A win returns 2 chips. A tie returns your chip."},
};
const symbols = ["Bell", "Plum", "Seven", "Star", "Crown"];
const red = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);

export function gamingParlors({deck, available, send, walk, changed}) {
  const el = id => document.getElementById(id);
  const sheet = el("parlorSeat"), sign = el("parlorSign"), wager = el("parlorPlay");
  let nearby, seat, serial = 0, pending = 0, readyAt = 0, timer;
  function ready() {
    clearTimeout(timer);
    const delay = readyAt - performance.now();
    wager.disabled = !!pending || delay > 0;
    if (delay > 0) timer = setTimeout(ready, Math.ceil(delay));
  }
  const groups = new Map();
  for (const station of deck.stations) {
    if (!groups.has(station.parlor)) groups.set(station.parlor, new Set());
    groups.get(station.parlor).add(station.game);
  }
  for (const [parlor, kinds] of groups) {
    const row = document.createElement("section");
    const heading = document.createElement("h4");
    heading.textContent = parlor;
    row.append(heading);
    for (const kind of kinds) {
      const b = document.createElement("button");
      b.textContent = games[kind].title;
      b.dataset.game = kind;
      b.onclick = () => {
        if (!available()) return;
        const s = deck.stations.find(s => s.parlor === parlor && s.game === kind);
        el("register").close();
        walk(s.x/deck.units, -s.y/deck.units, s.face*Math.PI/180);
      };
      row.append(b);
    }
    el("parlorRoutes").append(row);
  }
  function scan(f) {
    let next, best = 82;
    if (available() && f?.active && f.self && !el("voyage").hidden && !sheet.open) {
      const q = f.project(f.self, f.self), p = {x:q.x*deck.units, y:-q.z*deck.units};
      for (const s of deck.stations) {
        const distance = Math.hypot(p.x-s.x, p.y-s.y);
        if (distance < best && deck.nav.visible(p,s,false)) { next=s; best=distance; }
      }
    }
    if (nearby !== next) {
      nearby = next;
      if (next) sign.textContent = games[next.game].title + " · Take a seat";
      sign.hidden = !next;
    }
  }
  sign.onclick = () => {
    if (!nearby || !available() || document.querySelector("dialog[open]")) return;
    seat = nearby;
    const game = games[seat.game], bets = el("parlorBet");
    el("parlorPlace").textContent = seat.parlor;
    el("parlorTitle").textContent = game.title;
    el("parlorTerms").textContent = game.rules;
    el("parlorResult").textContent = "";
    bets.replaceChildren(...game.bets.map((bet, i) => new Option(bet, String(i))));
    bets.parentElement.hidden = game.bets.length === 1;
    wager.textContent = game.action + " · 1 chip";
    ready();
    el("parlorRack").textContent = el("bank").textContent;
    if (document.pointerLockElement) document.exitPointerLock();
    sheet.showModal();
    changed();
  };
  sheet.addEventListener("close", () => { seat = null; pending = 0; changed(); });
  wager.onclick = () => {
    if (!seat || pending) return;
    const id = ++serial;
    if (send(0xae, 6, (d,i) => {
      d.setUint32(i,id,true);
      d.setUint8(i+4,games[seat.game].id);
      d.setUint8(i+5,+el("parlorBet").value);
    })) { pending = id; readyAt = performance.now() + 500; ready(); cue("wheel"); }
  };
  function snapshot(b) {
    if (b.byteLength !== 10 || !seat || b.getUint32(0,true) !== pending || b.getUint8(4) !== games[seat.game].id) return;
    pending = 0;
    ready();
    const [error,a,h,c,paid] = Array.from(new Uint8Array(b.buffer,b.byteOffset+5,5));
    if (error) {
      el("parlorResult").textContent = ["", "Finish the current game first.", "Your rack is empty.", "Give the last round a moment to settle."][error];
      return;
    }
    const outcomes = {
      slots: () => [symbols[a], symbols[h], symbols[c]].join(" · "),
      roulette: () => a === 0 ? "Green zero" : (red.has(a) ? "Red " : "Black ") + a,
      dice: () => a + " + " + h + " = " + (a + h),
      war: () => "You " + cardName(a) + " · Dealer " + cardName(h),
    };
    el("parlorResult").textContent = outcomes[seat.game]() + " — " +
      (paid === 0 ? "House wins." : paid === 1 ? "Chip returned." : paid + " chips returned.");
    cue(paid > 1 ? "win" : "deal");
  }
  document.addEventListener("keydown", e => {
    if (e.key.toLowerCase() === "e" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !sign.hidden &&
        !document.querySelector("dialog[open]")) { e.preventDefault(); sign.click(); }
  });
  return {scan, snapshot, seated: () => sheet.open, reset() { if (sheet.open) sheet.close(); serial = pending = 0; }};
}
