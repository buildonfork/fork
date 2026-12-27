// The way of a new app: idea, try, vote, won, live. What stands in the blocks always wins over what is written down here. See docs/BUILD.md
import { randomBytes } from 'node:crypto'; import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'; import { join } from 'node:path';
import { sha } from './bytes.mjs'; import { readApp, save } from './files.mjs'; import { Say, plainText } from './rules.mjs';
const LEAST = 10, HOURS = 48, KEEPER = 2000, RETRY = 30000, /** a vote that was sent in time is in a block by then */ LATE = 10000, MANY = 1000, MANY_REPORTS = 100, PLACES = 64;
export const BALLOT = 'ballot';

// ---- actions of Fork's own key
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, bytes = (hex) => Buffer.from(hex, 'hex'), short = (t) => { const b = Buffer.from(t, 'latin1'); return Buffer.concat([Buffer.from([b.length]), b]); };
/** where a new app lives: its program and its state */
export const placeOf = (id) => ({ program: sha('fork app ', bytes(id)), state: sha('fork state ', bytes(id)) });
export const APPS = { program: sha('fork app apps'), state: sha('fork state apps') };
export function ownTx(c, h, place, data) { const stamp = Buffer.alloc(32); c.chainId.copy(stamp, 0, 0, 24); stamp.writeBigUInt64LE(c.number(), 24); const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), h.key, place.state, place.program, stamp, Buffer.from([1, 2, 2, 0, 1, data.length]), data]); return Buffer.concat([Buffer.from([1]), h.sign(m), m]); }
export const addData = ({ program, card, size, vote, name, by }) => { const v = Buffer.alloc(2); v.writeUInt16LE(vote); return Buffer.concat([Buffer.from([8]), bytes(program), bytes(card), u32(size), v, short(name), Buffer.from(by, 'latin1')]); };
export const pauseData = (id, on) => Buffer.concat([Buffer.from([9]), bytes(id), Buffer.from([on ? 1 : 0])]);
export const openData = (id, ends) => { const b = Buffer.alloc(41); b[0] = 1; bytes(id).copy(b, 1); b.writeBigInt64LE(BigInt(ends), 33); return b; };
/** makes Fork the keeper of the ballot and opens nothing */
const SIT = openData('00'.repeat(32), 0);
/** what is in an action of `apps`: the id of the app it is about */
export const aboutApp = (d) => (d[0] === 8 && d.length > 65 ? sha(d.subarray(1, 65)).toString('hex') : d[0] === 9 && d.length === 34 ? d.toString('hex', 1, 33) : null);

/** the polls in the state of the ballot, oldest first */
export function readPolls(s) {
  const l = []; for (let i = 0; i < PLACES; i++) { const at = 40 + i * 64, n = s.readUInt32LE(at + 56); if (n) l.push({ n, id: s.toString('hex', at, at + 32), opened: Number(s.readBigUInt64LE(at + 32)), ends: Number(s.readBigInt64LE(at + 40)) * 1000, yes: s.readUInt32LE(at + 48), no: s.readUInt32LE(at + 52) }); } return l.sort((a, b) => a.n - b.n);
}
/** may this action of a visitor go into the ballot? */
export function checkBallot(d, pass, state) {
  if (d[0] === 1) throw new Say('Only Fork can open a vote.', 403); if (d[0] !== 2 || d.length !== 22 || d[5] > 1) throw new Say('That is not a vote.'); if (!pass) throw new Say('Sign in with a wallet that holds $FORK to vote.', 401);
  if (d.toString('hex', 6) !== pass.tag) throw new Say('This vote does not belong to your wallet. Sign in again.', 403);
  const p = readPolls(state).find((q) => q.n === d.readUInt32LE(1)); if (!p) throw new Say('There is no such vote.', 404); if (Date.now() >= p.ends) throw new Say('This vote is over.'); return p;
}

const LINK = /:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|fun|app|gg|me|co|dev|ai|sh|ru|cn|site|online|link|click|top|shop|finance|info|biz|live|tech|store|pro|cc|tv|ly|eth|sol)\b/i;
/** words of a stranger: no links, no hidden letters, no bad words */
export function words(o, key, label, max) { const t = plainText(o ?? {}, key, label, max, true); if (LINK.test(t)) throw new Say(`${label} cannot have a link in it.`); return t; }

