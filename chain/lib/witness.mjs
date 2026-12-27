// The second engine. Every action that runs an app is run once more by Firedancer, in a process of its own, and compared:
// the result, the reason of a refusal, the computing, the log lines and every byte the app has saved. See docs/FIREDANCER.md
import { spawn } from 'node:child_process'; import { existsSync, readFileSync, mkdirSync } from 'node:fs'; import { constants, setPriority } from 'node:os'; import { join } from 'node:path';
import { readTx, sha } from './bytes.mjs'; import { Later, safe } from './store.mjs';

const OLD = ['crown', 'wall', 'names', 'vote'], u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }, i64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };
/** what the engine says for the numbers of the four old apps, see `sentence` in engine/src/chain.rs */
const SAYS = { 10: 'You already hold the crown.', 20: 'That tile already has that color.', 21: 'There is no such tile.', 22: 'There is no such color.', 30: 'Somebody already has that name.', 31: 'You already have a name.', 32: 'A name has 2 to 16 letters a to z, numbers or dashes.', 33: 'All names on this chain are taken.', 40: 'There is no open vote.', 41: 'This vote is over.', 42: 'There is no such choice.', 43: 'This vote is full.', 44: 'Only Fork can open a vote.', 45: 'You already chose this.' };
const NO = 'The app refused this action.', LATE = 'The app did not finish in time.', FAULT = 'The app made a mistake, so nothing has changed.', FOUL = 'The app did something an app may not do, so nothing has changed.';
/** did the app itself refuse, and not a rule of the chain before it ran? Only then there is something to compare */
const byApp = (t, app) => (app === 'new' ? t === LATE || t === FAULT || t === FOUL || /^The app refused this action\. \(\d+\)$/.test(t) : t === NO || Object.values(SAYS).includes(t));

