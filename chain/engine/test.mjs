// Tests chain/engine.wasm the way a server and a browser use it. Plain node, no packages: node chain/engine/test.mjs
// All keys are made here and thrown away.
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';

const wasm = new WebAssembly.Module(readFileSync(process.env.ENGINE ?? new URL('../engine.wasm', import.meta.url)));
assert.deepEqual(WebAssembly.Module.imports(wasm), [], 'the file needs nothing from outside');
const sha = (...p) => { const h = createHash('sha256'); for (const x of p) h.update(x); return h.digest(); };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

class Engine {
  x = new WebAssembly.Instance(wasm, {}).exports;
  call(f, bytes, ...before) {
    const b = Buffer.from(bytes), p = this.x.take(b.length);
    new Uint8Array(this.x.memory.buffer).set(b, p);
    const r = this.x[f](...before, p, b.length);
    this.x.give(p, b.length);
    return r;
  }
  out() { return Buffer.from(new Uint8Array(this.x.memory.buffer, this.x.out_ptr(), this.x.out_len())); }
  err() { return Buffer.from(new Uint8Array(this.x.memory.buffer, this.x.err_ptr(), this.x.err_len())).toString(); }
  open(s) { const id = this.call('open', JSON.stringify(s)); assert(id, this.err()); return id; }
  fork(id, s) { const n = this.call('fork', JSON.stringify(s), id); assert(n, this.err()); return n; }
  id(id) { this.x.chain_id(id); return this.out(); }
  make(id, time, txs) {
    assert.equal(this.call('make', Buffer.concat(txs.flatMap((t) => [u32(t.length), t])), id, BigInt(time)), 0, this.err());
    const block = this.out();
    this.x.why();
    return { block, why: JSON.parse(this.out()) };
  }
  check(id, block) { return this.call('check', block, id); }
  read(id, app) { assert.equal(this.x.read(id, app), 0); return this.out(); }
}

const APPS = ['crown', 'wall', 'names'];
const person = async () => {
  const k = await webcrypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']);
  return { ...k, address: Buffer.from(await webcrypto.subtle.exportKey('raw', k.publicKey)) };
};
let counter = 1000;
const tx = async (who, chain, app, data, number = ++counter, signer = who) => {
  const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), who.address, sha('fork state ' + APPS[app]), sha('fork app ' + APPS[app]), chain.subarray(0, 24), u64(number), Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]);
  return Buffer.concat([Buffer.from([1]), Buffer.from(await webcrypto.subtle.sign('Ed25519', signer.privateKey, m)), m]);
};
const TAKE = [1], paint = (x, y, c) => [2, x, y, c], claim = (t) => [3, ...Buffer.from(t)];
const settings = (o = {}) => ({ v: 1, slug: 'test', name: 'Test', ticker: 'TEST', message: 'hello', by: 'nobody', born: 1, blockTime: 1, free: 20, apps: APPS, colors: 8, parent: null, ...o });
const headOf = (b) => ({ n: Number(b.readBigUInt64LE(0)), parent: b.subarray(16, 48), receipts: b.subarray(48, 80), state: b.subarray(80, 112), hash: b.subarray(112, 144), count: b.readUInt32LE(144) });
/** gives a changed block a right hash again, like a server that lies would */
const seal = (b) => { b = Buffer.from(b); sha(b.subarray(0, 48), sha(b.subarray(148)), b.subarray(48, 112)).copy(b, 112); return b; };

const DAY = 86400000, T = 20000 * DAY;
let tests = 0;
const test = async (name, f) => { const t = performance.now(); await f(); tests++; console.log(`ok  ${name}  (${Math.round(performance.now() - t)} ms)`); };
const server = new Engine(), browser = new Engine();
const [ann, bob, cat] = [await person(), await person(), await person()];
const S = settings(), a = server.open(S), b = browser.open(S), ID = server.id(a);
let time = T;
/** makes a block on the server, has the browser check it, returns what happened to each action */
const both = (txs, at = (time += 1000)) => { const { block, why } = server.make(a, at, txs); assert.equal(browser.check(b, block), 0, browser.err()); return { block, why, h: headOf(block) }; };
const refused = (w, text) => { assert.equal(w.ok, false); assert.match(w.error, text); };

