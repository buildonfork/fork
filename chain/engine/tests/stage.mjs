// A place to try one app: a real chain in memory, Fork's test key, test people, and a clock you can move.
//   import { Stage } from './stage.mjs';
//   const s = new Stage('tug-of-war');            the app of chain/builds/out/<slug>, or { program: Buffer, size: 4096, name, by }
//   s.act(s.player(1), [1, 2])                    one action in the next block: '' or the reason
//   s.many([[s.player(1), [1]], [s.player(2), [1]]])   several in one block: a list of reasons
//   s.keeper([1])                                 the same as act, from Fork's key
//   s.state  s.block  s.time (ms)  s.wait(ms)  s.units (computing of the last action that worked)
// Every block is also checked by a second copy of the chain, so an app that acts differently there is caught at once.
import { readFileSync } from 'node:fs';
import { Engine, assert, load, person, settings, sha, u32 } from './kit.mjs';
const OUT = new URL('../../builds/out/', import.meta.url);
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
let module, counter = 0;
/** the program and state address of the built-in `apps` */
export const APPS_AT = Buffer.concat([sha('fork state apps'), sha('fork app apps')]);
export const idOf = (program, card) => sha(sha(program), sha(card));
/** state address, then program address of a new app */
export const at = (id) => Buffer.concat([sha('fork state ', id), sha('fork app ', id)]);
export const next = () => Date.now() * 1000 + ++counter;
export const action = (who, chain, address, data, number = next()) => { const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), who.key, address, chain.subarray(0, 24), u64(number), Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]); return Buffer.concat([Buffer.from([1]), who.sign(m), m]); };
export const addData = (o) => Buffer.concat([Buffer.from([8]), o.print ?? sha(o.program), sha(o.card), u32(o.size), u16(o.vote ?? 0), Buffer.from([Buffer.byteLength(o.name)]), Buffer.from(o.name), Buffer.from(o.by)]);
export const pauseData = (id, on) => Buffer.concat([Buffer.from([9]), id, Buffer.from([on ? 1 : 0])]);
/** what `apps(id)` gives back */
export const appsOf = (b) => { const v = []; for (let p = 0; p < b.length;) { const a = { id: b.subarray(p, p + 32), program: b.subarray(p + 32, p + 64), card: b.subarray(p + 64, p + 96), size: b.readUInt32LE(p + 96), vote: b.readUInt16LE(p + 100), paused: !!b[p + 102], block: Number(b.readBigUInt64LE(p + 103)) }; p += 111; a.name = b.subarray(p + 1, p + 1 + b[p]).toString(); p += 1 + b[p]; a.by = b.subarray(p + 1, p + 1 + b[p]).toString(); p += 1 + b[p]; v.push(a); } return v; };
export class Stage {
  #e; #a; #b; #id; #people = []; #block = 0; #time = 1.8e12; #at; units = 0; fork = person();
  constructor(app) {
    if (typeof app === 'string') { const dir = new URL(`${app}/`, OUT), card = readFileSync(new URL('card.json', dir)), c = JSON.parse(card); app = { program: readFileSync(new URL('app.so', dir)), card, size: c.size, name: c.name, by: c.by }; }
    app = { card: 'no card', name: 'Test', by: 'Fork', ...app }; module ??= load(); const e = (this.#e = new Engine(module)); this.#a = e.open(settings({ slug: 'stage', free: 4e9 })); this.#b = e.copy(this.#a); this.#id = e.id(this.#a);
    assert.equal(e.call('file', app.program), 0, 'the program is too big'); const why = this.#make([action(this.fork, this.#id, APPS_AT, addData(app))]); if (why[0]) throw new Error(`the chain does not take in this app: ${why[0]}`);
    this.id = idOf(app.program, app.card); this.#at = at(this.id);
  }
  #make(txs) {
    const e = this.#e; this.#time += 1000; const { block, why } = e.make(this.#a, this.#time, txs); this.#block++; assert.equal(e.check(this.#b, block), 0, `make and check do not agree: ${e.err()}`);
    assert.deepEqual(e.read(this.#a, 16), e.read(this.#b, 16)); for (const w of why) if (w.ok && w.units !== undefined) this.units = w.units; return why.map((w) => (w.ok ? '' : w.error));
  }
  player(i) { return (this.#people[i] ??= person()); }
  many(list) { return this.#make(list.map(([who, bytes]) => action(who, this.#id, this.#at, bytes))); }
  act(who, bytes) { return this.many([[who, bytes]])[0]; }
  keeper(bytes) { return this.act(this.fork, bytes); }
  wait(ms) { this.#time += ms; }
  get state() { return this.#e.read(this.#a, 16); }
  get block() { return this.#block; }
  get time() { return this.#time; }
}