/** the program of Firedancer: one question, one answer, in turn */
class Line {
  constructor(bin, wait) {
    this.wait = wait; this.open = []; this.got = []; this.size = 0; this.over = ''; this.words = '';
    this.p = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'], env: { FD_LOG_PATH: '' } });
    try { setPriority(this.p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* then it runs like everything else */ }
    this.p.on('error', (e) => this.end(e.message)); this.p.on('close', (code, sign) => this.end(`it stopped (${sign ?? code}) ${this.words.trim().split('\n').slice(-3).join(' | ').slice(-600)}`)); this.p.stdin.on('error', () => {});
    this.p.stderr.on('data', (d) => { this.words = (this.words + d).slice(-4000); }); this.p.stdout.on('data', (d) => this.take(d));
  }
  take(d) { this.got.push(d); this.size += d.length; while (this.size >= 4) { const b = this.got.length > 1 ? Buffer.concat(this.got) : this.got[0]; this.got = [b]; const n = b.readUInt32LE(0); if (b.length < 4 + n) return; this.got = [b.subarray(4 + n)]; this.size -= 4 + n; const q = this.open.shift(); if (!q) return this.end('it said something nobody asked for'); clearTimeout(q.t); q.done(b.subarray(4, 4 + n)); } }
  ask(...parts) { return new Promise((done, fail) => { if (this.over) return fail(new Error(this.over)); const n = parts.reduce((k, p) => k + p.length, 0); this.open.push({ done, fail, t: setTimeout(() => this.end('it did not answer in time'), this.wait) }); this.p.stdin.write(Buffer.concat([u32(n), ...parts])); }); }
  end(why) { if (this.over) return; this.over = why; this.p.kill('SIGKILL'); for (const q of this.open.splice(0)) { clearTimeout(q.t); q.fail(new Error(why)); } }
}

/** runs jobs in Firedancer. A job is one block: what was done, and what our engine says came out */
export class Runner {
  /** programs: fingerprint (hex) -> bytes, or null */
  constructor({ bin, programs, wait = 20000 }) { this.bin = bin; this.programs = programs; this.wait = wait; this.line = null; this.given = new Set(); }
  get up() { return !!this.line && !this.line.over; }
  stop() { this.line?.end('stopped'); this.line = null; }
  /** starts it, if it is not running */
  start() { if (this.up) return this.line; this.given = new Set(); return (this.line = new Line(this.bin, this.wait)); }
  /** Answers { why: '' | what is different, state: the state of every app after the block }. Throws when Firedancer itself did not get through */
  async run(job, state) {
    const line = this.start(), keys = [...new Set(job.acts.filter((a) => a.app).map((a) => a.app))], at = new Map(keys.map((k, i) => [k, i]));
    if (!keys.length) return compare(job, [], new Map());
    for (const k of keys) { const { print } = job.apps.get(k); if (this.given.has(print)) continue; const f = this.programs(print); if (!f) throw new Error(`the program ${print} is not here`); await line.ask(Buffer.from('P'), Buffer.from(print, 'hex'), f); this.given.add(print); }
    const acts = job.acts.filter((a) => a.app), parts = [Buffer.from('B'), u64(job.n), i64(Math.floor(job.time / 1000)), Buffer.from([keys.length])];
    for (const k of keys) { const a = job.apps.get(k), s = state.get(k) ?? a.first; parts.push(a.program, a.state, Buffer.from(a.print, 'hex'), Buffer.from(a.old ? [3, 1] : [2, 0]), u64(a.old ? 200000 : 100000), u64(a.old ? 1e9 - 5000 : 1e9), u64(1e9), u32(s.length), s); }
    const n = Buffer.alloc(2); n.writeUInt16LE(acts.length); parts.push(n);
    for (const a of acts) { const l = Buffer.alloc(2); l.writeUInt16LE(a.data.length); parts.push(Buffer.from([at.get(a.app)]), a.signer, l, a.data); }
    const b = await line.ask(...parts); let o = 1; const rows = [], after = new Map();
    for (let i = 0; i < acts.length; i++) { const r = { result: b.readInt32LE(o), custom: b.readUInt32LE(o + 4), kind: b.readInt32LE(o + 8), error: b.readInt32LE(o + 12), units: b.readBigUInt64LE(o + 16), kept: b[o + 24] === 1 }, z = b.readUInt16LE(o + 25); r.logs = lines(b.subarray(o + 27, o + 27 + z)); o += 27 + z; rows.push(r); }
    for (const k of keys) { const z = b.readUInt32LE(o); after.set(k, Buffer.from(b.subarray(o + 4, o + 4 + z))); o += 4 + z; }
    return compare(job, rows, after);
  }
}
/** Firedancer keeps its log lines as one row of tag, length, text */
function lines(b) { const l = []; for (let o = 0; o < b.length;) { o++; let n = 0, s = 0, c; do { c = b[o++]; n |= (c & 127) << s; s += 7; } while (c & 128); l.push(b.subarray(o, o + n)); o += n; } return l; }
/** the sentence our engine would say for this result. '' = it worked */
function sentence(r, a) {
  if (r.result === 0) return r.kept ? '' : FOUL; if (r.result === 26) return a.old ? SAYS[r.custom] ?? NO : `${NO} (${r.custom})`;
  return a.old ? NO : r.units >= 100000n ? LATE : FAULT;
}
function compare(job, rows, after) {
  const h = []; let i = 0;
  for (const [k, a] of job.acts.entries()) {
    if (!a.app) { h.push(Buffer.from(a.name)); continue; }
    const app = job.apps.get(a.app), r = rows[i++], said = sentence(r, app); if (said !== a.want) return { why: `action ${k + 1}: our engine says "${a.want || 'it worked'}", Firedancer says "${said || 'it worked'}"`, after };
    if (a.want) continue; if (app.old) { h.push(Buffer.from('ok'), u64(r.units), u64(5000)); for (const l of r.logs) h.push(u32(l.length), l); } else h.push(Buffer.from('new'), u64(r.units));
  }
  // a whole Solana transaction is not run by the second engine yet, so then only the answers and the states of the apps can be compared
  if (!job.acts.some((a) => a.name === 'solana') && !sha(...h).equals(job.receipts)) return { why: `the computing or the log lines are not the same. Firedancer: ${rows.map((r) => `${r.units}${r.logs.length ? ` and ${r.logs.length} lines` : ''}`).join(', ').slice(0, 300)}`, after };
  for (const [k, s] of after) if (!sha(s).equals(job.after.get(k))) return { why: `what the app ${job.apps.get(k).name} has saved is not the same`, after };
  return { why: '', after };
}

const print = (b) => sha(b).toString('hex'), PLACE = OLD.map((n) => ({ program: sha('fork app ' + n), state: sha('fork state ' + n) }));
/** what an old app has saved before anybody did anything, see `first_state` in engine/src/chain.rs */
const FIRST = [() => Buffer.alloc(48), (colors) => { const b = Buffer.alloc(16 + 4096, 255); b.fill(0, 0, 16); b[0] = colors; return b; }, () => Buffer.alloc(8 + 1024 * 49), () => Buffer.alloc(40 + 32 * 168 + 8192 * 18)];

/** what is known about every chain: up to which block both engines agree, and what is still waiting. One block after the other, each chain in its order */
export class Witness {
  /** bin: the program of Firedancer. dir: where it writes down how far it is. built: the four old programs. engine(): ours. hear(slug): something is new about a chain. go: "slug:block", chains the owner lets go on */
  constructor({ bin, dir, built, files, engine, log, hear = () => {}, go = '', wait, probe }) {
    Object.assign(this, { engine, log, hear, probe }); this.old = OLD.map((n) => readFileSync(join(built, `${n}.so`))); this.prints = this.old.map(print); this.on = !!bin && existsSync(bin); this.print = this.on ? print(readFileSync(bin)) : '';
    if (this.on) mkdirSync(dir, { recursive: true }); this.path = join(dir, 'witness.json'); this.file = new Later(this.path); /** slug -> what is known */ this.all = new Map(); /** blocks that wait, of all chains */ this.line = []; this.busy = false; this.over = false; /** the trouble with the program itself. '' = it runs */ this.sick = this.on ? 'it has not started yet' : 'it is not here';
    this.runner = new Runner({ bin, wait, programs: (p) => { const i = this.prints.indexOf(p); return i < 0 ? files.get(p) : this.old[i]; } });
    let d = {}; try { d = JSON.parse(readFileSync(this.path, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('SECOND ENGINE: its notes cannot be read, so it starts from the beginning', e.message); }
    // another program looks at everything again. A chain that was stopped stays stopped until the owner lets it go
    const free = new Set(go.split(',').map((x) => x.trim())), same = d.print === this.print; /** what the last run wrote down */ this.notes = new Map(Object.entries(d.chains ?? {}).map(([slug, c]) => { const bad = c.bad && !free.has(`${slug}:${c.bad.n}`) ? c.bad : null; return [slug, same ? { ...c, bad } : { bad }]; }));
  }
  /** a chain is opened, at the block before its first one */
  open(c) { const old = this.all.get(c.slug), k = (old && !old.lost && (old.from ?? { upTo: old.upTo, hash: old.hash, actions: old.actions, bad: old.bad })) || this.notes.get(c.slug) || {}, w = { c, slug: c.slug, upTo: c.first - 1, hash: '', actions: 0, /** the block they do not agree about */ bad: k.bad ?? null, /** Firedancer did not get through this block */ stuck: null, /** agreed in the last run up to here */ from: k.upTo >= c.first ? k : null, waiting: 0, last: null, state: new Map(), apps: new Map() }; this.all.set(c.slug, w); if (!w.from) this.base(w); }
  /** begins with what our engine has saved in every app at this moment */
  base(w) { for (const k of [...OLD, ...w.c.added.map((a) => a.id)]) { const s = this.engine().read(w.c.id, this.app(w, k).i); if (s) w.state.set(k, s); } }
  app(w, k) {
    const i = OLD.indexOf(k); if (!w.apps.has(k)) w.apps.set(k, i >= 0 ? { name: k, i, old: true, print: this.prints[i], ...PLACE[i], first: FIRST[i](w.c.s.colors) } : (() => { const a = w.c.added.find((x) => x.id === k), id = Buffer.from(k, 'hex'); return { name: a.name, i: 16 + a.i, old: false, print: a.program, program: sha('fork app ', id), state: sha('fork state ', id), first: Buffer.alloc(a.size) }; })()); return w.apps.get(k);
  }
  /** every chain is read from the disk. The last blocks of a chain can be missing after a crash, but never one with an action */
  ready() { for (const w of this.all.values()) if (w.from) { w.upTo = w.c.height; w.hash = w.c.hash; w.actions = w.from.actions; w.from = null; this.base(w); } void this.go(); }
  /** a block of this chain is done. tried: every action that was handed in, with what our engine said ('' = it worked). Without it: the ones in the block */
  see(c, b, raw, tried = null) { const w = this.all.get(c.slug); if (!w || w.c !== c || w.lost) return; try { this.take(w, c, b, raw, tried); } catch (e) { w.lost = true; this.log('SECOND ENGINE: this block could not be handed over, the chain stays on "waiting" until the next start:', c.slug, b.n, e.message); } }
  take(w, c, b, raw, tried) {
    if (w.from) { if (b.n < w.from.upTo) return; if (b.hash !== w.from.hash) { w.lost = true; w.from = null; this.notes.delete(c.slug); return this.log('SECOND ENGINE: other blocks than last time, it begins again at the next start:', c.slug); } Object.assign(w, { upTo: b.n, hash: b.hash, actions: w.from.actions, from: null }); return this.base(w); }
    if (w.bad || !this.on) return; const acts = [], apps = new Map(); let ran = 0;
    for (const { tx, want } of tried ?? b.txs.map((t) => ({ tx: t, want: '' }))) {
      const t = readTx(tx, c.programs); if (!t && !want) throw new Error('there is an action in it that cannot be read'); if (!t || (want && !byApp(want, t.app))) continue; if (t.app === 'fuel' || t.app === 'apps' || t.app === 'keys' || t.app === 'solana') { if (!want) acts.push({ name: t.app }); continue; }
      const k = t.app === 'new' ? t.id : t.app; apps.set(k, this.app(w, k)); acts.push({ app: k, signer: Buffer.from(t.signer), data: Buffer.from(t.data), want }); if (!want) ran++;
    }
    if (!acts.length) { if (w.waiting) w.last.end = { n: b.n, hash: b.hash }; else { w.upTo = b.n; w.hash = b.hash; } return; }
    const after = new Map([...apps].map(([k, a]) => [k, sha(this.engine().read(c.id, a.i) ?? a.first)])); w.last = { w, n: b.n, time: b.time, acts, ran, apps, after, receipts: Buffer.from(raw.subarray(48, 80)), end: { n: b.n, hash: b.hash }, tries: 0 }; w.waiting++; this.line.push(w.last); void this.go();
  }
  /** one block after the other, as long as there are some */
  async go() {
    if (this.busy || this.over || !this.on) return; this.busy = true;
    try {
      // right at the start, not only when the first action comes: until it runs, every block says "waiting"
      if (this.sick && !(await this.begin())) return;
      while (this.line.length && !this.over) {
        const job = this.line[0], { w } = job; if (w.bad || w.stuck || this.all.get(w.slug) !== w) { this.line.shift(); if (!w.stuck) w.waiting--; continue; }
        if (!this.runner.up && !(await this.begin())) return;
        let r; try { r = await this.runner.run(job, w.state); } catch (e) { if (this.over) return; if (++job.tries < 2) { this.log('SECOND ENGINE: it stopped and starts again', w.slug, job.n, e.message); continue; } w.stuck = { n: job.n, why: e.message }; this.log('SECOND ENGINE: IT CANNOT DO THIS BLOCK, the chain stays on "waiting":', w.slug, job.n, e.message); this.hear(w.slug); continue; }
        this.line.shift(); w.waiting--; if (this.all.get(w.slug) !== w) continue;
        if (r.why) { w.bad = { n: job.n, why: r.why, time: Date.now() }; this.log('THE TWO ENGINES DO NOT AGREE. No new actions on this chain:', w.slug, 'block', job.n, r.why); safe(this.path, this.text()); } else { for (const [k, s] of r.after) w.state.set(k, s); w.upTo = job.end.n; w.hash = job.end.hash; w.actions += job.ran; }
        this.save(); this.hear(w.slug);
      }
    } finally { this.busy = false; }
  }
  /** starts the program, and before it may look at real blocks it has to get a known one right and to notice a wrong one */
  async begin() {
    try { const p = this.probe, w = { state: new Map(), c: { s: { colors: 8 }, added: [] }, apps: new Map() }, a = this.app(w, p.app), job = { n: p.n, time: p.time, acts: [{ app: p.app, signer: Buffer.from(p.signer, 'hex'), data: Buffer.from(p.data, 'hex'), want: '' }], apps: new Map([[p.app, a]]), after: new Map([[p.app, Buffer.from(p.after, 'hex')]]), receipts: Buffer.from(p.receipts, 'hex') };
      const good = await this.runner.run(job, w.state), wrong = await this.runner.run({ ...job, after: new Map([[p.app, sha('wrong')]]) }, w.state), refused = await this.runner.run({ ...job, acts: [...job.acts, { ...job.acts[0], want: 'You already hold the crown.' }] }, w.state); if (good.why || !wrong.why || refused.why) throw new Error(`it does not get the known block right: ${good.why || refused.why || 'it did not notice a wrong one'}`);
      this.sick = ''; this.wait = 0; this.log('the second engine runs', this.print.slice(0, 12)); return true;
    } catch (e) { this.sick = e.message; this.runner.stop(); this.wait = Math.min(60000, (this.wait || 500) * 2); this.log(`SECOND ENGINE: it does not run, next try in ${this.wait / 1000} s:`, e.message); if (!this.over) this.timer2 = setTimeout(() => void this.go(), this.wait).unref(); return false; }
  }
  text() { const chains = {}; for (const [slug, k] of this.notes) if (!this.all.has(slug)) chains[slug] = k; for (const w of this.all.values()) { if (w.from) chains[w.slug] = { ...w.from, bad: w.bad }; else if (w.lost) continue; else if (w.upTo >= w.c.first || w.bad) chains[w.slug] = { upTo: w.upTo, hash: w.hash, actions: w.actions, bad: w.bad }; } return JSON.stringify({ print: this.print, chains }); }
  save() { this.dirty ??= setTimeout(() => { this.dirty = null; this.file.put(() => this.text()).catch((e) => this.log('SECOND ENGINE: its notes were not saved', e.message)); }, 2000).unref(); }
  /** what the pages show. on: it runs right now */
  of(slug) { const w = this.all.get(slug); if (!w || !this.print) return { on: false, upTo: 0, actions: 0 }; return { on: !this.sick && !w.stuck && !w.lost, upTo: w.from ? w.from.upTo : w.upTo, actions: w.from ? w.from.actions : w.actions, ...(w.bad && { bad: { n: w.bad.n, time: w.bad.time } }) }; }
  /** for /health: it runs, what it has checked on all chains, what still waits, and the chains that are stopped */
  sum() { const l = [...this.all.values()]; return { on: !this.sick, program: this.print, ...(this.sick && this.on && { sick: this.sick }), actions: l.reduce((n, w) => n + (w.from ? w.from.actions : w.actions), 0), waiting: l.reduce((n, w) => n + w.waiting, 0), stopped: Object.fromEntries(l.filter((w) => w.bad).map((w) => [w.slug, w.bad])), stuck: Object.fromEntries(l.filter((w) => w.stuck).map((w) => [w.slug, w.stuck])) }; }
  bad(slug) { return this.all.get(slug)?.bad ?? null; }
  close(slug) { this.all.delete(slug); }
  async stop() { this.over = true; clearTimeout(this.timer2); clearTimeout(this.dirty); this.dirty = null; this.runner.stop(); if (this.on) await this.file.put(() => this.text()).catch((e) => this.log('SECOND ENGINE: its notes were not saved', e.message)); }
}
