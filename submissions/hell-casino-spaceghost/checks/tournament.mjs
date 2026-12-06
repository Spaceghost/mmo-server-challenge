// Node 22+. Run against the challenge bridge of an isolated test server.
import assert from "node:assert/strict";
const endpoint = new URL("ws", process.argv[2] || "http://127.0.0.1:8090/");
endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, what) {
  for (let i = 0; i < 130; i++) {
    if (check()) return;
    await delay(40);
  }
  throw Error("Timed out: " + what);
}
class Passenger {
  constructor(name) {
    this.socket = new WebSocket(endpoint);
    this.socket.binaryType = "arraybuffer";
    this.seq = 0;
    this.useSeq = 0;
    this.chips = -1;
    this.events = [];
    this.states = [];
    this.pops = [];
    this.known = new Set();
    let pending = Buffer.alloc(0);
    this.socket.onopen = () =>
      this.frame(1, Buffer.concat([Buffer.of(name.length), Buffer.from(name)]));
    this.socket.onerror = () => {};
    this.socket.onmessage = (e) => {
      pending = Buffer.concat([pending, Buffer.from(e.data)]);
      while (pending.length >= 3) {
        const n = pending.readUInt16LE();
        if (pending.length < n + 2) break;
        const op = pending[2],
          b = pending.subarray(3, n + 2);
        pending = pending.subarray(n + 2);
        if (op === 0x81) this.id = b.readUInt32LE();
        if (op === 0x84) this.known.add(b.readUInt32LE());
        if (op === 0xa5) {
          assert.equal(b.length, 12);
          this.pops.push([
            b.readUInt32LE(),
            b.readUInt32LE(4),
            b.readUInt32LE(8),
          ]);
        }
        if (op === 0xa1) this.chips = b.readUInt32LE();
        if (op === 0xa2) {
          this.state = {
            rev: b.readUInt32LE(),
            kind: b[4],
            phase: b[5],
            hand: b[6],
            street: b[7],
            who: b[8],
            turn: b[9],
            raised: b[10],
            ready: b[11],
            leg: b[44],
            other: b.readUInt32LE(48),
            cards: [...b.subarray(33, 38)],
            foe: [...b.subarray(38, 43)],
            board: [...b.subarray(28, 33)],
          };
          this.states.push(this.state);
          this.chips = b.readUInt32LE(52);
        }
        if (op === 0xa3) {
          this.events.push(b[0]);
          this.chips = b.readUInt32LE(4);
        }
      }
    };
  }
  frame(op, payload) {
    const f = Buffer.alloc(3 + payload.length);
    f.writeUInt16LE(payload.length + 1);
    f[2] = op;
    payload.copy(f, 3);
    this.socket.send(f);
  }
  cmd(verb, arg = 0, lane = 1) {
    const f = Buffer.alloc(11);
    f.writeUInt32LE(++this.seq);
    f[4] = verb;
    f[5] = arg;
    f[6] = lane;
    f.writeUInt32LE(this.state?.rev || 0, 7);
    this.frame(0xa0, f);
    return f;
  }
  close() {
    this.socket.close();
  }
  pop(id) {
    const f = Buffer.alloc(4);
    f.writeUInt32LE(id);
    this.frame(0xa4, f);
    const use = Buffer.alloc(4);
    use.writeUInt32LE(++this.useSeq);
    this.frame(3, use);
  }
}
for (const kind of [0, 1]) {
  const party = Array.from(
    { length: 4 },
    (_, i) => new Passenger("Guest" + kind + i),
  );
  try {
    await until(
      () => party.every((p) => p.chips === 100),
      "four welcome wallets",
    );
    let shooter, target;
    await until(() => {
      shooter = party.find((p) => party.some((q) => p.known.has(q.id)));
      target = party.find((q) => shooter?.known.has(q.id));
      return target;
    }, "two nearby passengers");
    shooter.pop(target.id);
    shooter.pop(target.id);
    await until(
      () => shooter.pops.length && target.pops.length,
      "confetti reached both passengers",
    );
    await delay(250);
    assert.deepEqual(shooter.pops, target.pops);
    assert.deepEqual(shooter.pops[0].slice(0, 2), [shooter.id, target.id]);
    for (const p of party) {
      assert.equal(p.pops.length, p === shooter || p === target ? 1 : 0);
      assert.equal(p.chips, 100);
    }
    for (const p of party) p.cmd(3, kind);
    await until(() => party.every((p) => p.state?.leg === 1), "two semifinals");
    await delay(1100);
    shooter.pop(target.id);
    await delay(180);
    assert.equal(shooter.pops.length, 1);
    assert.equal(target.pops.length, 1);
    for (const p of party) {
      assert.equal(p.chips, 75);
      assert.equal(p.state.foe[0], 255);
      if (kind === 0) {
        assert(p.state.foe.every((c) => c === 255));
        assert(p.state.board.every((c) => c === 255));
      } else assert.notEqual(p.state.foe[1], 255);
    }
    const a = party[0],
      b = party.find((p) => p.id === a.state.other);
    const c = party.find((p) => p !== a && p !== b),
      d = party.find((p) => p.id === c.state.other);
    // Play all four streets in one semifinal; exercise raises, calls and duplicate commands.
    let moves = 0;
    while (a.state.phase === 1) {
      const player = a.state.turn === a.state.who ? a : b;
      const rev = player.state.rev;
      const command = player.cmd(
        4,
        moves === 0 ? 2 : player.state.raised ? 4 : 0,
        1,
      );
      player.frame(0xa0, command);
      moves++;
      await until(
        () => a.state.rev > rev && b.state.rev > rev,
        "new street or action",
      );
      if (moves > 12) throw Error("Hand failed to complete");
    }
    assert.equal(a.state.phase, 2);
    assert.equal(a.state.hand, 1);
    for (const p of [a, b]) assert.notEqual(p.state.foe[0], 255);
    a.cmd(5, 1, 0);
    b.cmd(5, 0, 0);
    await until(
      () => a.state.hand === 2 && b.state.hand === 2,
      "both simultaneous upgrades",
    );
    // A forfeit advances the opponent. A disconnected semifinalist also releases their seat.
    b.cmd(6);
    await until(() => a.events.includes(4), "first finalist");
    d.close();
    await until(
      () => a.state.leg === 2 && c.state.leg === 2,
      "final starts after disconnect",
    );
    assert.equal(a.state.other, c.id);
    a.cmd(6);
    await until(() => c.events.includes(6), "champion purse");
    assert.equal(c.chips, 175);
    console.log(
      (kind ? "Stud" : "Hold’em") +
        " four-player bracket, hidden cards, raises, upgrades, disconnect and 100-chip purse passed",
    );
  } finally {
    party.forEach((p) => p.close());
  }
}