export class Builds {
  /** `chain(slug)` and `chains()` give the chains that are served, `on` = where apps can come in, `look(program)` = why the engine would not take it, `give(program)` hands it to the engine */
  constructor({ dir, own, out, files, holders, keepers, on, chain, chains, look, give, wait, up, log, /** orders that came with the upload */ plan = [] }) {
    Object.assign(this, { dir, own, out, files, holders, keepers, on, chain, chains, look, give, wait, up, log, plan }); this.began = Date.now(); this.orders = join(own, 'orders'); mkdirSync(dir, { recursive: true }); mkdirSync(this.orders, { recursive: true, mode: 0o700 });
    this.d = { v: 1, ideas: [], apps: [], reports: [], /** apps that have to stand still everywhere: id -> why */ stop: {} };
    const f = join(dir, 'builds.json'); if (existsSync(f)) try { const d = JSON.parse(readFileSync(f, 'utf8')); if (d?.v !== 1) throw new Error('unknown version'); this.d = d; } catch (e) { renameSync(f, `${f}.bad-${Date.now()}`); log('THE LIST OF IDEAS AND APPS WAS DAMAGED. It was put aside, and a new one starts:', e.message); }
    /** what is on its way into a block */ this.busy = new Set(); this.jobs = new Map(); this.later = new Map(); this.asked = 0; this.working = false; this.said = new Map();
    for (const n of readdirSync(this.orders)) if (n.endsWith('.doing')) this.reply(n.slice(0, -6), { error: 'The server stopped in the middle of this. Look with "show" before you do it again.' });
  }
  save() { save(this.dir, 'builds.json', JSON.stringify(this.d)); }
  /** says the same thing only once in a row */
  tell(key, ...t) { const s = t.join(' '); if (this.said.get(key) === s) return; this.said.set(key, s); this.log(...t); }

  // ---- ideas and reports
  idea(o) {
    const text = words(o, 'text', 'The idea', 280), by = String(o.by ?? '').replace(/^@/, ''); if (by && !/^[A-Za-z0-9_]{1,15}$/.test(by)) throw new Say('An X name has 1 to 15 letters, digits or underscores.'); if (by) words({ by }, 'by', 'The X name', 15);
    if (this.d.ideas.filter((i) => i.state === 'new').length >= MANY) throw new Say('A lot of ideas are waiting for us right now. Try again tomorrow.', 503);
    const i = { id: randomBytes(8).toString('hex'), text, by, at: Date.now(), state: 'new' }; this.d.ideas.push(i); this.save(); this.log('an idea', i.id, JSON.stringify(text), by && '@' + by); return { id: i.id, state: i.state };
  }
  oneIdea(id) { const i = this.d.ideas.find((x) => x.id === id); if (!i) throw new Say('There is no such idea.', 404); return i; }
  report(o) {
    const app = o?.app, b = this.d.apps.find((x) => x.id === app || x.slug === app); if (!b) throw new Say('There is no such app.', 404); const why = plainText(o, 'why', 'The report', 280, true);
    if (this.d.reports.filter((r) => r.id === b.id).length < MANY_REPORTS) { this.d.reports.push({ slug: b.slug, id: b.id, why, at: Date.now() }); this.save(); this.log('a report', b.slug, JSON.stringify(why)); } return { ok: true };
  }
  /** what everybody may see */
  list() {
    const known = new Set(this.d.apps.map((b) => b.slug)); return { min: { voters: LEAST }, ideas: this.d.ideas.filter((i) => (i.state === 'open' || i.state === 'building') && !known.has(i.app)),
      apps: this.d.apps.map(({ slug, name, by, idea, about, rules, id, program, card, page, source, size, state, paused, times, poll, at, block, chain }) => ({ slug, name, by, idea, about, rules, id, program, card, page, source, size, state, paused, times, poll: poll ?? null, at: at ?? null, block: block ?? null, chain })) };
  }

