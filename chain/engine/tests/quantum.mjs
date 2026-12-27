// The quantum-safe signatures. The signatures here are made by OpenSSL, the engine checks them with solana-ml-dsa.
// node quantum.mjs            Another engine file: ENGINE=file node quantum.mjs
import { randomBytes } from 'node:crypto';
import { APPS, Engine, KEY, KEYS, NONE, SEAL, TAKE, assert, bare, claim, endOf, link, open, paint, person, qtx, quantum, seal, sealBlock, settings, sha, signBlock, tagOf, test, tx, txsOf, vote } from './kit.mjs';
const e = new Engine(), z = new Engine();
// '' = it worked, otherwise the sentence
for (const f of ['make', 'makeBy']) { const old = e[f].bind(e); e[f] = (...a) => { const r = old(...a); return { ...r, why: r.why.map((w) => (w.ok ? '' : w.why ?? w.error ?? 'no')) }; }; }
/** the same chain twice: e makes the blocks, z checks them like a browser */
const pair = (s) => [e.open(s), z.open(s)];
let clock = 1_800_000_000_000; const next = () => (clock += 1000);
/** z refuses the block, says why, and stays exactly where it was */
const refuse = (b, block, want, why) => { const before = z.copy(b), r = z.check(b, block); assert.equal(r, want, `${why}: got ${r} ${z.err()}`); for (const a of [...APPS.keys()]) assert.deepEqual(z.read(b, a), z.read(before, a)); assert.deepEqual(z.quantum(b), z.quantum(before)); const [x, y] = [b, before].map((c) => z.make(z.copy(c), clock + 1).block); assert.deepEqual(x, y, 'the state is not what it was'); z.drop(before); };
const MAKER = 7, SHAPE = 1;
const WRONG = (() => { /* learn the numbers from the engine instead of writing them down */ const [a, b] = pair(settings()), id = e.id(a), f = quantum(person()); const m = e.make(a, next(), [link(f, id, true)]).block; const maker = z.check(b, m), shape = z.check(b, m.subarray(0, 100)); return { maker, shape }; })();
assert(WRONG.maker && WRONG.shape && WRONG.maker !== WRONG.shape);

/** a tile nobody has painted yet */
let tile = 100; const spot = () => paint(++tile % 30, Math.floor(tile / 30), 1);
const old = person(), fork = quantum(person()), ann = person();
const [a, b] = pair(settings({ apps: APPS.slice(0, 3) })), id = e.id(a);
const both = (txs, by = fork, maker) => { const m = maker ? e.makeBy(a, next(), txs, maker.key) : e.make(a, next(), txs); const block = e.quantum(a) ? sealBlock(m.block, id, by) : m.block; assert.equal(z.check(b, block), 0, z.err()); return { ...m, block }; };

