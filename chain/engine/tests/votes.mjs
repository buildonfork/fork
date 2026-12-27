// The vote app and copy. node chain/engine/tests/votes.mjs
import { Engine, TAKE, assert, open, paint, person, settings, tagOf, test, tx, vote, votes } from './kit.mjs';
const T = 1.8e12, S = T / 1000, a = new Engine(), b = new Engine(), fork = person(), ann = person();
/** one chain, made by one engine and checked by another */
const start = (o) => { const c = a.open(settings(o)), d = b.open(settings(o)), id = a.id(c); let time = T; const run = (txs, at = time) => { time = at; const r = a.make(c, at, txs); assert.equal(b.check(d, r.block), 0, b.err()); return r.why.map((w) => (w.ok ? 'ok' : w.error)); }; return { c, d, id, run, state: () => { const s = a.read(c, 3); assert.deepEqual(b.read(d, 3), s); return s; } }; };
const NO = { 40: 'There is no open vote.', 41: 'This vote is over.', 42: 'There is no such choice.', 43: 'This vote is full.', 44: 'Only Fork can open a vote.', 45: 'You already chose this.', 1: 'The app refused this action.' };
const P = (n, text = 'q|a|b') => open(S + 100, n, text);
test('a first vote action that fails leaves nothing behind', () => {
  const x = start(), y = start(), V = (d, w = ann) => tx(w, x.id, 3, d), root = (z) => { const r = a.make(z.c, T, []).block; assert.equal(b.check(z.d, r), 0); return r.toString('hex'); };
  assert.deepEqual(x.run([V(vote(0, tagOf(1))), V(P(1)), V(P(9)), V([4]), V([])]), [NO[40], NO[1], NO[1], NO[1], NO[1]]); y.run([]);
  assert.equal(a.read(x.c, 3), null); assert.equal(root(x), root(y)); assert.equal(a.x.read(x.c, 3), 1);
  assert.deepEqual(x.run([V(P(2), fork)]), ['ok'], 'somebody who failed did not become the one who can open');
  assert.deepEqual(a.read(x.c, 3).subarray(0, 32), fork.key);
});
test('every rule and every number', () => {
  const x = start(), V = (d, w = ann) => tx(w, x.id, 3, d), t = tagOf(1), over = 'x'.repeat(113);
  assert.deepEqual(x.run([V(P(2, 'who|a|b'), fork)]), ['ok']);
  let s = votes(x.state()); assert.deepEqual(s, { count: 1, polls: [{ opened: 1, ends: BigInt(S + 100), counts: Array(8).fill(0), choices: 2, text: 'who|a|b' }] });
  assert.deepEqual(x.run([V(P(2)), V(P(1), fork), V(P(9), fork), V(P(0), fork), V(P(255), fork), V(P(2, ''), fork), V(P(2, over), fork)]), [NO[44], ...Array(6).fill(NO[1])]);
  assert.deepEqual(x.run([V(vote(0, t)), V(vote(0, t)), V(vote(1, t)), V(vote(1, t), fork), V(vote(2, t)), V(vote(255, t)), V(vote(2, tagOf(2)))]), ['ok', NO[45], 'ok', NO[45], NO[42], NO[42], NO[42]]);
  assert.deepEqual(votes(x.state()).polls[0].counts, [0, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(x.run([V(vote(0, t.subarray(1))), V(vote(0, Buffer.alloc(17))), V([5]), V([5, 0]), V([6, 0]), V([4, 1, ...P(2).subarray(2)]), V([0]), V(Buffer.alloc(127, 255))]), Array(8).fill(NO[1]));
  assert.deepEqual(x.run([V(vote(0, Buffer.alloc(16))), V(vote(0, Buffer.alloc(16))), V(vote(1, Buffer.alloc(16, 255)))]), ['ok', NO[45], 'ok']);
  assert.deepEqual(x.run([V(vote(0, tagOf(3)))], T + 99999), ['ok']); assert.deepEqual(x.run([V(vote(0, tagOf(4))), V(vote(1, tagOf(3)))], T + 100000), [NO[41], NO[41]]);
  const before = votes(x.state()).polls[0];
  assert.deepEqual(x.run([V(open(S + 1000, 8, '\0\xff|é'.padEnd(20, '|')), fork)]), ['ok']);
  assert.deepEqual(x.run([V(vote(7, t)), V(vote(0, tagOf(3))), V(vote(6, t))]), ['ok', 'ok', 'ok'], 'everybody has a vote again');
  s = votes(x.state()); assert.deepEqual(s.polls[0], before, 'the finished one stays as it was'); assert.deepEqual(s.polls[1].counts, [1, 0, 0, 0, 0, 0, 1, 0]);
  assert.deepEqual(x.run([V(open(S + 5000, 2, 'x'.repeat(112)), fork)]), ['ok'], 'a new one closes one that is still open'); assert.deepEqual(x.run([V(vote(7, t)), V(vote(1, t))]), [NO[42], 'ok']);
  for (const e of [-(2n ** 63n), -1n, 0n]) { assert.deepEqual(x.run([V(open(e, 2, 'x'), fork), V(vote(0, t))]), ['ok', NO[41]]); }
  assert.deepEqual(x.run([V(open(2n ** 63n - 1n, 2, 'x'), fork), V(vote(0, t))]), ['ok', 'ok']);
  for (let n = 8; n <= 32; n++) assert.deepEqual(x.run([V(P(2, 'n' + n), fork), V(vote(0, t))]).slice(0, 1), ['ok']);
  assert.deepEqual(x.run([V(P(2), fork), V(P(2))]), [NO[1], NO[44]]); s = votes(x.state()); assert.equal(s.count, 32); assert.equal(s.polls[31].text, 'n32');
});
let full;
test('9,000 different tags, and the numbers add up', () => {
  const x = (full = start()); x.run([tx(fork, x.id, 3, open(S + 1e6, 8, 'big'))]); const counts = Array(8).fill(0); let first = 0, no = 0, slow = 0, t0 = performance.now(), made = 0; const inside = [];
  for (let k = 0; k < 9000; k += 200) { const n = Math.min(200, 9000 - k), txs = Array.from({ length: n }, (_, q) => tx(ann, x.id, 3, vote((k + q) % 8, tagOf(k + q)))), t = performance.now(), r = x.run(txs); slow = Math.max(slow, performance.now() - t); r.forEach((w, q) => { if (w === 'ok') { counts[(k + q) % 8]++; made++; inside.push(k + q); } else { assert.equal(w, NO[43]); first ||= k + q; no++; } }); }
  assert.deepEqual(votes(x.state()).polls[0].counts, counts); assert(made <= 8192);
  console.log(`    ${made} fit, the first "full" came at vote ${first}. Slowest block of 200, made and checked: ${slow.toFixed(0)} ms, ${((performance.now() - t0) / 9000).toFixed(2)} ms per vote`);
  // everybody inside can still move
  const some = inside.filter((_, i) => i % 40 === 0 || i > inside.length - 50), r = x.run(some.map((k) => tx(ann, x.id, 3, vote((k + 1) % 8, tagOf(k))))); assert(r.every((w) => w === 'ok')); for (const k of some) { counts[k % 8]--; counts[(k + 1) % 8]++; } assert.deepEqual(votes(x.state()).polls[0].counts, counts);
  // the next one starts empty, although every row is written
  assert.deepEqual(x.run([tx(fork, x.id, 3, open(S + 1e6, 2, 'next'))]), ['ok']); assert(x.run(inside.slice(0, 300).map((k) => tx(ann, x.id, 3, vote(1, tagOf(k))))).every((w) => w === 'ok')); assert.equal(votes(x.state()).polls[1].counts[1], 300);
});
test('the longest search: 256 tags that all want the same row, at the end of the table', () => {
  const x = start(), tag = (k) => { const t = Buffer.alloc(16, 9); t.writeUInt16LE(8191); t.writeUInt32LE(k, 4); return t; }, V = (d, w = ann) => tx(w, x.id, 3, d); x.run([V(P(2), fork)]);
  assert(x.run(Array.from({ length: 256 }, (_, k) => V(vote(0, tag(k))))).every((w) => w === 'ok')); const t = performance.now();
  assert.deepEqual(x.run([V(vote(1, tag(255))), V(vote(1, tag(255))), V(vote(0, tag(256))), V(vote(1, tag(0)))]), ['ok', NO[45], NO[43], 'ok']); console.log(`    ${(performance.now() - t).toFixed(1)} ms for four`);
  assert.deepEqual(votes(x.state()).polls[0].counts.slice(0, 2), [254, 2]);
});
test('a fork takes the votes along and goes its own way', () => {
  const x = start(), V = (d, w = ann) => tx(w, x.id, 3, d); x.run([V(P(2), fork), V(vote(0, tagOf(1)))]); const h = a.make(x.c, T, []).block; assert.equal(b.check(x.d, h), 0);
  for (const apps of [['crown', 'wall', 'names'], []]) {
    const s = settings({ slug: 'kid', apps, parent: { slug: 'test', block: Number(h.readBigUInt64LE(0)), hash: h.subarray(112, 144).toString('hex') } }), f = a.fork(x.c, s), g = b.fork(x.d, s), id = a.id(f); assert.deepEqual(a.read(f, 3), a.read(x.c, 3));
    const r = a.make(f, T, [tx(ann, id, 3, vote(1, tagOf(1))), tx(ann, id, 3, P(2)), tx(fork, id, 3, P(3, 'kid')), tx(ann, x.id, 3, vote(1, tagOf(1)))]); assert.deepEqual(r.why.map((w) => w.ok), [true, false, true, false]); assert.equal(b.check(g, r.block), 0, b.err());
    assert.equal(votes(a.read(x.c, 3)).polls[0].counts[0], 1); assert.equal(votes(a.read(f, 3)).count, 2);
  }
});
test('a copy is its own chain, both ways', () => {
  const c = full.c, k = a.copy(c), before = a.read(c, 3), id = full.id; assert.deepEqual(a.id(k), id);
  a.make(k, T, [tx(ann, id, 0, TAKE), tx(ann, id, 1, paint(1, 1, 1)), tx(fork, id, 3, P(2, 'copy'))]); assert.deepEqual(a.read(c, 3), before); assert.equal(a.read(c, 0).readBigUInt64LE(40), 0n); assert.equal(votes(a.read(k, 3)).count, 3);
  const k2 = a.copy(c), m = a.read(k2, 3); full.run([tx(ann, id, 3, vote(0, tagOf(1)))]); assert.deepEqual(a.read(k2, 3), m); a.drop(c); assert.deepEqual(a.read(k2, 3), m); a.drop(k); a.drop(k2);
});
test('20,000 copies and drops, with votes and 2,000 people in the state', () => {
  const c = a.open(settings({ slug: 'copies' })), id = a.id(c); a.make(c, T, [tx(fork, id, 3, P(2))]); a.make(c, T, Array.from({ length: 2000 }, (_, k) => tx(person(), id, 1, paint(k % 64, (k >> 6) % 64, 1))));
  const size = () => a.x.memory.buffer.byteLength, times = []; for (let k = 0; k < 200; k++) a.drop(a.copy(c)); const m = size(), t0 = performance.now();
  for (let k = 0; k < 20000; k++) { const t = performance.now(), x = a.copy(c); if (k % 10 === 0) { a.make(x, T, [tx(ann, id, 3, vote(0, tagOf(k)))]); } a.drop(x); if (k % 10) times.push(performance.now() - t); }
  times.sort((p, q) => p - q); console.log(`    copy + drop: ${times[times.length >> 1].toFixed(3)} ms in the middle, ${times.at(-20).toFixed(2)} ms at worst; all ${((performance.now() - t0) / 1000).toFixed(1)} s; memory ${(m / 1048576).toFixed(1)} -> ${(size() / 1048576).toFixed(1)} MB`); assert.equal(size(), m);
});