await test('chain id, first block and block hash are what the contract says', async () => {
  assert.deepEqual(ID, sha('fork chain v1', JSON.stringify(S)));
  const { h, block } = both([]);
  assert.equal(h.n, 1); assert.deepEqual(h.parent, ID); assert.deepEqual(seal(block), block);
});
await test('crown: take it, take it again (refused), somebody else takes it', async () => {
  let r = both([await tx(ann, ID, 0, TAKE)]);
  assert(r.why[0].ok, r.why[0].error);
  let s = server.read(a, 0);
  assert.deepEqual(s.subarray(0, 32), ann.address); assert.equal(Number(s.readBigUInt64LE(32)), r.h.n); assert.equal(s.readBigUInt64LE(40), 1n);
  r = both([await tx(ann, ID, 0, TAKE)]);
  refused(r.why[0], /already hold/); assert.equal(r.h.count, 0);
  r = both([await tx(bob, ID, 0, TAKE)]);
  s = browser.read(b, 0);
  assert.deepEqual(s.subarray(0, 32), bob.address); assert.equal(s.readBigUInt64LE(40), 2n);
});
await test('wall: paint, same color (refused), outside and unknown color (refused)', async () => {
  const w = both([await tx(ann, ID, 1, paint(63, 5, 3)), await tx(bob, ID, 1, paint(63, 5, 3)), await tx(bob, ID, 1, paint(64, 0, 1)), await tx(bob, ID, 1, paint(0, 0, 8)), await tx(bob, ID, 1, paint(0, 0, 7))]).why;
  assert(w[0].ok, w[0].error); refused(w[1], /already has that color/); refused(w[2], /no such tile/); refused(w[3], /no such color/); assert(w[4].ok);
  const s = browser.read(b, 1);
  assert.equal(s.length, 16 + 4096); assert.equal(s[0], 8); assert.equal(s.readBigUInt64LE(8), 2n); assert.equal(s[16 + 5 * 64 + 63], 3); assert.equal(s[16], 7); assert.equal(s[17], 255);
});
await test('names: claim, taken (refused), second name (refused), bad names (refused)', async () => {
  const w = both([await tx(ann, ID, 2, claim('ann-1')), await tx(bob, ID, 2, claim('ann-1')), await tx(ann, ID, 2, claim('other')), await tx(bob, ID, 2, claim('Bob')), await tx(bob, ID, 2, claim('b')), await tx(bob, ID, 2, claim('b'.repeat(17))), await tx(bob, ID, 2, claim('b'.repeat(16)))]).why;
  assert(w[0].ok, w[0].error); refused(w[1], /Somebody already has/); refused(w[2], /already have a name/); for (const i of [3, 4, 5]) refused(w[i], /2 to 16/); assert(w[6].ok);
  const s = browser.read(b, 2);
  assert.equal(s.length, 8 + 1024 * 49); assert.equal(s.readBigUInt64LE(0), 2n); assert.deepEqual(s.subarray(8, 40), ann.address); assert.equal(s[40], 5); assert.equal(s.subarray(41, 57).toString(), 'ann-1' + '\0'.repeat(11));
});
await test('wrong signature, another chain, replay, an app called in a wrong way', async () => {
  const good = await tx(cat, ID, 0, TAKE), other = sha('another chain');
  const w = both([await tx(ann, ID, 0, TAKE, undefined, bob), await tx(ann, other, 0, TAKE), good, good, await tx(cat, ID, 1, paint(1, 1, 1), 5), await tx(ann, ID, 0, []), await tx(ann, ID, 0, [9]), await tx(ann, ID, 1, [2, 1, 1])]).why;
  refused(w[0], /signature/); refused(w[1], /another chain/); assert(w[2].ok); refused(w[3], /already used/); refused(w[4], /newer one/); for (const i of [5, 6, 7]) refused(w[i], /refused/);
  refused(both([good]).why[0], /already used/);
});
await test('an owner of a key cannot use a special address as signer', async () => {
  const s = both([]).h.state;
  for (const key of [Buffer.alloc(32), sha('fork app crown'), sha('fork state crown'), Buffer.concat([Buffer.from([1]), Buffer.alloc(31)])]) refused(both([await tx({ address: key }, ID, 0, TAKE, undefined, ann)]).why[0], /signature/);
  assert.deepEqual(both([]).h.state, s);
});
await test('free actions run out and come back the next day', async () => {
  const c = settings({ free: 3, slug: 'few' }), i = server.open(c), j = browser.open(c), id = server.id(i), list = [];
  for (let k = 0; k < 5; k++) list.push(await tx(ann, id, 1, paint(k, 0, 1)));
  let r = server.make(i, T, list);
  assert.deepEqual(r.why.map((w) => w.ok), [true, true, true, false, false]); refused(r.why[3], /used up/);
  assert.equal(browser.check(j, r.block), 0);
  r = server.make(i, T + DAY - 1, [list[3]]); refused(r.why[0], /used up/); assert.equal(browser.check(j, r.block), 0);
  r = server.make(i, T + DAY, [list[3]]); assert(r.why[0].ok); assert.equal(browser.check(j, r.block), 0);
});
await test('garbage of many lengths never stops the engine', async () => {
  const good = await tx(cat, ID, 1, paint(9, 9, 1)), junk = [];
  for (let l = 0; l < 1400; l += 7) junk.push(webcrypto.getRandomValues(Buffer.alloc(l)));
  for (let l = 0; l < good.length; l++) junk.push(good.subarray(0, l));
  junk.push(Buffer.concat([good, Buffer.from([0])]), Buffer.alloc(70000, 255));
  for (let k = 0; k < good.length; k++) { const g = Buffer.from(good); g[k] ^= 1 << (k % 8); junk.push(g); }
  for (let at = 0; at < junk.length; at += 200) for (const w of both(junk.slice(at, at + 200)).why) assert.equal(w.ok, false);
  for (const j of junk) { assert.equal(browser.check(b, j), 1); assert.equal(browser.call('open', j), 0); assert.equal(browser.call('fork', j, b), 0); server.call('make', j, a, 0n); if (server.out().length) assert.equal(browser.check(b, server.out()), 0); }
  for (const s of [{ v: 2 }, { free: -1 }, { colors: 255 }, { apps: ['x'] }, { apps: 'crown' }, { parent: 3 }]) assert.equal(server.call('open', JSON.stringify(settings(s))), 0);
  assert.equal(server.call('open', '['.repeat(9000)), 0);
  assert.equal(server.call('make', Buffer.alloc(0), 999, 0n), 1); assert.equal(server.check(999, Buffer.alloc(148)), 1); assert.equal(server.x.read(a, 7), 1); assert.equal(server.x.chain_id(999), 1);
  assert(both([good]).why[0].ok);
});
await test('one flipped byte anywhere in a block is caught, and lies with a right hash too', async () => {
  time += 1000;
  const { block } = server.make(a, time, [await tx(ann, ID, 0, TAKE), await tx(bob, ID, 1, paint(20, 20, 2))]);
  for (let k = 0; k < block.length; k++) for (const bit of [1, 128]) { const x = Buffer.from(block); x[k] ^= bit; assert.notEqual(browser.check(b, x), 0, `byte ${k}`); }
  const flip = (k) => { const x = Buffer.from(block); x[k] ^= 1; return browser.check(b, seal(x)); };
  assert.equal(flip(0), 2); assert.equal(flip(16), 3); assert.equal(flip(48), 5); assert.equal(flip(80), 6); assert.equal(flip(160), 7);
  const twice = Buffer.concat([block.subarray(0, 144), u32(3), block.subarray(148), block.subarray(148, 152 + block.readUInt32LE(148))]);
  assert.equal(browser.check(b, seal(twice)), 7);
  assert.equal(browser.check(b, block), 0, 'after all the lies the right block still fits');
});
await test('a fork keeps the state, gets its own id, and the old chain goes on unchanged', async () => {
  const { h } = both([]), F = settings({ slug: 'child', parent: { slug: 'test', block: h.n, hash: h.hash.toString('hex') } });
  assert.equal(server.call('fork', JSON.stringify({ ...F, parent: { ...F.parent, block: h.n - 1 } }), a), 0);
  assert.equal(server.call('open', JSON.stringify(F)), 0);
  const f = server.fork(a, F), g = browser.fork(b, F), fid = server.id(f);
  assert.deepEqual(fid, sha('fork from', h.hash, JSON.stringify(F)));
  for (const app of [0, 1, 2]) assert.deepEqual(server.read(f, app), server.read(a, app));
  const old = server.read(a, 1), r = server.make(f, time + 1, [await tx(ann, fid, 1, paint(30, 30, 4)), await tx(ann, ID, 1, paint(31, 30, 4))]);
  assert(r.why[0].ok, r.why[0].error); refused(r.why[1], /another chain/);
  assert.equal(headOf(r.block).n, h.n + 1); assert.deepEqual(headOf(r.block).parent, fid);
  assert.equal(browser.check(g, r.block), 0); assert.equal(browser.check(b, r.block), 3);
  assert.deepEqual(server.read(a, 1), old); assert.equal(server.read(f, 1)[16 + 30 * 64 + 30], 4);
  server.x.drop_chain(f); assert.equal(server.x.read(f, 0), 1);
  assert(both([await tx(bob, ID, 1, paint(40, 40, 1))]).why[0].ok);
});
await test('the name book holds 1024 names and then says it is full', async () => {
  const c = settings({ slug: 'book' }), i = server.open(c), j = browser.open(c), id = server.id(i);
  for (let k = 0; k < 1025; k += 205) {
    const r = server.make(i, T, await Promise.all(Array.from({ length: 205 }, async (_, q) => tx(await person(), id, 2, claim('n' + (k + q))))));
    r.why.forEach((w, q) => (k + q < 1024 ? assert(w.ok, `${k + q} ${w.error}`) : refused(w, /are taken/)));
    assert.equal(browser.check(j, r.block), 0);
  }
});
await test('1,000 blocks made by one, checked by the other', async () => {
  const c = settings({ slug: 'long', free: 5000 }), i = server.open(c), j = browser.open(c), id = server.id(i), who = [ann, bob, cat], blocks = [];
  const lists = await Promise.all(Array.from({ length: 1000 }, async (_, k) => [await tx(who[k % 3], id, 0, TAKE, k * 2 + 1), await tx(who[k % 3], id, 1, paint(k % 64, (k >> 6) % 64, k % 8), k * 2 + 2)]));
  let t = performance.now();
  for (const [k, l] of lists.entries()) { const r = server.make(i, T + k * 1000, l); assert(r.why.every((w) => w.ok), JSON.stringify(r.why)); blocks.push(r.block); }
  const made = performance.now() - t; t = performance.now();
  for (const x of blocks) assert.equal(browser.check(j, x), 0, browser.err());
  console.log(`    with 2 actions each: make ${(made / 1000).toFixed(2)} ms, check ${((performance.now() - t) / 1000).toFixed(2)} ms per block`);
  const empty = server.open(settings({ slug: 'empty' })); t = performance.now();
  for (let k = 0; k < 1000; k++) server.make(empty, T + k, []);
  console.log(`    empty: ${((performance.now() - t) / 1000).toFixed(3)} ms per block`);
});
const m0 = server.x.memory.buffer.byteLength, t0 = performance.now();
for (let k = 0; k < 50; k++) server.open(settings({ slug: 'm' + k }));
console.log(`50 more chains: ${((performance.now() - t0) / 50).toFixed(2)} ms and ${((server.x.memory.buffer.byteLength - m0) / 50 / 1024).toFixed(0)} KB each`);
console.log(`${tests} tests passed. engine.wasm: ${(readFileSync(process.env.ENGINE ?? new URL('../engine.wasm', import.meta.url)).length / 1048576).toFixed(2)} MB`);