  // ---- what happens by itself, every second
  tick() {
    if (!this.up()) return; for (const c of this.chains()) this.brake(c); if (Date.now() - this.asked >= KEEPER) { this.asked = Date.now(); for (const c of this.chains()) for (const a of c.added) this.keep(c, a); }
    for (const slug of this.on) { const c = this.chain(slug); if (c) this.follow(c); } void this.work();
  }
  ballot(c) { return c.added.findLast((a) => a.slug === BALLOT); }
  polls(c) { const b = this.ballot(c); return b ? readPolls(c.state(b)) : []; }
  record(a, chain) { const { card: k } = a; return { slug: k.slug, name: k.name, by: k.by, idea: k.idea, about: k.about, rules: k.rules, id: a.id, program: a.program, card: a.print, page: k.page, source: k.source, size: k.size, state: 'try', paused: false, times: {}, chain }; }
  /** compares every app with the blocks and takes the next step */
  follow(c) {
    let changed = false; const polls = this.polls(c), now = Date.now();
    for (const a of c.added) if (!this.d.apps.some((b) => b.id === a.id && b.chain === c.slug)) { this.d.apps = this.d.apps.filter((b) => b.slug !== a.slug); this.d.apps.push(this.record({ ...a, card: c.cards.get(a.id), print: a.card }, c.slug)); changed = true; }
    for (const b of this.d.apps) if (b.chain === c.slug) {
      const a = c.added.find((x) => x.id === b.id); if (a) { if (b.state !== 'live') { Object.assign(b, { state: 'live', block: a.block, at: null }); b.times.live = c.timeOf(a.block); changed = true; this.log('an app is live', c.slug, b.slug, a.block); } if (b.paused !== a.paused) { b.paused = a.paused; changed = true; } continue; }
      const p = polls.findLast((q) => q.id === b.id); if (p && p.n > (b.poll?.n ?? 0) && b.state !== 'won') { b.state = 'vote'; b.poll = { n: p.n }; b.times.vote = c.timeOf(p.opened); delete b.times.won; delete b.times.lost; changed = true; }
      if (b.state === 'vote' && p?.n === b.poll.n) {
        b.poll = { n: p.n, opened: p.opened, ends: p.ends, yes: p.yes, no: p.no, voters: p.yes + p.no };
        if (c.lastTime >= p.ends || now >= p.ends + LATE) { b.state = b.poll.voters >= LEAST && p.yes > p.no ? 'won' : 'lost'; b.times[b.state] = now; if (b.state === 'won') b.at = now + this.wait; changed = true; this.log('a vote is over', c.slug, b.slug, b.state, p.yes, p.no); }
      }
      if (b.state === 'won' && !b.paused && !this.d.stop[b.id] && now >= b.at && now >= (this.later.get(b.id) ?? 0)) void this.putIn(c, b).catch((e) => { this.later.set(b.id, Date.now() + RETRY); this.tell('add ' + b.id, 'an app did not go live', b.slug, e.message); });
    }
    if (changed) this.save();
  }
  /** the block with the new app. The first action of its keeper goes right behind it */
  async putIn(c, b, vote = b.poll?.n ?? 0) {
    const key = `${c.slug} ${b.id}`; if (this.busy.has(key)) throw new Say('This app is on its way already.'); if (c.added.some((a) => a.id === b.id)) throw new Say('This app is live already.'); this.busy.add(key);
    try {
      const card = this.files.card(b.card), program = this.files.get(b.program); if (!program) throw new Error(`the program is missing, or it is not the right one: ${b.program}`); this.give(program);
      const first = this.next(c, { id: b.id, slug: b.slug }, card, Buffer.alloc(b.size)), txs = [ownTx(c, this.holders, APPS, addData({ ...b, vote: vote & 0xffff })), ...(first ? [ownTx(c, this.holders, placeOf(b.id), first)] : [])], [n] = await c.together(txs, (e) => this.log('the keeper is not in yet', b.slug, e.message)); this.follow(c); return n;
    } finally { this.busy.delete(key); }
  }
  /** what the keeper of an app wants to do now. null = nothing */
  next(c, a, card, state) {
    if (a.slug === BALLOT) return state.some((v) => v) ? null : SIT; if (!card.keeper) return null; const key = `${c.slug}/${a.slug}`; let k = this.jobs.get(key);
    // only the kind of an error goes into the log
    try { if (!k) { k = new this.keepers[card.keeper]({ dir: this.keeperDir(c, a.slug), log: (...t) => this.log('keeper', key, ...t) }); this.jobs.set(key, k); } return k.due({ state, now: Date.now(), block: c.height, live: c.awake }) ?? null; } catch (e) { this.tell('due ' + key, 'a keeper fell over', key, e?.name); return null; }
  }
  /** a folder of its own for every chain and app. A fork starts with a copy: it has to finish what was begun before it left */
  keeperDir(c, slug) {
    const at = (chain) => join(this.own, 'keepers', chain, slug), dir = at(c.slug); if (existsSync(dir)) return dir; mkdirSync(join(this.own, 'keepers', c.slug), { recursive: true, mode: 0o700 });
    for (let p = c.s.parent; p; p = this.chain(p.slug)?.s.parent) if (existsSync(at(p.slug))) { const t = join(this.own, 'keepers', c.slug, `.new-${slug}`); rmSync(t, { recursive: true, force: true }); cpSync(at(p.slug), t, { recursive: true }); renameSync(t, dir); return dir; }
    mkdirSync(dir, { mode: 0o700 }); return dir;
  }
  keep(c, a) {
    const card = c.cards.get(a.id), key = `keep ${c.slug} ${a.id}`; if ((!card.keeper && a.slug !== BALLOT) || a.paused || this.d.stop[a.id] || this.busy.has(key)) return;
    const data = this.next(c, a, card, c.state(a)); if (!data) return; this.busy.add(key); c.together([ownTx(c, this.holders, placeOf(a.id), data)]).then(() => this.said.delete(key), (e) => this.tell(key, 'a keeper was refused', c.slug, a.slug, e.message)).finally(() => this.busy.delete(key));
  }
  /** apps that have to stand still are paused in a block, on every chain that has them */
  brake(c) {
    for (const a of c.added) { const key = `pause ${c.slug} ${a.id}`; if (!this.d.stop[a.id] || a.paused || this.busy.has(key)) continue; this.busy.add(key); this.setPause(c, a, true).then((n) => this.log('an app is paused', c.slug, a.slug, n), (e) => this.tell(key, 'an app was not paused', c.slug, a.slug, e.message)).finally(() => this.busy.delete(key)); }
  }
  async setPause(c, a, on) { return (await c.together([ownTx(c, this.holders, APPS, pauseData(a.id, on))]))[0]; }
  /** the engine fell over on this app: nobody gets in any more, and the next block says so */
  stop(id, why) { this.d.stop[id] = why; for (const b of this.d.apps) if (b.id === id) b.paused = true; try { this.save(); } catch (e) { this.log('could not save the apps', e.message); } }

