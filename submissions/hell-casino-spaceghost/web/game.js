import { openFloor, closeFloor, coreFloor, walkTo } from "./lobby.js";
const $ = (id) => document.getElementById(id);
const names = ["Hold’em Keep", "Five-Card Front"],
  lanes = ["Port", "Center", "Starboard"];
const handNames = [
  "High card",
  "One pair",
  "Two pair",
  "Three of a kind",
  "Straight",
  "Flush",
  "Full house",
  "Four of a kind",
  "Straight flush",
];
const streets = [
  ["Preflop", "Flop", "Turn", "River"],
  ["Second street", "Third street", "Fourth street", "Fifth street"],
];
let ws,
  online = false,
  pending = new Uint8Array(),
  wallet = 0,
  seq = 0,
  coreSeq = 0,
  choice = 0,
  lane = 1,
  near = -1,
  queued = false,
  table = null,
  waiting = false,
  chipTime = 0,
  confirmQuit = false;
function send(op, size, write) {
  if (ws?.readyState !== WebSocket.OPEN) return;
  const d = new DataView(new ArrayBuffer(size + 3));
  d.setUint16(0, size + 1, true);
  d.setUint8(2, op);
  write(d, 3);
  ws.send(d.buffer);
}
function command(verb, arg = 0, l = lane) {
  if (!online || waiting) return;
  waiting = true;
  confirmQuit = false;
  send(0xa0, 11, (d, i) => {
    d.setUint32(i, ++seq, true);
    d.setUint8(i + 4, verb);
    d.setUint8(i + 5, arg);
    d.setUint8(i + 6, l);
    d.setUint32(i + 7, table?.rev || 0, true);
  });
  render();
}
function select(id, walk = true) {
  if ((table && table.phase !== 3) || queued) return;
  choice = id;
  table = null;
  $("feedback").textContent = "";
  if (walk) walkTo(id);
  render();
}
$("holdTab").onclick = () => select(0);
$("studTab").onclick = () => select(1);
$("walk").onclick = () => walkTo(choice);
document.addEventListener("floortarget", (e) => select(e.detail, false));
document.addEventListener("floorreach", (e) => {
  near = e.detail;
  if (!queued && (!table || table.phase === 3) && near >= 0) {
    choice = near;
  }
  render();
});
$("solo").onclick = () => command(1, choice);
$("duel").onclick = () => command(2, choice);
$("tournament").onclick = () => command(3, choice);
$("leave").onclick = () => {
  if (table?.phase === 1 || table?.phase === 2) {
    if (!confirmQuit) {
      confirmQuit = true;
      $("leave").textContent = "Confirm forfeit";
      return;
    }
  }
  command(6);
};
$("free").onclick = () => {
  if (performance.now() < chipTime) return;
  chipTime = performance.now() + 1050;
  send(3, 4, (d, i) => d.setUint32(i, ++coreSeq, true));
};
function hand(target, cards) {
  const root = $(target);
  root.replaceChildren();
  for (const id of cards) {
    const el = document.createElement("span");
    el.className = "playing";
    if (id === 255) {
      el.classList.add("back");
      el.setAttribute("aria-label", "Face down");
    } else {
      const rank = [
          "2",
          "3",
          "4",
          "5",
          "6",
          "7",
          "8",
          "9",
          "10",
          "J",
          "Q",
          "K",
          "A",
        ][id % 13],
        suit = Math.floor(id / 13);
      if (suit === 1 || suit === 2) el.classList.add("red");
      el.textContent = rank;
      const i = document.createElement("i");
      i.textContent = ["♣", "♦", "♥", "♠"][suit];
      el.append(i);
      el.setAttribute(
        "aria-label",
        rank + " of " + ["clubs", "diamonds", "hearts", "spades"][suit],
      );
    }
    root.append(el);
  }
}
function button(root, label, disabled, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.disabled = disabled;
  b.onclick = fn;
  root.append(b);
  return b;
}
function render() {
  const t = table,
    kind = t?.kind ?? choice,
    playing = !!t && t.phase !== 3,
    atTable = online && near === choice;
  $("bank").textContent = online ? wallet.toLocaleString() : "—";
  $("tableName").textContent = names[kind];
  $("holdTab").setAttribute("aria-pressed", String(kind === 0));
  $("studTab").setAttribute("aria-pressed", String(kind === 1));
  $("holdTab").disabled = $("studTab").disabled = playing || queued;
  $("subtitle").textContent = kind
    ? "Five stud cards. Three lanes. Pick where to defend and where to push."
    : "Your chips are the fortress. Defend its three gates through four streets of hold’em.";
  $("rules").textContent = kind
    ? "One down, four up. Send minions into a lane or guard against a push. Breaking a tower damages the enemy stack. The showdown winner gets the pot and a two-point push."
    : "Two private cards and five shared cards. A sentry costs two chips and stays for the run. Guard absorbs two extra raiders on its gate. The best five-card hand takes the pot.";
  $("cardcaption").textContent = kind ? "Stud board" : "Community cards";
  $("cardcaption").hidden = $("community").hidden = !!kind;
  hand("community", t ? t.board : Array(5).fill(255));
  hand(
    "mine",
    t ? t.mine.slice(0, kind ? 5 : 2) : Array(kind ? 5 : 2).fill(255),
  );
  hand(
    "theirs",
    t ? t.foe.slice(0, kind ? 5 : 2) : Array(kind ? 5 : 2).fill(255),
  );
  $("free").disabled = !online;
  $("entrance").hidden = playing || queued;
  $("round").hidden = !t;
  $("walk").disabled = !online || atTable;
  $("walk").textContent = atTable ? "At this table" : "Walk to table";
  for (const id of ["solo", "duel", "tournament"])
    $(id).disabled = !atTable || waiting || wallet < 25;
  $("leave").hidden = !playing && !queued;
  $("leave").textContent = confirmQuit
    ? "Confirm forfeit"
    : queued
      ? "Leave queue"
      : "Leave table";
  if (!t) {
    if (!queued)
      $("result").textContent = !online
        ? "Board to walk to a table."
        : atTable
          ? "You’ve reached the felt. Choose your seat."
          : "Walk to the felt to buy in.";
    return;
  }
  const my = t.who === t.turn,
    locked = waiting || !online;
  $("matchInfo").textContent =
    (t.leg === 1 ? "Semifinal · " : t.leg === 2 ? "Final · " : "") +
    (t.pvp ? "Rival aboard" : "Playing the house") +
    " · Hand " +
    t.hand +
    "/5 · " +
    streets[kind][t.street] +
    " · Pot " +
    t.pot;
  const controls = $("actions"),
    gates = $("lanes");
  controls.replaceChildren();
  gates.replaceChildren();
  lanes.forEach((n, i) => {
    const b = button(
      gates,
      n + " " + t.def[i] + " / " + t.other[i],
      locked || t.phase === 3,
      () => {
        lane = i;
        render();
      },
    );
    b.classList.toggle("active", i === lane);
    b.setAttribute("aria-pressed", String(i === lane));
  });
  const stacks = "You " + t.chips + " · Rival " + t.enemy + " chips.";
  if (t.phase === 1) {
    $("result").textContent = (my ? "Your move. " : "Rival’s move. ") + stacks;
    $("tip").textContent = kind
      ? "Lane numbers are your towers / their towers. A guard stops incoming minions in that lane."
      : "Incoming raid: " +
        t.raid +
        " at " +
        lanes[t.raidLane] +
        ". Numbers are your sentries / theirs.";
    if (t.raised) {
      button(controls, "Call 2", locked || !my, () => command(4, 4));
    } else {
      button(controls, kind ? "Guard lane" : "Guard gate", locked || !my, () =>
        command(4, 0),
      );
      button(
        controls,
        kind ? "Push · 2" : "Build sentry · 2",
        locked || !my || t.chips < 3 || (!kind && t.def[lane] >= 9),
        () => command(4, 1),
      );
      button(
        controls,
        "Raise 2",
        locked || !my || t.chips < 3 || t.enemy < 3,
        () => command(4, 2),
      );
    }
    button(controls, "Fold hand", locked || !my, () => command(4, 3));
  } else {
    const who =
      t.winner === 2 ? "Split" : t.winner === t.who ? "You won" : "Rival won";
    $("result").textContent =
      who + (t.phase === 3 ? " the run. " : " the hand. ") + stacks;
    $("tip").textContent = t.folded
      ? "Hand ended by a fold."
      : handNames[t.mineRank] + " against " + handNames[t.foeRank] + ".";
    if (t.phase === 2) {
      const done = !!(t.ready & (1 << t.who));
      $("tip").textContent += done
        ? " Waiting for the next hand."
        : " Choose one upgrade before the next deal.";
      button(controls, "Take 4 chips", locked || done, () => command(5, 0));
      button(
        controls,
        kind ? "Repair tower" : "Add sentry",
        locked || done || t.def[lane] >= 9,
        () => command(5, 1),
      );
      button(
        controls,
        kind ? "Train minions" : "Train guards",
        locked || done || t.perk >= 2,
        () => command(5, 2),
      );
    }
  }
}
function processFrame(op, b) {
  const u = (i) => b.getUint32(i, true),
    s = (i) => b.getUint16(i, true),
    v = (i) => b.getUint8(i);
  if (op === 0x81) {
    online = true;
    $("status").textContent = "Aboard";
    $("joinButton").disabled = true;
    $("name").disabled = true;
    openFloor(u(0), b.getFloat32(8, true), b.getFloat32(12, true), (x, y) =>
      send(2, 12, (o, i) => {
        o.setUint32(i, ++coreSeq, true);
        o.setFloat32(i + 4, x, true);
        o.setFloat32(i + 8, y, true);
      }),
    );
    render();
  } else if (op >= 0x82 && op <= 0x87) {
    if (op === 0x85) {
      $("compResult").textContent =
        "The house sent " + [1, 5, 25, 100, 1000, 10000][s(4)] + " chips.";
    }
    coreFloor(op, b);
  } else if (op === 0xa1 && b.byteLength === 4) {
    wallet = u(0);
    render();
  } else if (op === 0xa2 && b.byteLength === 56) {
    table = {
      rev: u(0),
      kind: v(4),
      phase: v(5),
      hand: v(6),
      street: v(7),
      who: v(8),
      turn: v(9),
      raised: v(10),
      ready: v(11),
      winner: v(12),
      raidLane: v(13),
      raid: v(14),
      perk: v(15),
      chips: s(16),
      enemy: s(18),
      pot: s(20),
      def: [v(22), v(23), v(24)],
      other: [v(25), v(26), v(27)],
      board: Array.from({ length: 5 }, (_, i) => v(28 + i)),
      mine: Array.from({ length: 5 }, (_, i) => v(33 + i)),
      foe: Array.from({ length: 5 }, (_, i) => v(38 + i)),
      pvp: v(43),
      leg: v(44),
      mineRank: v(45),
      foeRank: v(46),
      folded: v(47),
    };
    wallet = u(52);
    choice = table.kind;
    queued = false;
    waiting = false;
    confirmQuit = false;
    render();
  } else if (op === 0xa3 && b.byteLength === 8) {
    waiting = false;
    confirmQuit = false;
    wallet = u(4);
    const code = v(0);
    if (code === 0) {
      queued = false;
      table = null;
      $("feedback").textContent = "You left the table.";
    }
    if (code === 1 || code === 2 || code === 4) {
      queued = true;
      table = null;
      $("result").textContent =
        code === 4
          ? "Semifinal won. Waiting for the other finalist."
          : (code === 1 ? "Duel queue" : "Tournament entry") +
            " · " +
            v(2) +
            " of " +
            v(3) +
            " seats";
    }
    if (code === 5 || code === 6) {
      queued = false;
      $("feedback").textContent =
        code === 6
          ? "Tournament champion. The 100-chip purse is yours."
          : "Eliminated from the bracket.";
    }
    if (code >= 7) {
      if (code === 8) queued = false;
      $("feedback").textContent =
        code === 9
          ? "That decision is closed. Check the current hand."
          : code === 8
            ? "A seat opened up. Enter again."
            : "A seat costs 25 chips. Finish your current table or draw a comp.";
    }
    render();
  }
}
$("join").onsubmit = (e) => {
  e.preventDefault();
  if (ws && ws.readyState < WebSocket.CLOSING) return;
  const u = new URL("ws", location.href);
  u.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  pending = new Uint8Array();
  coreSeq = 0;
  seq = 0;
  chipTime = 0;
  waiting = false;
  table = null;
  queued = false;
  ws = new WebSocket(u);
  ws.binaryType = "arraybuffer";
  $("status").textContent = "Boarding";
  ws.onopen = () => {
    const n = new TextEncoder().encode(
      $("name")
        .value.replace(/[^a-zA-Z0-9 _.-]/g, "")
        .slice(0, 16) || "Passenger",
    );
    send(1, n.length + 1, (d, i) => {
      d.setUint8(i, n.length);
      new Uint8Array(d.buffer, i + 1).set(n);
    });
  };
  ws.onmessage = (e) => {
    const chunk = new Uint8Array(e.data),
      bytes = new Uint8Array(pending.length + chunk.length);
    bytes.set(pending);
    bytes.set(chunk, pending.length);
    const d = new DataView(bytes.buffer);
    let k = 0;
    while (k + 3 <= bytes.length) {
      const n = d.getUint16(k, true);
      if (!n) {
        ws.close();
        return;
      }
      if (k + 2 + n > bytes.length) break;
      processFrame(bytes[k + 2], new DataView(bytes.buffer, k + 3, n - 1));
      k += n + 2;
    }
    pending = bytes.slice(k);
  };
  ws.onclose = () => {
    online = false;
    table = null;
    queued = false;
    waiting = false;
    near = -1;
    closeFloor();
    $("status").textContent = "Disconnected";
    $("joinButton").disabled = $("name").disabled = false;
    render();
  };
};
render();
