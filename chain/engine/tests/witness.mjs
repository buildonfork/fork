// Does Firedancer say the same as our engine? Runs on Linux, where the program of chain/Dockerfile is.
//   node chain/engine/tests/witness.mjs <fork_witness> real <folder of live.mjs get>   every action of every public chain
//   node chain/engine/tests/witness.mjs <fork_witness> random [blocks]                 right, wrong and senseless actions
//   node chain/engine/tests/witness.mjs <fork_witness> nasty                           apps that were built to break an engine
//   node chain/engine/tests/witness.mjs <fork_witness> lies                            wrong results, a crash and a restart
//   node chain/engine/tests/witness.mjs - probe                                        writes lib/witness-probe.json
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { Engine } from '../../lib/engine.mjs'; import { readBlock, readTx, sha } from '../../lib/bytes.mjs'; import { Witness } from '../../lib/witness.mjs';
import { APPS as NAMES, TAKE, assert, claim, load, open, paint, person, settings, tagOf, tx, vote } from './kit.mjs';
import { APPS_AT, action, addData, at, idOf, next } from './stage.mjs';
const [bin, what, more] = process.argv.slice(2), BUILT = new URL('../../apps/built/', import.meta.url).pathname, PROBE = new URL('../../lib/witness-probe.json', import.meta.url), module = load(), hex = (b) => Buffer.from(b).toString('hex'), pause = (ms = 0) => new Promise((f) => setTimeout(f, ms));
const programs = new Map(), files = { get: (p) => programs.get(p) ?? null, put: (b) => { programs.set(hex(sha(b)), b); return b; } }, engine = new Engine(module, files), words = [];
/** a chain the way chain/server.mjs has it, only with what the second engine looks at */
class Toy {
  constructor(slug, text, id, first = 1) { Object.assign(this, { slug, id, first, s: JSON.parse(text), height: first - 1, hash: '', added: [], programs: new Map() }); this.key = Buffer.from(engine.chainId(id)); this.apps(); }
  apps() { this.added = engine.apps(this.id); this.programs = new Map(this.added.map((a) => { const id = Buffer.from(a.id, 'hex'); return [hex(sha('fork app ', id)), { id: a.id, state: hex(sha('fork state ', id)) }]; })); }
  note(raw) { const b = readBlock(raw); this.height = b.n; this.hash = b.hash; if (b.txs.some((t) => readTx(t)?.app === 'apps')) this.apps(); return b; }
  /** makes a block, and hands everything that was tried to the second engine */
  make(w, time, txs) { const r = engine.make(this.id, time, txs), b = this.note(Buffer.from(r.block)); w.see(this, b, r.block, txs.map((t, i) => ({ tx: t, want: r.results[i].ok ? '' : r.results[i].error }))); return r; }
}
const toy = (o = {}, slug = 'toy') => { const t = JSON.stringify(settings({ slug, ...o })); return new Toy(slug, t, engine.open(t)); };
const witness = (dir = mkdtempSync(join(tmpdir(), 'w-')), o = {}) => { const w = new Witness({ bin, dir, built: BUILT, files, engine: () => engine, log: (...a) => words.push(a.join(' ')), probe: JSON.parse(readFileSync(PROBE)), ...o }); w.dir = dir; return w; };
/** until nothing waits any more */
const quiet = async (w, most = 60000) => { for (const t = Date.now(); w.line.length || w.busy; ) { if (Date.now() - t > most || (w.sick && w.wait > 2000)) throw new Error(`still ${w.line.length} waiting: ${w.sick} ${words.slice(-5).join('\n')}`); await pause(5); } };
const memory = (w) => { try { const f = readFileSync(`/proc/${w.runner.line.p.pid}/status`, 'utf8'); return `${Math.round(Number(f.match(/VmRSS:\s+(\d+)/)[1]) / 1024)} MB, at most ${Math.round(Number(f.match(/VmHWM:\s+(\d+)/)[1]) / 1024)} MB`; } catch (e) { return `? (${e.message})`; } };
const stuck = (w) => [...w.all.values()].filter((x) => x.bad || x.stuck).map((x) => `${x.slug} ${JSON.stringify(x.bad ?? x.stuck)}`);
let x = Number(process.env.SEED ?? 7); const rnd = (n) => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };

if (what === 'probe') {
  const c = toy(), who = person(), r = engine.make(c.id, 1.8e12, [tx(who, c.key, 0, TAKE)]); assert(r.results[0].ok);
  writeFileSync(PROBE, JSON.stringify({ app: 'crown', n: 1, time: 1.8e12, signer: hex(who.key), data: hex(Buffer.from(TAKE)), receipts: hex(r.block.subarray(48, 80)), after: hex(sha(engine.read(c.id, 0))) }) + '\n'); console.log('written');
}
if (what === 'real') {
  const all = JSON.parse(readFileSync(`${more}/chains.json`)), w = witness(), t = performance.now(); let blocks = 0, busy = 0, actions = 0, silent = 0, held = 0, longest = 0; const each = {};
  for (const n of readdirSync(`${more}/files`)) { const f = readFileSync(`${more}/files/${n}`); if (f.length <= 65536 && f.readUInt32BE(0) === 0x7f454c46) files.put(f); }
  const play = async (c, id) => {
    const me = new Toy(c.slug, c.settings, id, c.first), file = readFileSync(`${more}/${c.slug}.bin`), kids = all.filter((k) => k.parent?.slug === c.slug); assert.equal(hex(me.key), c.id); w.open(me);
    for (let o = 0, n = c.first; o < file.length; n++) {
      const raw = file.subarray(o + 4, (o += 4 + file.readUInt32LE(o))); assert.equal(engine.check(id, raw), 0, `${c.slug} ${n}`); const b = me.note(raw), t0 = performance.now(); w.see(me, b, raw); const ms = performance.now() - t0; held += ms; longest = Math.max(longest, ms); blocks++; if (b.txs.length) busy++;
      for (const tx of b.txs) { const a = readTx(tx, me.programs), k = a.app === 'new' ? me.added.find((y) => y.id === a.id).name : a.app; each[k] = (each[k] ?? 0) + 1; if (k === 'fuel' || k === 'apps') silent++; else actions++; }
      for (const k of kids) if (k.parent.block === n) await play(k, engine.fork(id, k.settings)); if (n % 500 === 0) await pause();
    }
    assert.equal(me.hash, c.hash);
  };
  for (const c of all) if (!c.parent) await play(c, engine.open(c.settings)); w.ready(); await quiet(w);
  const agreed = [...w.all.values()].reduce((n, k) => n + k.actions, 0), whole = [...w.all.values()].filter((k) => k.upTo === k.c.height).length;
  console.log(`REAL ${all.length} chains, ${blocks} blocks, ${busy} with actions, ${actions} actions of apps, ${agreed} agreed, ${whole} chains up to their last block, ${silent} without an app (${JSON.stringify(each)}), ${Math.round(performance.now() - t)} ms, Firedancer uses ${memory(w)}. The server was held up ${(held / busy * 1000).toFixed(0)} millionths of a second for each block with actions, at most ${longest.toFixed(1)} ms`); console.log(stuck(w).join('\n') || 'no difference'); assert.equal(agreed, actions); assert.equal(whole, all.length); assert(!stuck(w).length); await w.stop();
}
if (what === 'random') {
  const w = witness(), t = performance.now(), said = {}, blocks = Number(more ?? 500); let tried = 0;
  for (let g = 0; g < 4; g++) {
    const c = toy({ slug: `random${g}`, colors: 2 + rnd(7) }, `random${g}`), who = Array.from({ length: 30 }, person), fork = person(), junk = () => Buffer.from(Array.from({ length: rnd(40) }, () => rnd(4) ? rnd(9) : rnd(256))); w.open(c); let time = 1.8e12;
    c.make(w, time, [tx(fork, c.key, 3, open(time / 1000 + 86400 * (1 + rnd(3)), 2 + rnd(6), 'which one?'))]);
    for (let n = 0; n < blocks / 4; n++) {
      const l = Array.from({ length: 1 + rnd(40) }, () => { const p = who[rnd(30)], k = rnd(12); return k < 2 ? tx(p, c.key, 0, TAKE) : k < 5 ? tx(p, c.key, 1, paint(rnd(66), rnd(66), rnd(9))) : k < 7 ? tx(p, c.key, 2, claim(['ann', 'bob-1', 'x', 'Upper', 'a'.repeat(17), `n${rnd(99)}`, 'ü', ''][rnd(8)])) : k < 9 ? tx(rnd(20) ? p : fork, c.key, 3, vote(rnd(9), tagOf(rnd(60)))) : k < 10 && !rnd(9) ? tx(fork, c.key, 3, open(time / 1000 + 3600 * rnd(50), rnd(12), 'again?')) : tx(p, c.key, rnd(4), junk()); });
      const r = c.make(w, (time += rnd(5) ? 1000 : 3600e3), l); tried += l.length; for (const a of r.results) said[a.ok ? 'it worked' : a.error] = (said[a.ok ? 'it worked' : a.error] ?? 0) + 1; if (n % 20 === 0) await quiet(w);
    }
  }
  await quiet(w); console.log(`RANDOM ${tried} actions, ${stuck(w).length} differences, ${Math.round(performance.now() - t)} ms, Firedancer uses ${memory(w)}`); console.log(said, stuck(w)); assert(!stuck(w).length); await w.stop();
}
if (what === 'lies') {
  const ann = person(), bob = person(), act = (c, ...l) => l.map(([p, app, d]) => tx(p, c.key, app, d)), good = (c) => act(c, [ann, 0, TAKE], [bob, 1, paint(3, 4, 1)], [bob, 0, TAKE], [bob, 0, TAKE]);
  /** a block with something wrong in it. see() gets another block, another reason or another state than what really happened */
  const lie = async (name, f) => { const w = witness(), c = toy({}, 'lie'); let heard = 0; w.hear = () => heard++; w.open(c); c.make(w, 1.8e12, good(c)); await quiet(w); assert.equal(w.of('lie').upTo, 1, words.at(-1)); assert(!w.bad('lie')); const l = act(c, [ann, 0, TAKE], [ann, 1, paint(5, 5, 2)], [ann, 0, TAKE]), r = engine.make(c.id, 1.8e12 + 1000, l), raw = Buffer.from(r.block), b = c.note(raw), tried = l.map((t, i) => ({ tx: t, want: r.results[i].ok ? '' : r.results[i].error })); f(raw, tried, w); w.see(c, b, raw, tried); await quiet(w); const bad = w.bad('lie'); assert.equal(bad?.n, 2, name); assert.equal(w.of('lie').upTo, 1); c.make(w, 1.8e12 + 2000, act(c, [bob, 0, TAKE])); await quiet(w); assert.equal(w.of('lie').upTo, 1, 'it went on after a difference'); console.log(`ok  ${name}: ${bad.why}`);
    // a restart does not forget it, and only the word of the owner lets the chain go on
    await w.stop(); const again = witness(w.dir); again.open(c); assert.equal(again.bad('lie')?.n, 2, 'forgotten after a restart'); await again.stop(); const free = witness(w.dir, { go: 'lie:2' }); free.open(c); assert.equal(free.bad('lie'), null); await free.stop(); engine.drop(c.id); };
  await lie('another fingerprint of the computing', (raw) => { raw[50] ^= 1; }); await lie('an action that failed is called good', (raw, t) => { t[2].want = ''; }); await lie('an action that worked is called refused', (raw, t) => { t[0].want = 'You already hold the crown.'; }); await lie('another reason', (raw, t) => { t[2].want = 'There is no such tile.'; });
  await lie('another state', (raw, t, w) => { const e = w.engine; w.engine = () => ({ read: (id, app) => { const s = e().read(id, app); if (app === 1) s[100] ^= 1; return s; } }); });
  { // it is killed in the middle, again and again
    const w = witness(), c = toy({}, 'kill'); w.open(c); let time = 1.8e12, kills = 0; for (let i = 0; i < 300; i++) { c.make(w, (time += 1000), act(c, [i % 2 ? ann : bob, 0, TAKE], [ann, 1, paint(rnd(64), rnd(64), rnd(8))])); if (i % 60 === 30) { for (let k = 0; k < 2000 && (!w.runner.up || w.sick); k++) await pause(1); assert(w.runner.up); w.runner.line.p.kill('SIGKILL'); kills++; } } await quiet(w); assert.equal(w.of('kill').upTo, 300); assert(w.of('kill').on); assert(!stuck(w).length); console.log('ok  killed', kills, 'times:', w.of('kill'), words.filter((y) => /the second engine runs/.test(y)).length, 'starts so far');
    // the server starts again: it goes on where it was, and a new program looks at everything again
    await w.stop(); const e2 = new Engine(module, files), b = witness(w.dir), old = JSON.parse(readFileSync(join(w.dir, 'witness.json'))); assert.equal(old.chains.kill.upTo, 300); b.open({ ...c, first: 1 }); assert.equal(b.of('kill').upTo, 300); void e2; await b.stop(); writeFileSync(join(w.dir, 'witness.json'), JSON.stringify({ ...old, print: 'another one' })); const n = witness(w.dir); n.open(c); assert.equal(n.of('kill').upTo, 0); await n.stop(); console.log('ok  a restart goes on, another program begins at the first block'); }
  { // without the program: nothing is ever called agreed
    const w = witness(undefined, { bin: '/nowhere' }), c = toy({}, 'none'); w.open(c); c.make(w, 1.8e12, good(c)); await pause(50); assert.deepEqual(w.of('none'), { on: false, upTo: 0, actions: 0 }); await w.stop();
    const f = witness(undefined, { bin: '/bin/false' }), d = toy({}, 'false'); f.open(d); d.make(f, 1.8e12, good(d)); await pause(700); assert.equal(f.of('false').upTo, 0); assert(!f.of('false').on); await f.stop();
    const g = witness(undefined, { bin: '/bin/cat' }), h = toy({}, 'cat'); g.open(h); h.make(g, 1.8e12, good(h)); await pause(700); assert.equal(g.of('cat').upTo, 0); assert(!g.of('cat').on); await g.stop(); console.log('ok  not there, broken, or another program: it stays on waiting'); }
}
process.exit();
