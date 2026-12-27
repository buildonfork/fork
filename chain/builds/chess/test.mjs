// node chain/builds/chess/test.mjs [games]    The program against our tested rules in src/lib/chess.ts, move by move.
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { App, BOARD, DAY, LADDER, build, player } from './native.mjs'; import { Chess } from '../../../src/lib/chess.ts';
const GAMES = Number(process.argv[2]) || 2000, wasm = build(), code = (p) => (p > 0 ? p : p < 0 ? 8 - p : 0), A = player('A'), B = player('B'), C = player('C');
let seed = 20261227; const r = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const ENDS = { mate: 1, stalemate: 2, repetition: 3, fifty: 4, material: 5 }, from = (m) => m & 63, to = (m) => (m >> 6) & 63, pro = (m) => (m >> 12) & 7;
/** puts a position on board 0, as if A and B had played to it */
function put(a, g) { const s = a.state, o = a.at(0); s.fill(0, o, o + BOARD); s[o] = 2; s[o + 3] = g.w ? 0 : 1; s[o + 4] = g.c; s[o + 5] = g.ep < 0 ? 255 : g.ep; s[o + 6] = g.half; s[o + 12] = 9; a.v.setBigInt64(a.s + 88 + o + 24, BigInt(a.now), true); s.set(A, o + 32); s.set(B, o + 64); g.b.forEach((p, i) => { s[o + 96 + i] = code(p); }); }
const same = (a, g) => { const s = a.state, o = a.at(0); let ok = s[o + 3] === (g.w ? 0 : 1) && s[o + 4] === g.c && s[o + 5] === (g.ep < 0 ? 255 : g.ep) && s[o + 6] === g.half; for (let i = 0; i < 64; i++) ok &&= s[o + 96 + i] === code(g.b[i]); if (!ok) assert.fail(g.fen()); };
const key = (f, t, p) => f | (t << 6) | (p << 12);
let asked = 0;
/** asks the program about every move there could be: 64 x 64 squares, and every new piece where a pawn could be made */
function every(a, g, all = true) {
  const o = a.at(0), was = a.state.slice(0, LADDER), l = new Set(g.moves().map((m) => m & 0x7fff)), me = g.w ? A : B, seen = new Set(); let n = 0;
  const ask = (f, t, p) => { asked++; const c = a.move(me, 0, f, t, p), k = key(f, t, p); if (c === 0) { if (!l.has(k)) assert.fail(`the program lets ${f}-${t}=${p} through: ${g.fen()}`); seen.add(k); n++; a.state.set(was); a.state.fill(0, LADDER); } else if (c !== 8 && c !== 9) assert.fail(`${c}`); };
  if (all) for (let f = 0; f < 64; f++) for (let t = 0; t < 64; t++) { ask(f, t, 0); if (t < 8 || t > 55) if (Math.abs(g.b[f]) === 1 || r(20) === 0) for (let p = 1; p < 6; p++) ask(f, t, p); }
  else { for (const k of l) ask(from(k), to(k), pro(k)); for (let i = 0; i < 40; i++) ask(r(64), r(64), r(8) ? 0 : r(6)); }
  if (seen.size !== l.size) assert.fail(`the program refuses a legal move: ${g.fen()}`); assert(Buffer.from(a.state.buffer, a.state.byteOffset, LADDER).equals(was), 'a refused move changed something'); return n;
}
const t0 = Date.now(), say = (t) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  ${t}`);

if (!process.argv.includes('people')) { // the numbers every chess program has to reach
  const LIST = process.argv.includes('games') ? [] : [['start', undefined, [20, 400, 8902]], ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]], ['en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]], ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]], ['checks', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]], ['middle', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]]];
  const a = new App(wasm); for (const [name, fen, want] of LIST) { const g = new Chess(fen); const go = (d) => { put(a, g); if (d === 1) return every(a, g); let n = 0; for (const m of g.gen()) if (g.make(m)) { n += go(d - 1); g.undo(); } return n; }; want.forEach((n, i) => { assert.equal(go(i + 1), n, `${name} ${i + 1}`); }); say(`perft ${name}: ${want.join(' ')}`); }
}
if (!process.argv.includes('people')) { // whole games from the first move, by two people, until the program says it is over
  const a = new App(wasm), ends = {}; let plies = 0, longest = 0;
  for (let n = 0; n < GAMES; n++) {
    a.state.fill(0); const g = new Chess(); let end = null, at = 0, rows; const calm = r(3) === 0; // calm games: few captures, so that repetitions and fifty moves happen
    while (!end) {
      if (at > 1 && at < 239) every(a, g, r(400) === 0); let l = g.moves(); if (calm && at > 10) { const q = l.filter((m) => !g.b[to(m)] && Math.abs(g.b[from(m)]) !== 1); if (q.length) l = q; if (n % 2) { const home = l.filter((m) => g.st.length > 5 && from(m) === to(g.st.at(-10)) && to(m) === from(g.st.at(-10))); if (home.length && r(3)) l = home; } }
      const m = l[r(l.length)]; if (at < 2 || at >= 239 || rows) rows = a.state.slice(LADDER); const c = at === 0 ? a.act(A, [1, from(m), to(m), 0]) : a.move(g.w ? A : B, 0, from(m), to(m), pro(m)); if (c) assert.fail(`${c} ${g.fen()}`); g.make(m); at++; same(a, g); end = g.end(); const o = a.at(0);
      if (a.state[o + 2] !== (end ? ENDS[end] : 0)) assert.fail(`${end} ${a.state[o + 2]} ${g.fen()}`); assert.equal(a.state[o], end ? 3 : at === 1 ? 1 : 2); assert.equal(a.u16(o + 8), at);
    }
    const o = a.at(0), win = a.state[o + 1]; assert.equal(win, end === 'mate' ? (g.w ? 2 : 1) : 3); assert.deepEqual(a.row(A), win === 1 ? [1, 0, 0] : win === 2 ? [0, 0, 1] : [0, 1, 0]); assert.deepEqual(a.row(B), win === 2 ? [1, 0, 0] : win === 1 ? [0, 0, 1] : [0, 1, 0]); assert.equal(a.u32(4), at); assert.equal(a.u32(8), end === 'mate' ? 1 : 0); assert.equal(a.move(g.w ? A : B, 0, 0, 0), 3);
    for (let i = Math.max(0, at - 240); i < at; i++) { const w = a.u16(o + 160 + (i % 240) * 2); assert.equal(w & 0x7fff, g.st[i * 5] & 0x7fff); assert.equal(w >> 15, g.st[i * 5 + 1] ? 1 : 0); }
    ends[end] = (ends[end] ?? 0) + 1; plies += at; longest = Math.max(longest, at);
  }
  say(`${GAMES} games, ${plies} moves, the longest ${longest}, ${asked} questions, all the same. Ends: ${JSON.stringify(ends)}`); for (const e of Object.keys(ENDS)) assert(GAMES < 1000 || ends[e] > 0, `no game ended with ${e}`);
}
{ // the page knows the same moves, writes them the same way, and reads the same board
  const text = readFileSync(new URL('page.html', import.meta.url), 'utf8'), src = text.slice(text.indexOf('/* rules */'), text.indexOf('/* end of rules */')), R = new Function(src + 'return { first, legal, after, san, inCheck };')(); let n = 0;
  for (let k = 0; k < 40; k++) { const g = new Chess(); let q = R.first(); while (!g.end()) { const want = g.moves(), l = R.legal(q); assert.deepEqual(l.map((m) => key(m.f, m.t, m.p)).sort((a, b) => a - b), want.map((m) => m & 0x7fff).sort((a, b) => a - b), g.fen()); const m = want[r(want.length)], w = { f: from(m), t: to(m), p: pro(m) }; assert.equal(R.san(q, w), g.san(m), g.fen()); g.make(m); q = R.after(q, w); assert.deepEqual([q.b, q.black, q.castle, q.ep], [[...g.b].map(code), !g.w, g.c, g.ep < 0 ? 255 : g.ep], g.fen()); assert.equal(R.inCheck(q), g.check()); n++; } }
  say(`the page: ${n} positions, the same moves and the same notation`);
}
{ // people and time
  const a = new App(wasm); a.keep = true; const no = (c, want) => assert.equal(c, want);
  const e4 = [1, 52, 36, 0];
  for (const b of [[], [0], [1], [1, 52, 36], [1, 52, 36, 0, 0], [1, 64, 36, 0], [1, 52, 200, 0], [1, 52, 36, 6], [2, 0], [2, 0, 1, 0, 0, 0], [2, 64, 0, 0, 0, 0, 1, 1, 0], [3, 0, 0, 0, 0], [4, 64, 0, 0, 0, 0], [6, 0, 0, 0, 0, 0], [255], Array(127).fill(1)]) no(a.act(A, b), 1);
  no(a.act(A, [1, 52, 28, 0]), 8); no(a.act(A, [1, 12, 28, 0]), 8); no(a.act(A, [1, 52, 36, 5]), 8); no(a.say(A, 3, 0), 2);
  assert(a.state.every((x) => x === 0));
  no(a.act(A, e4), 0); no(a.move(A, 0, 12, 28), 13); no(a.say(A, 4, 0), 14); no(a.say(A, 5, 0), 14); no(a.say(B, 3, 0), 5); no(a.say(B, 4, 0), 5); no(a.say(B, 5, 0), 5); no(a.say(B, 3, 0, 77), 2); no(a.move(B, 0, 52, 44), 8);
  no(a.say(A, 3, 0), 0); assert.equal(a.state[a.at(0)], 0); no(a.act(A, e4), 0); no(a.move(B, 0, 12, 28), 0); no(a.move(C, 0, 62, 45), 5); no(a.say(C, 3, 0), 5); no(a.move(B, 0, 6, 21), 4); no(a.say(B, 2, 0), 1);
  // offers: only one, a move of the other one is a no, the second offer is a yes
  no(a.say(B, 4, 0), 0); no(a.say(B, 4, 0), 12); no(a.move(A, 0, 62, 45), 0); assert.equal(a.state[a.at(0) + 10], 0); no(a.say(B, 4, 0), 0); no(a.move(B, 0, 1, 18), 0); assert.equal(a.state[a.at(0) + 10], 2); no(a.say(A, 4, 0), 0); assert.deepEqual([...a.state.subarray(a.at(0), a.at(0) + 3)], [3, 0, 6]); assert.equal(a.row(A), null); no(a.say(A, 4, 0), 3);
  // time: one second too early, then right. Before five moves each nobody wins
  no(a.act(A, e4), 0); let i = 1; no(a.move(B, i, 12, 28), 0); a.now += DAY - 1; no(a.say(B, 5, i), 10); a.now += 1; no(a.say(A, 5, i), 11); no(a.say(B, 5, i), 0); assert.deepEqual([...a.state.subarray(a.at(i), a.at(i) + 3)], [3, 0, 8]); assert.equal(a.row(B), null);
  // late but not claimed: the move still counts
  no(a.act(A, e4), 0); no(a.move(B, 2, 12, 28), 0); a.now += 3 * DAY; no(a.move(A, 2, 62, 45), 0); no(a.say(A, 5, 2), 10);
  const long = (a, i, w, b) => { for (const [f, t] of [[48, 40], [8, 16], [49, 41], [9, 17], [50, 42], [10, 18], [51, 43], [11, 19], [62, 45]]) assert.equal(a.move(a.state[a.at(i) + 3] ? b : w, i, f, t), 0); };
  { const a = new App(wasm); assert.equal(a.act(A, e4), 0); assert.equal(a.move(B, 0, 12, 28), 0); long(a, 0, A, B); assert.equal(a.say(A, 3, 0), 0); assert.deepEqual([a.row(A), a.row(B)], [[0, 0, 1], [1, 0, 0]]); assert.equal(a.state[a.at(0) + 1], 2);
    assert.equal(a.act(B, e4), 0); assert.equal(a.move(A, 1, 12, 28), 0); long(a, 1, B, A); a.now += DAY; assert.equal(a.say(B, 5, 1), 0); assert.deepEqual([a.row(A), a.row(B)], [[0, 0, 2], [2, 0, 0]]); }
  { // time against a king alone is a draw
    const a = new App(wasm), g = new Chess('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1'); put(a, g); a.v.setUint16(a.s + 88 + a.at(0) + 8, 40, true); a.now += DAY; assert.equal(a.say(B, 5, 0), 0); assert.deepEqual([a.state[a.at(0) + 1], a.row(A), a.row(B)], [3, [0, 1, 0], [0, 1, 0]]); put(a, g); a.state[a.at(0) + 3] = 1; a.v.setUint16(a.s + 88 + a.at(0) + 8, 40, true); a.now += DAY; assert.equal(a.say(A, 5, 0), 0); assert.equal(a.state[a.at(0) + 1], 1); }
  { // three games at once and no more, then all boards taken
    const a = new App(wasm); for (let n = 0; n < 3; n++) assert.equal(a.act(A, e4), 0); assert.equal(a.act(A, e4), 6); assert.equal(a.act(B, e4), 0); assert.equal(a.move(A, 3, 12, 28), 6); for (let n = 0; n < 60; n++) assert.equal(a.act(player(n), e4), 0); assert.equal(a.act(C, e4), 7); for (let n = 0; n < 64; n++) assert.equal(a.state[a.at(n)], 1);
    a.now += 3599; assert.equal(a.act(C, e4), 7); a.now += 1; assert.equal(a.act(C, e4), 0); assert.equal(a.u32(a.at(0) + 12), 65); assert.equal(a.state[a.at(0)], 1); assert.equal(a.move(player(3), 7, 12, 28), 13);
    // a finished one goes before a waiting one, and a game nobody came back to is settled when its board is needed
    assert.equal(a.move(C, 4, 12, 28), 0); long(a, 4, player(0), C); a.now += DAY; const p = player('new'); for (let n = 1; n < 64; n++) if (n !== 4) { a.state[a.at(n)] = 1; a.v.setBigInt64(a.s + 88 + a.at(n) + 24, BigInt(a.now), true); } a.v.setBigInt64(a.s + 88 + a.at(0) + 24, BigInt(a.now), true); assert.equal(a.act(p, e4), 0); assert.equal(a.game(4), 66); assert.deepEqual([a.row(player(0)), a.row(C)], [[1, 0, 0], [0, 0, 1]]); }
  { // the ladder with more people than rows: never breaks, and nobody loses a row with many games to a newcomer nearby
    const a = new App(wasm), strong = player('strong'); const win = (w, b) => { a.state.fill(0, 0, LADDER); a.act(w, e4); for (const [x, f, t] of [[b, 12, 28], [w, 61, 34], [b, 1, 18], [w, 59, 31], [b, 6, 21], [w, 31, 13]]) assert.equal(a.move(x, 0, f, t), 0); assert.equal(a.state[a.at(0) + 2], 1); }; for (let n = 0; n < 30; n++) win(strong, player('weak' + n)); for (let n = 0; n < 1500; n++) win(player('w' + n), player('l' + n)); assert.deepEqual(a.row(strong), [30, 0, 0]); let full = 0; const seen = new Set(); for (let n = 0; n < 512; n++) { const k = Buffer.from(a.state.subarray(LADDER + n * 40, LADDER + n * 40 + 32)).toString('hex'); if (!/^0+$/.test(k)) { full++; assert(!seen.has(k)); seen.add(k); } } assert(full > 500, `${full}`); say(`ladder: 3000 people on ${full} rows`); }
  // bytes nobody would send on purpose
  { const a = new App(wasm); for (let n = 0; n < 300000; n++) { const l = r(12), d = Array.from({ length: l }, (_, i) => (i === 0 ? r(7) : i === 1 ? r(8) : i === 2 ? r(40) : i < 6 ? 0 : r(66))); const c = a.act([A, B, C, player(1), player(2)][r(5)], d); assert(c >= 0 && c <= 14, `${c}`); if (r(1000) === 0) a.now += r(DAY); } say('300000 random actions, never anything else than a clear no'); }
  say('people, time, offers, full boards: fine');
}