  // ---- Fork's hand: files in .fork/orders, written by chain/tools/build.mjs
  reply(id, a) { save(this.orders, `${id}.done`, JSON.stringify(a)); rmSync(join(this.orders, `${id}.doing`), { force: true }); }
  async work() {
    if (this.working) return; this.working = true;
    try { for (const n of readdirSync(this.orders).sort()) { const m = n.match(/^([0-9a-f-]{8,40})\.json$/); if (!m) continue; const f = join(this.orders, `${m[1]}.doing`); renameSync(join(this.orders, n), f); let a; try { a = { ok: await this.order(JSON.parse(readFileSync(f, 'utf8'))) }; } catch (e) { a = { error: String(e?.message ?? e) }; } this.reply(m[1], a); }
      // orders that came with the upload: each one once in the life of this server, one after the other, `after` seconds after the start
      for (const o of this.plan) { if (this.d.did?.[o.id]) continue; if (Date.now() - this.began < (o.after ?? 0) * 1000) break; let a = 'done'; try { await this.order(o.do); } catch (e) { a = String(e?.message ?? e); } (this.d.did ??= {})[o.id] = a; this.save(); this.log('an order from the upload', o.id, o.do.join(' '), a); } } catch (e) { this.tell('orders', 'the orders cannot be read', e.message); } finally { this.working = false; }
  }
  async order([what, name, more]) {
    const slug = [...this.on][0], c = this.chain(slug), app = () => { const b = this.d.apps.find((x) => x.slug === name); if (!b) throw new Error(`There is no app called ${name}. Put it up to try first.`); return b; }, idea = (state, extra) => { const i = this.oneIdea(name); Object.assign(i, { state, ...extra }); this.save(); return i; };
    if (what === 'copy-own') { const to = join(this.own, `copy-${Date.now()}`); mkdirSync(to, { mode: 0o700 }); for (const n of readdirSync(this.own)) if (!n.startsWith('copy-') && n !== 'orders') cpSync(join(this.own, n), join(to, n), { recursive: true }); return to; }
    if (what === 'ideas') return this.d.ideas; if (what === 'show') return this.list().apps.map((b) => ({ ...b, stop: this.d.stop[b.id] })); if (what === 'reports') return this.d.reports;
    if (what === 'open-idea') return idea('open'); if (what === 'no-idea') return idea('no'); if (what === 'build-idea') return idea('building', { app: String(more ?? '') });
    if (!c) throw new Error(`The chain ${slug} is not served right now.`);
    if (what === 'try') return this.take(name, slug);
    if (what === 'put-in') { const b = this.d.apps.find((x) => x.slug === name) ?? this.take(name, slug); if (b.paused) throw new Error('This app is paused.'); if (b.state === 'vote') throw new Error('This app is in a vote right now.'); const block = await this.putIn(c, b, b.state === 'won' ? b.poll.n : 0); return { ...b, block }; }
    if (what === 'vote') {
      const b = app(), hours = Number(more ?? HOURS); if (!(hours > 0 && hours <= 24 * 30)) throw new Error('How many hours? More than 0, at most 720.'); if (b.state !== 'try' && b.state !== 'lost') throw new Error(`This app is in the state "${b.state}".`); if (b.paused) throw new Error('This app is paused.');
      const k = this.ballot(c); if (!k || k.paused) throw new Error('The ballot is not on the chain yet: put-in ballot.'); await c.together([ownTx(c, this.holders, placeOf(k.id), openData(b.id, Math.ceil(Date.now() / 1000 + hours * 3600)))]); this.follow(c); return b;
    }
    if (what === 'pause' || what === 'go-on') {
      const b = app(), on = what === 'pause'; if (on) this.stop(b.id, 'by hand'); else { delete this.d.stop[b.id]; b.paused = false; if (b.state === 'won') b.at = Math.max(b.at, Date.now()); this.save(); }
      for (const x of this.chains()) { const a = x.added.find((y) => y.id === b.id); if (a && a.paused !== on && !this.busy.has(`pause ${x.slug} ${a.id}`)) await this.setPause(x, a, on); } this.follow(c); return b;
    }
    if (what === 'take-back') { // a quiz day with a wrong question: it counts for nobody
      const b = app(), n = Number(more); if (b.state !== 'live' || !c.cards.get(b.id)?.keeper) throw new Error('Only a live app that Fork is the keeper of has days to take back.'); if (!(Number.isInteger(n) && n > 0 && n < 65536)) throw new Error('Which day? The number of the question.');
      const o = Buffer.from([4, 0, 0]); o.writeUInt16LE(n, 1); const [block] = await c.together([ownTx(c, this.holders, placeOf(b.id), o)]); return { block };
    }
    throw new Error('I do not know this order.');
  }
  /** takes the files of an app and puts it up to try. From now on exactly these files are the app, whatever is in builds/out later */
  take(name, chain) {
    const a = readApp(this.out, name), old = this.d.apps.find((b) => b.slug === name); if (old && old.state !== 'try' && old.state !== 'lost') throw new Error(`An app called ${name} is in the state "${old.state}". A new version needs a name of its own.`);
    if (a.card.keeper && !Object.hasOwn(this.keepers, a.card.keeper)) throw new Error(`There is no keeper called ${a.card.keeper}.`); const why = this.look(a.files[0]); if (why) throw new Error(`The engine does not take this program. ${why}`); if (old?.id === a.id) return old;
    for (const f of a.files) this.files.put(f); const i = this.d.ideas.find((x) => x.app === name && x.state === 'building'), b = this.record(a, chain); b.times = { ...a.times, ...(i && { idea: i.at }), try: Date.now() }; b.paused = !!this.d.stop[b.id];
    this.d.apps = [...this.d.apps.filter((x) => x !== old), b]; this.save(); return b;
  }
}
