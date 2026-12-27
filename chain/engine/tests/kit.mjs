// Shared by the tests in this folder. Plain node, no packages. All keys are made here and thrown away.
import { readFileSync } from 'node:fs';
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import assert from 'node:assert/strict';
export const FILE = process.env.ENGINE ?? new URL('../../engine.wasm', import.meta.url);
export const load = (file = FILE) => new WebAssembly.Module(readFileSync(file));
export const sha = (...p) => { const h = createHash('sha256'); for (const x of p) h.update(x); return h.digest(); };
export const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
export const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };
export class Engine {
  constructor(module = load()) { this.x = new WebAssembly.Instance(module, {}).exports; }
  call(f, bytes, ...before) { const b = Buffer.from(bytes), p = this.x.take(b.length); new Uint8Array(this.x.memory.buffer).set(b, p); const r = this.x[f](...before, p, b.length); this.x.give(p, b.length); return r; }
  out() { return Buffer.from(new Uint8Array(this.x.memory.buffer, this.x.out_ptr(), this.x.out_len())); }
  err() { return Buffer.from(new Uint8Array(this.x.memory.buffer, this.x.err_ptr(), this.x.err_len())).toString(); }
  open(s) { const id = this.call('open', typeof s === 'string' ? s : JSON.stringify(s)); assert(id, this.err()); return id; }
  fork(id, s) { const n = this.call('fork', typeof s === 'string' ? s : JSON.stringify(s), id); assert(n, this.err()); return n; }
  copy(id) { const n = this.x.copy(id); assert(n, this.err()); return n; }
  drop(id) { this.x.drop_chain(id); }
  id(id) { this.x.chain_id(id); return this.out(); }
  #made(r) { assert.equal(r, 0, this.err()); const block = this.out(); this.x.why(); return { block, why: JSON.parse(this.out()) }; }
  make(id, time, txs = []) { return this.#made(this.call('make', list(txs), id, BigInt(time))); }
  makeBy(id, time, txs, key) { return this.#made(this.call('make_by', Buffer.concat([key, list(txs)]), id, BigInt(time))); }
  check(id, block) { return this.call('check', block, id); }
  /** the gas of a chain and the fuel of a key */
  fuel(id, key) { if (this.call('fuel', key, id)) return null; const b = this.out(); return { mint: b.subarray(0, 32), price: b.readBigUInt64LE(32), total: b.readBigUInt64LE(40), burns: Number(b.readBigUInt64LE(48)), left: b.readBigUInt64LE(56) }; }
  /** first block with new signatures, blocks that wait for one, keys, Fork's address. null: not switched */
  quantum(id) { if (this.x.quantum(id)) return null; const b = this.out(); return { since: Number(b.readBigUInt64LE(0)), open: b.readUInt32LE(8), keys: b.readUInt32LE(12), guard: b.subarray(16, 48) }; }
  finish(id, signature) { return this.call('finish', signature, id); }
  key(id, address) { return this.call('key', address, id) ? null : this.out(); }
  read(id, app) { return this.x.read(id, app) ? null : this.out(); }
}
export const list = (txs) => Buffer.concat(txs.flatMap((t) => [u32(t.length), t]));
export const person = () => { const k = generateKeyPairSync('ed25519'); return { key: k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12), sign: (m) => sign(null, m, k.privateKey) }; };
export const APPS = ['crown', 'wall', 'names', 'vote', 'fuel'];
const ADDRESS = [...APPS, 'apps', 'keys'].map((a) => Buffer.concat([sha('fork state ' + a), sha('fork app ' + a)]));
let counter = 1000;
export const tx = (who, chain, app, data, number = ++counter) => { const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), who.key, ADDRESS[app], chain.subarray(0, 24), u64(number), Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]); return Buffer.concat([Buffer.from([1]), who.sign(m), m]); };
export const settings = (o = {}) => ({ v: 1, slug: 'test', name: 'Test', ticker: 'TEST', message: 'hello', by: 'nobody', born: 1, blockTime: 1, free: 100000, apps: APPS.slice(0, 3), colors: 8, parent: null, ...o });
// ---- the new signatures, made by Node's own OpenSSL: another program than the one that checks them. Needs Node 24
export const KEYS = 6, KEY = 1312, SEAL = 2420, NONE = Buffer.alloc(64);
/** old: a person from before, who keeps the address */
export const quantum = (old) => {
  const k = generateKeyPairSync('ml-dsa-44').privateKey, pub = Buffer.from(k.export({ format: 'jwk' }).pub, 'base64url'), fresh = sha('fork key', pub); fresh.write('-pq', 29);
  const key = old?.key ?? fresh, cert = old ? old.sign(Buffer.from(`fork: my new key is ${sha(pub).toString('hex')}`)) : NONE;
  return { key, pub, cert, old, seal: (m, context = key) => sign(null, m, { key: k, context }) };
};
const words = (who, chain, app, data, number) => Buffer.concat([Buffer.from([1, 0, 1, 3]), who.key, ADDRESS[app], chain.subarray(0, 24), u64(number), Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]);
/** an action with a new signature */
export const qtx = (who, chain, app, data, number = ++counter) => { const m = words(who, chain, app, data, number); return Buffer.concat([Buffer.from([1]), NONE, m, who.seal(m)]); };
/** a person brings the new key. switch_: Fork switches the chain over */
export const link = (who, chain, switch_ = false, number = ++counter) => { const m = words(who, chain, KEYS, [switch_ ? 11 : 10], number); return Buffer.concat([Buffer.from([1]), who.cert, m, who.pub, who.seal(m)]); };
/** signs a block that has the empty place at its end. maker: only when a browser made it */
export const sealBlock = (b, chain, who) => { b = Buffer.from(b); who.seal(Buffer.concat([Buffer.from('fork: I made this block '), chain, b.subarray(112, 144)])).copy(b, b.length - SEAL); return b; };
/** the same block without its signature */
export const bare = (b) => b.subarray(0, b.length - SEAL);
/** where the actions of a block end */
export const endOf = (b) => { let at = 148; for (let i = b.readUInt32LE(144); i; i--) at += 4 + b.readUInt32LE(at); return at; };
export const txsOf = (b) => { const v = []; let at = 148; for (let i = b.readUInt32LE(144); i; i--) { const l = b.readUInt32LE(at); v.push(b.subarray(at + 4, at + 4 + l)); at += 4 + l; } return v; };
/** a right hash for a changed block, and a signature when somebody signs it */
export const seal = (b, chain, maker) => { b = Buffer.from(b); const end = b.length === 148 && !b.readUInt32LE(144) ? 148 : endOf(b); const key = b.subarray(end, end + 32); sha(b.subarray(0, 48), sha(b.subarray(148, end)), b.subarray(48, 112), key).copy(b, 112); if (maker) signBlock(b, chain, maker); return b; };
export const signBlock = (b, chain, maker) => { maker.sign(Buffer.concat([Buffer.from('fork: I made this block '), chain, b.subarray(112, 144)])).copy(b, b.length - 64); return b; };
export const TAKE = [1], paint = (x, y, c) => [2, x, y, c], claim = (t) => [3, ...Buffer.from(t)];
export const open = (ends, choices, text) => Buffer.concat([Buffer.from([4, 0]), u64(ends), Buffer.from([choices]), Buffer.from(text)]);
export const vote = (choice, tag) => Buffer.concat([Buffer.from([5, choice]), tag]);
export const gas = (mint, price) => Buffer.concat([Buffer.from([6]), mint, u64(price)]);
export const fuel = (key, amount, burn) => Buffer.concat([Buffer.from([7]), key, u64(amount), burn]);
export const tagOf = (n) => sha('tag ' + n).subarray(0, 16);
/** what the vote app keeps, read the way the contract describes it */
export const votes = (s) => ({ count: Number(s.readBigUInt64LE(32)), polls: Array.from({ length: Number(s.readBigUInt64LE(32)) }, (_, i) => { const p = s.subarray(40 + i * 168); return { opened: Number(p.readBigUInt64LE(0)), ends: p.readBigInt64LE(8), counts: Array.from({ length: 8 }, (_, c) => p.readUInt32LE(16 + c * 4)), choices: p[48], text: p.subarray(50, 50 + p[49]).toString() }; }) });
let tests = 0;
export const test = (name, f) => { const t = performance.now(); f(); tests++; console.log(`ok  ${name}  (${Math.round(performance.now() - t)} ms)`); };
export { assert };