test('before the switch: old signatures only', () => {
  const r = both([tx(ann, id, 0, TAKE), tx(ann, id, 2, claim('ann')), tx(old, id, 1, paint(1, 2, 3))]); assert.deepEqual(r.why, ['', '', '']);
  const q = quantum(ann); assert(both([qtx(q, id, 0, TAKE)]).why[0].includes('does not take')); assert(both([link(q, id)]).why[0]); assert.equal(e.quantum(a), null);
  // a block of Fork's server with a new signature is refused too
  const m = e.make(e.copy(a), clock + 5).block; refuse(b, sealBlock(Buffer.concat([m, Buffer.alloc(SEAL)]), id, fork), WRONG.maker, 'new signature too early');
});
test('the switch: only as the first action, and it names the key of the server', () => {
  const c = e.copy(a), t = clock + 9;
  assert.deepEqual(e.make(c, t, [tx(ann, id, 1, paint(1, 1, 1)), link(fork, id, true)]).why.map(Boolean), [false, true]);
  const d = e.copy(a), wrong = link(fork, id, true); wrong[wrong.length - 1] ^= 1; assert(e.make(d, t, [wrong]).why[0]); assert.equal(e.quantum(d), null);
  const m = e.make(a, next(), [link(fork, id, true)]); assert.equal(m.why[0], ''); const n = Number(m.block.readBigUInt64LE(0));
  refuse(b, m.block, WRONG.maker, 'the switch without a signature'); refuse(b, bare(m.block), WRONG.maker, 'the switch with its signature cut off'); refuse(b, sealBlock(m.block, id, quantum(person())), WRONG.maker, 'the switch signed by somebody else');
  assert.equal(z.quantum(b), null); assert.equal(z.check(b, sealBlock(m.block, id, fork)), 0, z.err());
  const q = z.quantum(b); assert.deepEqual([q.since, q.open, q.keys], [n, 0, 1]); assert(q.guard.equals(fork.key)); assert(z.key(b, fork.key).equals(fork.pub)); assert(both([link(quantum(old), id, true)]).why[0].includes('already'));
});
const q = quantum(ann), fresh = quantum();
test('from then on: the old key alone is good for nothing', () => {
  assert(both([tx(ann, id, 0, TAKE)]).why[0].includes('quantum-safe')); assert(both([qtx(q, id, 1, spot())]).why[0].includes('no quantum-safe key'));
  assert.deepEqual(both([link(q, id), qtx(q, id, 1, spot()), link(fresh, id), qtx(fresh, id, 2, claim('new'))]).why, ['', '', '', '']);
  // the name from before still belongs to ann: nobody else can take it, and the address is the same
  assert(both([qtx(fresh, id, 2, claim('ann'))]).why[0]); assert(e.read(a, 0).includes(ann.key)); assert(both([tx(ann, id, 0, TAKE)]).why[0]);
});
test('one address, one key, for good', () => {
  assert(both([link(q, id)]).why[0].includes('already')); const second = quantum(ann); assert(both([link(second, id)]).why[0].includes('already')); assert(both([qtx(second, id, 0, TAKE)]).why[0].includes('wrong'));
});
test('fake signatures: every one is refused, in an action', () => {
  const bad = []; const good = qtx(q, id, 1, spot()), at = good.length - SEAL, change = (t, i, v) => { const c = Buffer.from(t); c[i] = v ?? c[i] ^ (1 << (i % 8)); return c; };
  for (let i = at; i < good.length; i += 37) bad.push(change(good, i)); for (let i = 1; i < 65; i += 9) bad.push(change(good, i)); for (let i = 65; i < at; i += 5) bad.push(change(good, i));
  const m = good.subarray(65, at); bad.push(Buffer.concat([good.subarray(0, at), q.seal(m, Buffer.alloc(0))]), Buffer.concat([good.subarray(0, at), q.seal(m, fresh.key)]), Buffer.concat([good.subarray(0, at), fresh.seal(m, q.key)]), Buffer.concat([good.subarray(0, at), randomBytes(SEAL)]), Buffer.concat([good.subarray(0, at), Buffer.alloc(SEAL)]), good.subarray(0, at), good.subarray(0, good.length - 1), Buffer.concat([good, Buffer.from([0])]));
  // the old signature in front of the new one, the public key once more, an action of keys with an app's data
  bad.push(Buffer.concat([Buffer.from([1]), ann.sign(m), m, q.seal(m)]), Buffer.concat([Buffer.from([1]), NONE, m, q.pub, q.seal(m)]), Buffer.concat([Buffer.from([1]), ann.sign(m), m]));
  const c = e.copy(a), r = e.make(c, clock + 3, bad); assert.equal(r.why.filter(Boolean).length, bad.length); assert.equal(txsOf(r.block).length, 0); e.drop(c); assert.equal(both([good]).why[0], '');
  console.log(`    ${bad.length} fakes`);
});
test('fake new keys: nobody can give somebody else a key', () => {
  const victim = person(), thief = quantum(), v = quantum(victim), bad = [];
  const forge = (key, cert, by) => { const t = link({ ...by, key, cert }, id); return t; };
  bad.push(forge(victim.key, NONE, thief), forge(victim.key, v.cert, thief), forge(victim.key, quantum(person()).cert, thief), forge(fresh.key, NONE, thief), forge(quantum().key, NONE, thief), forge(thief.key, thief.old ? NONE : randomBytes(64), thief));
  // the certificate of the victim, seen on another chain, with the key of the victim but signed by the thief
  bad.push(link({ ...v, seal: (m) => thief.seal(m, v.key) }, id));
  // an address with the new ending never takes an old signature, also when that signature is right
  let odd; for (let i = 0; i < 400 && !odd; i++) { const p = person(); if (p.key[31] === 0x71) odd = p; } if (odd) { const o = quantum(odd); bad.push(link({ ...o, key: Buffer.concat([odd.key.subarray(0, 29), Buffer.from('-pq')]) }, id)); }
  const r = both(bad); assert.equal(r.why.filter(Boolean).length, bad.length); assert.equal(both([link(v, id)]).why[0], '');
});
test('an action is good once, and on one chain', () => {
  const t = qtx(q, id, 1, paint(3, 3, 3)); assert.equal(both([t]).why[0], ''); assert(both([t]).why[0]);
  const s2 = settings({ slug: 'other' }), c = e.open(s2), cid = e.id(c); e.make(c, next(), [link(fork, cid, true), link(q, cid)]); assert(e.make(c, next(), [qtx(q, id, 1, spot())]).why[0]); assert.equal(e.make(c, next(), [qtx(q, cid, 1, spot())]).why[0], '');
});
test('blocks: the signature has to be there, and has to be right', () => {
  const m = e.make(e.copy(a), clock + 1000, [qtx(q, id, 1, spot())]).block; clock += 1000; const good = sealBlock(m, id, fork);
  refuse(b, m, WRONG.maker, 'empty place'); refuse(b, bare(m), WRONG.maker, 'an action in a block without a signature'); refuse(b, sealBlock(m, id, q), WRONG.maker, 'signed by a person'); refuse(b, sealBlock(m, sha('x'), fork), WRONG.maker, 'signed for another chain');
  for (let i = good.length - SEAL; i < good.length; i += 97) { const c = Buffer.from(good); c[i] ^= 4; refuse(b, c, WRONG.maker, 'one bit is different'); }
  refuse(b, Buffer.concat([bare(m), q.key, Buffer.alloc(64)]), 4, 'an old tail'); assert.equal(z.check(z.copy(b), good), 0, z.err());
});
test('blocks of browsers: only somebody with a new key', () => {
  const stranger = quantum(); let c = e.copy(a), m = e.makeBy(c, clock + 1000, [], stranger.key).block; refuse(b, sealBlock(m, id, stranger), WRONG.maker, 'no key on this chain');
  c = e.copy(a); m = e.makeBy(c, clock + 1000, [], ann.key).block; refuse(b, sealBlock(m, id, fork), WRONG.maker, 'Fork signs for ann'); refuse(b, signBlock(Buffer.concat([m.subarray(0, endOf(m)), ann.key, Buffer.alloc(64)]), id, ann), WRONG.maker, 'the old signature of ann'); refuse(b, m.subarray(0, m.length - 1), WRONG.shape, 'cut off');
  both([qtx(fresh, id, 1, spot())], q, q);
});
test('one signature covers a run of empty blocks of the same maker, up to 63', () => {
  const ea = e.copy(a), zb = z.copy(b), mk = (maker) => (maker ? e.makeBy(ea, next(), [], maker.key) : e.make(ea, next())).block;
  for (let i = 1; i <= 63; i++) { assert.equal(z.check(zb, bare(mk())), 0, z.err()); assert.equal(z.quantum(zb).open, i); }
  const m = mk(); refuse(zb, bare(m), WRONG.maker, 'the 64th without a signature'); assert.equal(z.check(zb, sealBlock(m, id, fork)), 0, z.err()); assert.equal(z.quantum(zb).open, 0);
  // open blocks of Fork: somebody else cannot go on
  const f = z.copy(zb), g = e.copy(ea); assert.equal(z.check(zb, bare(mk())), 0); const n = sealBlock(mk(q), id, q); refuse(zb, n, WRONG.maker, 'another maker after an open block');
  // a changed open block is found out by the next one: its hash is not the parent
  const one = bare(e.make(g, next()).block), two = sealBlock(e.make(g, next()).block, id, fork), lie = seal(one, id); lie.writeBigInt64LE(BigInt(clock - 1), 8); const lied = Buffer.from(seal(lie, id)); if (!lied.equals(one) && z.check(f, lied) === 0) assert.notEqual(z.check(f, two), 0);
});
test('the signature of the newest block may come after the block', () => {
  const ea = e.copy(a), zb = z.copy(b), m = [e.make(ea, next()).block, e.make(ea, next()).block].map((x) => sealBlock(x, id, fork)); m.forEach((x) => assert.equal(z.check(zb, bare(x)), 0)); assert.equal(z.quantum(zb).open, 2);
  const s = m[1].subarray(-SEAL), bad = Buffer.from(s); bad[99] ^= 1; for (const w of [bad, m[0].subarray(-SEAL), s.subarray(1), Buffer.alloc(0)]) assert.equal(z.finish(zb, w), 1); assert.equal(z.quantum(zb).open, 2); assert.equal(z.finish(zb, s), 0); assert.equal(z.quantum(zb).open, 0); assert.equal(z.finish(zb, bad), 0);
  assert.equal(z.check(zb, sealBlock(e.makeBy(ea, next(), [], q.key).block, id, q)), 0, z.err());
});
test('a new chain has it from its first block, and names the key of the server', () => {
  const s = settings({ slug: 'fresh', quantum: sha(fork.pub).toString('hex') }), [c, d] = pair(s), cid = e.id(c); assert.deepEqual([z.quantum(d).since, z.quantum(d).keys], [0, 0]);
  const spare = e.copy(c), other = quantum(person()); assert(e.make(spare, clock, [link(other, cid, true)]).why[0]); const no = e.make(e.copy(c), next(), [link(other, cid)]).block; refuse(d, sealBlock(no, cid, other), WRONG.maker, 'another key than the settings name'); refuse(d, sealBlock(e.make(e.copy(c), next()).block, cid, fork), WRONG.maker, 'the first block without the key');
  const m = e.make(c, next(), [link(fork, cid), link(q, cid), qtx(q, cid, 1, spot())]); assert.deepEqual(m.why, ['', '', '']); assert.equal(z.check(d, sealBlock(m.block, cid, fork)), 0, z.err()); assert(z.quantum(d).guard.equals(fork.key)); assert.equal(z.quantum(d).since, 0);
  for (const bad of ['', 'x', 'AB'.repeat(32), 'ab'.repeat(31), 5]) assert.equal(e.call('open', JSON.stringify(settings({ quantum: bad }))), 0);
});
test('a fork takes the keys along', () => {
  const n = Number(e.make(e.copy(a), clock + 1).block.readBigUInt64LE(0)) - 1, hash = e.make(e.copy(a), clock + 1).block.subarray(16, 48).toString('hex'), s = settings({ slug: 'kid', parent: { slug: 'test', block: n, hash }, quantum: sha(fork.pub).toString('hex') });
  const c = e.fork(a, s), d = z.fork(b, s), cid = e.id(c); assert.equal(z.quantum(d).since, z.quantum(b).since); const m = e.make(c, next(), [qtx(q, cid, 1, paint(9, 9, 1))]); assert.equal(m.why[0], ''); assert.equal(z.check(d, sealBlock(m.block, cid, fork)), 0, z.err());
  assert.equal(e.call('fork', JSON.stringify({ ...s, quantum: 'ab'.repeat(32) }), a), 0);
});
test('a chain with votes: only the one who opened them can switch it over', () => {
  const [c, d] = pair(settings({ slug: 'votes' })), cid = e.id(c), admin = person(), f = quantum(admin), thief = quantum(person()), end = Math.floor(clock / 1000) + 9000; const o = e.make(c, next(), [tx(admin, cid, 3, open(end, 2, 'A?|x|y'))]); assert.equal(o.why[0], ''); assert.equal(z.check(d, o.block), 0);
  assert(e.make(c, clock, [link(thief, cid, true)]).why[0].includes('Only Fork')); z.drop(d); assert.equal(e.make(c, next(), [link(f, cid, true)]).why[0], ''); assert.equal(e.make(c, next(), [link(q, cid), qtx(q, cid, 3, vote(1, tagOf(1)))]).why.join(''), '');
});
test('too much for one block goes into the next one', () => {
  const many = Array.from({ length: 70 }, () => quantum()), r = both(many.map((p) => link(p, id))); const full = r.why.filter((w) => w.includes('full')).length; assert(full > 0 && full < 20, String(full)); assert(r.block.length < 256 * 1024); console.log(`    ${70 - full} new keys fit, ${r.block.length} bytes`);
});
test('random noise in the tail never makes the engine fall over', () => {
  const good = [link(quantum(), id), qtx(q, id, 1, spot())]; for (let i = 0; i < 400; i++) { const t = Buffer.from(good[i % 2]); for (let k = 0; k <= i % 5; k++) t[Math.floor(Math.random() * t.length)] = Math.random() * 256; const c = e.copy(a); e.make(c, clock + 1, [i % 3 ? t : t.subarray(0, Math.floor(Math.random() * t.length))]); e.drop(c); }
});
console.log('all right');
