// Fuel: a burned coin pays for actions after the free ones, and every burn counts once.   node chain/engine/tests/fuel.mjs
import { randomBytes } from 'node:crypto';
import { Engine, TAKE, assert, fuel, gas, open, paint, person, seal, settings, sha, test, tx, vote, tagOf, txsOf, u32, u64 } from './kit.mjs';
const DAY = 86400000, T = 20000 * DAY + 5000, PRICE = 100_000_000n, MINT = sha('a test coin'), burn = (n) => Buffer.concat([sha('burn a ' + n), sha('burn b ' + n)]), why = (r) => r.why.map((w) => w.error ?? 'ok');
const start = (o = {}) => { const e = new Engine(), s = settings({ free: 3, ...o }), id = e.open(s), fork = person(); return { e, s, id, chain: e.id(id), fork }; };
let y = 0; const spot = () => { y++; return paint(y % 64, (y >> 6) % 64, 1 + (y % 7)); };

test('gas is said once, and only Fork can do it', () => {
  const { e, id, chain, fork } = start(), other = person(); assert.equal(e.fuel(id, other.key), null);
  assert.deepEqual(why(e.make(id, T, [tx(fork, chain, 4, fuel(other.key, PRICE, burn(1)))])), ['This chain has no gas yet.']);
  assert.deepEqual(why(e.make(id, T, [tx(fork, chain, 4, gas(MINT, 0))])), ['The price of an action is missing.']);
  assert.deepEqual(why(e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE)), tx(fork, chain, 4, gas(sha('another coin'), 1)), tx(other, chain, 4, gas(MINT, 1)), tx(other, chain, 4, fuel(other.key, PRICE, burn(2)))])), ['ok', 'This chain already has its gas.', 'Only Fork can add fuel.', 'Only Fork can add fuel.']);
  const f = e.fuel(id, other.key); assert.ok(f.mint.equals(MINT)); assert.deepEqual([f.price, f.total, f.burns, f.left], [PRICE, 0n, 0, 0n]);
});
test('with votes, only the key that opened them is Fork', () => {
  const { e, id, chain, fork } = start(), thief = person(); assert.deepEqual(why(e.make(id, T, [tx(fork, chain, 3, open(T / 1000 + 999, 2, 'q|a|b'))])), ['ok']);
  assert.deepEqual(why(e.make(id, T + 1, [tx(thief, chain, 4, gas(MINT, 1)), tx(fork, chain, 4, gas(MINT, PRICE))])), ['Only Fork can add fuel.', 'ok']);
});
test('first the free ones, then fuel, then nothing. The free ones come back', () => {
  const { e, id, chain, fork } = start(), a = person(), b = person(); e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE)), tx(fork, chain, 4, fuel(a.key, 2n * PRICE + 5n, burn(1)))]);
  const five = () => Array.from({ length: 6 }, () => tx(a, chain, 1, spot())), gone = 'Your free actions for today are used up, and there is no fuel left.';
  assert.deepEqual(why(e.make(id, T + 1, five())), ['ok', 'ok', 'ok', 'ok', 'ok', gone]); assert.deepEqual([e.fuel(id, a.key).left, e.fuel(id, a.key).total, e.fuel(id, b.key).left], [5n, 2n * PRICE + 5n, 0n]);
  assert.deepEqual(why(e.make(id, T + DAY, five())), ['ok', 'ok', 'ok', gone, gone, gone]); assert.equal(e.fuel(id, a.key).left, 5n);
  // what is left over counts with the next burn
  e.make(id, T + DAY + 1, [tx(fork, chain, 4, fuel(a.key, PRICE - 5n, burn(2)))]); assert.deepEqual(why(e.make(id, T + DAY + 2, five().slice(0, 2))), ['ok', gone]); assert.equal(e.fuel(id, a.key).left, 0n);
  // somebody else does not use it, and Fork's own work is not counted as an action
  assert.deepEqual(why(e.make(id, T + DAY + 3, Array.from({ length: 8 }, (_, i) => tx(fork, chain, 4, fuel(b.key, 1, burn(10 + i)))))), Array(8).fill('ok'));
});
test('an action that is refused costs no fuel', () => {
  const { e, id, chain, fork } = start({ free: 1 }), a = person(); e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE)), tx(fork, chain, 4, fuel(a.key, PRICE, burn(1))), tx(a, chain, 0, TAKE)]);
  assert.deepEqual(why(e.make(id, T + 1, [tx(a, chain, 0, TAKE)])), ['You already hold the crown.']); assert.equal(e.fuel(id, a.key).left, PRICE);
});
test('a burn never counts twice: same block, later block, other key, other amount, another maker', () => {
  const { e, id, chain, fork } = start(), a = person(), b = person(), no = 'This burn was already counted.'; e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE))]);
  assert.deepEqual(why(e.make(id, T + 1, [tx(fork, chain, 4, fuel(a.key, PRICE, burn(1))), tx(fork, chain, 4, fuel(a.key, PRICE, burn(1)))])), ['ok', no]);
  assert.deepEqual(why(e.make(id, T + 2, [tx(fork, chain, 4, fuel(b.key, PRICE, burn(1))), tx(fork, chain, 4, fuel(a.key, 1, burn(1)))])), [no, no]); assert.equal(e.fuel(id, a.key).total, PRICE);
  // a block that holds it anyway, with a right hash and a real signature
  const c = e.copy(id), maker = person(), good = e.makeBy(c, T + 3, [tx(fork, chain, 4, fuel(a.key, PRICE, burn(2)))], maker.key).block, t = txsOf(good)[0]; e.drop(c);
  const twice = seal(Buffer.concat([good.subarray(0, 144), u32(2), u32(t.length), t, u32(t.length), t, maker.key, Buffer.alloc(64)]), chain, maker); assert.equal(e.check(id, twice), 7);
  const t1 = tx(fork, chain, 4, fuel(a.key, PRICE, burn(1))), old = seal(Buffer.concat([good.subarray(0, 144), u32(1), u32(t1.length), t1, maker.key, Buffer.alloc(64)]), chain, maker); assert.equal(e.check(id, old), 7); assert.match(e.err(), /already counted/);
  assert.equal(e.check(id, seal(good, chain, maker)), 0); assert.equal(e.fuel(id, a.key).left, 2n * PRICE);
});
test('a wrong block with fuel in it leaves no trace', () => {
  const { e, s, id, chain, fork } = start(), f = new Engine(), clean = f.open(s), a = person(), b = person(), both = (bl) => { assert.equal(e.check(id, bl), 0, e.err()); assert.equal(f.check(clean, bl), 0, f.err()); };
  const src = new Engine(), m = src.open(s), step = (time, txs) => src.make(m, time, txs).block;
  // without gas, with gas, with fuel, when fuel is used, when the last fuel is used
  const rounds = [[tx(fork, chain, 4, gas(MINT, PRICE)), tx(fork, chain, 4, fuel(a.key, PRICE, burn(1)))], [tx(fork, chain, 4, fuel(b.key, 3n * PRICE, burn(2))), tx(a, chain, 0, TAKE)], Array.from({ length: 5 }, () => tx(b, chain, 1, spot())), Array.from({ length: 3 }, () => tx(a, chain, 1, spot()))];
  rounds.forEach((txs, i) => { const good = step(T + i, txs); for (const at of [80, 50]) { const bad = Buffer.from(good); bad[at] ^= 1; const w = e.check(id, seal(bad, chain)); assert.ok(w === 5 || w === 6, String(w)); } both(good); assert.deepEqual(e.fuel(id, a.key), f.fuel(clean, a.key)); });
  both(step(T + 9, [])); assert.equal(e.fuel(id, a.key).left, 0n); assert.equal(e.fuel(id, b.key).left, PRICE);
});
test('a copy and a fork have their own fuel', () => {
  const { e, s, id, chain, fork } = start({ free: 0 }), a = person(); const last = e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE)), tx(fork, chain, 4, fuel(a.key, PRICE, burn(1)))]).block; const c = e.copy(id); assert.deepEqual(why(e.make(c, T + 1, [tx(a, chain, 0, TAKE)])), ['ok']); assert.equal(e.fuel(c, a.key).left, 0n); assert.equal(e.fuel(id, a.key).left, PRICE);
  const k = e.fork(id, { ...s, slug: 'kid', parent: { slug: 'test', block: 1, hash: last.toString('hex', 112, 144) } }), kid = e.id(k); assert.equal(e.fuel(k, a.key).left, PRICE); assert.deepEqual(why(e.make(k, T + 1, [tx(fork, kid, 4, fuel(a.key, PRICE, burn(1))), tx(a, kid, 0, TAKE)])), ['This burn was already counted.', 'ok']); assert.equal(e.fuel(id, a.key).left, PRICE);
});
test('the biggest numbers', () => {
  const { e, id, chain, fork } = start(), a = person(); assert.deepEqual(why(e.make(id, T, [tx(fork, chain, 4, gas(MINT, 1)), tx(fork, chain, 4, fuel(a.key, -1, burn(1))), tx(fork, chain, 4, fuel(a.key, 1, burn(2))), tx(fork, chain, 4, fuel(a.key, 0, burn(3)))])), ['ok', 'ok', 'That is too much fuel.', 'Nothing was burned.']); assert.equal(e.fuel(id, a.key).left, 2n ** 64n - 1n);
});
test('nonsense never stops the engine', () => {
  const { e, id, chain, fork } = start(), a = person(); e.make(id, T, [tx(fork, chain, 4, gas(MINT, PRICE))]); let t = T; const before = e.fuel(id, a.key).total;
  for (let r = 0; r < 60; r++) { const l = Array.from({ length: 100 }, () => { const n = [1, 40, 41, 42, 104, 105, 106, 127][Math.random() * 8 | 0], d = randomBytes(n); d[0] = [6, 7, 7, 0, 255][Math.random() * 5 | 0]; if (d[0] === 7 && n === 105) d[0] = 8; return tx(Math.random() < 0.5 ? fork : a, chain, 4, d); }); assert.ok(e.make(id, ++t, l).why.every((w) => !w.ok)); }
  assert.equal(e.fuel(id, a.key).total, before); assert.deepEqual(why(e.make(id, ++t, [tx(a, chain, 0, TAKE)])), ['ok']); assert.equal(e.call('fuel', Buffer.alloc(31), id), 1);
});
