// Fork This: a post on X becomes its own chain, and block 1 carries the fingerprint of the post.
import { randomBytes } from 'node:crypto'; import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'; import { join } from 'node:path';
import { b58, sha, signed, unb58 } from './bytes.mjs'; import { APPS, addData, ownTx } from './builds.mjs'; import { save } from './files.mjs'; import { Limit, RESERVED, Say, fold, plainText, posing, rude } from './rules.mjs'; import { breath } from './store.mjs';
const HOUR = 3600000, DAY = 864e5, PAGE = 30, MOST_CARD = 16384, ASKS = 500, /** a post is looked at again after this long, and once more an hour after it was missing */ AGAIN = 10 * HOUR;
/** the number of the post in a link to X, '' = this is not one */
export const postIdOf = (v) => (typeof v === 'string' && v.length <= 300 && v.trim().match(/^(?:https?:\/\/)?(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\/(?:i\/(?:web\/)?status|[A-Za-z0-9_]{1,20}\/status(?:es)?)\/(\d{1,20})(?:[/?#].*)?$/i)?.[1]) || '';
export const NOT_BY = 'Made from a public post. The author has nothing to do with it.';
/** a post that was only unclear can be asked about again: by then we may see its picture. Every other no stays */
const LATER = 10 * 60e3;
const NO = new Say('This post can’t become a chain.', 451), wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the look of a chain
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (c) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const light = (h) => { const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, mix = (a, b, k) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k)), far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
/** bright enough to read on our dark page (#1C1C1B), and two that nobody mixes up */
export function tune([a, b]) { const up = (c) => { for (let k = 0; k < 1; k += 0.05) { const m = mix(c, '#ffffff', k); if ((light(m) + 0.05) / (light('#1c1c1b') + 0.05) >= 4.6) return m; } return '#f6f1e3'; }; let x = up(a.toLowerCase()), y = up(b.toLowerCase()); if (far(x, y) < 90) y = far(x, '#f6f1e3') >= 90 ? '#f6f1e3' : '#7fa8d9'; return [x, y]; }
/** the picture of the wall, 64 x 64: two hills in the two colors under a moon, always the same for the same post */
export function art(id, [a, b]) {
  const h = sha('fork this ', id), p = ['#121211', '#1c1c1b', '#292927', mix(a, '#121211', 0.62), a, mix(b, '#121211', 0.62), b, '#f6f1e3'], n = (i) => h[i] / 255, mx = 18 + Math.round(n(0) * 28), my = 13 + Math.round(n(1) * 7), r = 7 + Math.round(n(2) * 4), cut = 26 + n(3) * 12, hill = (x, o) => 32 + n(o) * 8 + 6 * Math.sin(x / (7 + n(o + 1) * 5) + n(o + 2) * 6) + 2.5 * Math.sin(x / 3.1 + n(o + 3) * 6); let s = '';
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const left = x < cut + (y - 32) * 0.45 + 2 * Math.sin(y / 5), top = left ? hill(x, 4) : hill(x + 9, 8), moon = (x - mx) ** 2 + (y - my) ** 2 <= r * r; s += (y > top ? ((y - Math.floor(top)) % 3 === 1 ? (left ? 4 : 6) : left ? 3 : 5) : moon ? 7 : y % 4 === 3 && y > 6 ? 2 : y < 20 ? 0 : 1).toString(16); }
  return p.join('') + ':' + s;
}

export class Tweets {
  /** app: tug of war, as readApp gives it. create(o): starts a chain, answers { chain, first }. taken(slug), chain(slug): as visitors see it, all(slug): also a hidden one, chains(). hidden: the set of slugs nobody sees */
  constructor({ dir, files, app, holders, x, think, spend, create, taken, chain, all, chains, hidden, owners = [], limits, bot = '', log = () => {} }) {
    Object.assign(this, { dir, files, app, holders, x, think, spend, create, taken, chain, all, chains, hidden, owners: new Set(owners), most: limits, bot, log });
    mkdirSync(dir, { recursive: true }); this.rows = new Map(); this.bySlug = new Map(); this.byAnswer = new Map(); this.byTalk = new Map(); this.making = new Map(); /** names of chains that are just being started */ this.names = new Set(); this.person = new Limit(limits.person, DAY); this.askers = new Limit(5, DAY); this.passes = new Map(); this.busy = 0; this.queue = []; this.stopped = false;
    for (const f of app.files) files.put(f);
    for (const n of readdirSync(dir)) if (n.startsWith('.new-')) rmSync(join(dir, n)); else if (/^\d{1,20}\.json$/.test(n)) try { this.learn(JSON.parse(readFileSync(join(dir, n), 'utf8'))); } catch (e) { log('post cannot be read', n, e.message); }
    this.asks = this.file('asks.json', []); for (const s of this.file('hidden.json', [])) hidden.add(s); this.hides = new Set(this.file('hidden.json', []));
  }
  file(name, empty) { try { return JSON.parse(readFileSync(join(this.dir, name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') this.log(name, 'cannot be read', e.message); return empty; } }
  learn(r) { this.top = null; this.rows.set(r.id, r); if (!r.slug) return; this.bySlug.set(r.slug, r); if (r.answer) this.byAnswer.set(r.answer, r); if (r.wiped) this.files.gone.set(r.card, this.stub(r)); }
  keep(r) { save(this.dir, `${r.id}.json`, JSON.stringify(r)); this.learn(r); return r; }
  /** what is left of the card when the post is gone */
  stub(r) { return { ...(r.rest ?? this.app.card), idea: '', about: '', sides: r.sides, colors: r.colors, gone: true }; }
  /** a chain that is on the disk, but its row was not written any more: the power went out in the middle */
  adopt() { for (const c of this.chains()) { const a = c.added[0], card = a && c.cards.get(a.id); if (c.s.parent || !card?.tweet || this.rows.get(card.tweet.id)?.slug) continue; this.keep({ id: card.tweet.id, slug: c.slug, at: c.s.born, via: 'site', card: a.card, sides: card.sides, colors: card.colors, writer: '', answer: '', wiped: 0, looked: 0 }); this.log('found the chain of a post again', c.slug); } }
  has(slug) { return this.bySlug.has(slug); }
  /** the row of the post on this chain, also when it is a fork of the first one */
  rowOf(slug) { const r = this.bySlug.get(slug); if (r) return r; const c = this.all(slug), a = c?.added[0]; return a ? [...this.bySlug.values()].find((x) => x.card === a.card) ?? null : null; }
  get count() { return this.bySlug.size; }
  today() { const from = Math.floor(Date.now() / DAY) * DAY; let n = 0; for (const r of this.bySlug.values()) if (r.at >= from) n++; return n + this.making.size; }

  /** the post of a chain, also of a fork of it. null = this chain has none */
  of(c) { const a = c.added[0], card = a && c.cards.get(a.id); if (!card?.sides) return null; const rest = { sides: card.sides, colors: card.colors, card: a.card, block: a.block }; return card.gone ? { gone: true, ...rest } : card.tweet ? { ...card.tweet, gone: false, ...rest } : null; }
  show(c, r) { const i = c.info(); return { slug: c.slug, name: i.name, ticker: i.ticker, at: r.at, people: i.people, height: i.height, coin: i.coin?.mint ?? '', tweet: this.of(c) }; }
  /** the first page is asked for all the time, so it is worked out once in 2 seconds */
  first(n = PAGE) { const t = Date.now(); if (!this.top || t - this.top.at > 2000) this.top = { at: t, page: this.wall(Infinity) }; const p = this.top.page; return n >= PAGE ? p : { ...p, list: p.list.slice(0, n) }; }
  wall(before) { const l = [...this.bySlug.values()].filter((r) => r.at < before && !r.wiped && !this.hidden.has(r.slug) && this.chain(r.slug)).sort((a, b) => b.at - a.at), page = l.slice(0, PAGE); return { bot: this.bot && this.x.ready() ? this.bot : '', total: [...this.bySlug.values()].filter((r) => !r.wiped && !this.hidden.has(r.slug)).length, list: page.map((r) => this.show(this.chain(r.slug), r)), next: l.length > PAGE ? page.at(-1).at : 0 }; }

  /** the chain of a post: the one that is there, or a new one */
  async make(id, { via, who, writer = '' }) {
    const there = () => { const r = this.rows.get(id); if (!r || (r.no === 'unclear' && Date.now() - r.at > LATER)) return null; if (!r.slug || r.wiped || this.hidden.has(r.slug)) throw NO; const c = this.chain(r.slug); if (!c) throw new Say('The chain of this post is not served right now. Try again in a minute.', 503); return { slug: r.slug, name: c.s.name, height: c.height, fresh: false }; };
    const old = there(); if (old) return old; if (this.making.has(id)) { const a = await this.making.get(id); return { ...a, fresh: false }; }
    if (!this.think.ready()) throw new Say('New posts can’t be forked right now. Try again later.', 503);
    if (this.count + this.making.size >= this.most.all) throw new Say('All places for forked posts are taken.', 429); if (this.today() >= this.most.day || this.spend.left() <= 0) throw new Say('That is all for today. Try again tomorrow.', 429);
    if (!this.person.hit(who)) throw new Say(`You can fork ${this.most.person} posts a day. Try again tomorrow.`, 429);
    const p = this.place(() => this.begin(id, via, writer)).catch((e) => { /* our own fault does not count */ if (!(e instanceof Say) || e.code >= 500) { const l = this.person.m.get(who); if (l) l.n--; } throw e; }).finally(() => this.making.delete(id)); this.making.set(id, p); return p;
  }
  /** at most so many at the same time ask X and Claude */
  async place(f) { if (this.busy >= this.most.at) await new Promise((r) => this.queue.push(r)); else this.busy++; try { return await f(); } finally { const next = this.queue.shift(); if (next) next(); else this.busy--; } }
  async begin(id, via, writer) {
    let post; try { post = await this.x.post(id); } catch (e) { if (e?.name === 'Gone' || e?.constructor?.name === 'Gone') throw new Say('This post is not there, or it is private.', 410); throw e; }
    if (rude(post.text) || rude(post.author)) return this.refuse(id, 'hate');
    // somebody's own tag for our bot: there is nothing in it to make a chain from
    if (/^fork\s*this[^\p{L}\p{N}]*$/iu.test(post.text.replace(/@\w+/g, ' ').trim())) return this.refuse(id, 'unclear');
    let idea; for (let i = 0; ; i++) { idea = await this.think.look(post); if (!idea.ok) return this.refuse(id, idea.why); const words = [idea.name, idea.ticker, ...idea.sides, idea.about]; if (words.some(rude)) return this.refuse(id, 'hate'); if (![idea.name, idea.ticker].some(posing)) break; if (i) throw new Say('No good name came up for this post. Try again.', 503); }
    if (this.stopped) throw new Say('The server is starting again. Try once more in a moment.', 503);
    /* unseen is only for the one who judges */ const { unseen, ...own } = post, sides = idea.sides, colors = tune(idea.colors), { card: base, program } = this.app; let card;
    for (let text = own.text, cut = own.cut; ; ) { card = Buffer.from(JSON.stringify({ ...base, idea: '', about: idea.about, says: { 1: `pulled for ${sides[0]}`, 2: `pulled for ${sides[1]}` }, sides, colors, tweet: { ...own, text, cut } })); if (card.length <= MOST_CARD) break; text = [...text].slice(0, Math.floor([...text].length * 0.85)).join('').trimEnd(); cut = true; }
    await breath(); const print = this.files.put(card), slug = this.slug(idea.name); this.names.add(slug); let made; try { made = await this.create({ slug, name: idea.name, ticker: idea.ticker, message: '', about: idea.about, blockTime: 1, free: 40, pic: art(id, colors), links: {}, by: b58(this.holders.key), parent: null, first: (c) => [ownTx(c, this.holders, APPS, addData({ program, card: print, size: base.size, vote: 0, name: base.name, by: base.by }))] }); } finally { this.names.delete(slug); }
    const { chain, first } = made; try { await first; } catch (e) { this.hide(slug, true); this.log('BLOCK 1 WAS REFUSED, the chain is hidden', slug, e.message); throw new Say('This did not work. Try again in a minute.', 500); }
    await breath(); const now = Date.now(); this.keep({ id, slug, at: now, via, card: print, sides, colors, writer, answer: '', wiped: 0, looked: now }); if (!chain.live.size) chain.stop(); this.log('a post became a chain', slug, via); return { slug, name: idea.name, fresh: true };
  }
  /** the answer is kept, so the same post never costs twice */
  refuse(id, why) { this.keep({ id, slug: '', no: String(why).slice(0, 20), at: Date.now() }); throw NO; }
  slug(name) { const s = fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20).replace(/-+$/, '') || 'post', ok = (t) => t.length >= 2 && !RESERVED.has(t) && !this.names.has(t) && !this.taken(t); if (ok(s)) return s; for (let i = 2; i < 1000; i++) { const t = `${s.slice(0, 19 - String(i).length).replace(/-+$/, '')}-${i}`; if (ok(t)) return t; } return 'post-' + randomBytes(6).toString('hex'); }
  /** the bot answered with this post of ours, in this conversation */
  async answered(id, answer, talk = '') { await breath(); const r = this.rows.get(id); if (r?.slug && !r.answer) this.keep({ ...r, answer }); if (r && talk) this.byTalk.set(talk, r); }
  row(id) { const r = this.rows.get(id) ?? this.byAnswer.get(id) ?? this.byTalk.get(id); return r?.slug ? r : null; }

  // ---- taking things away
  /** only the post goes, for good. The chain, its coin and its game go on */
  wipe(id, why) {
    const r = this.rows.get(id); if (!r?.slug || r.wiped) return; let rest = this.app.card; try { rest = JSON.parse(this.files.get(r.card).toString('utf8')); delete rest.tweet; } catch { /* the card is not there any more */ }
    const s = this.stub(this.keep({ ...r, rest, wiped: Date.now(), why: String(why).slice(0, 80) })); this.files.drop(r.card); for (const c of this.chains()) for (const a of c.added) if (a.card === r.card) c.cards.set(a.id, s); this.chain(r.slug)?.say({ about: '' }); this.log('post removed', r.slug, why);
  }
  hide(slug, on) { this.top = null; if (on) { this.hidden.add(slug); this.hides.add(slug); } else { this.hidden.delete(slug); this.hides.delete(slug); } save(this.dir, 'hidden.json', JSON.stringify([...this.hides])); }
  ask(slug, o, who) { slug = this.rowOf(slug)?.slug; if (!slug) throw new Say('There is no such post here.', 404); if (this.askers.full(who)) throw new Say('You can ask 5 times a day. Try again tomorrow.', 429); const text = plainText(o ?? {}, 'text', 'The text', 500, true), from = plainText(o ?? {}, 'from', 'How to reach you', 100); this.askers.add(who); this.asks = [...this.asks, { slug, text, from, at: Date.now() }].slice(-ASKS); save(this.dir, 'asks.json', JSON.stringify(this.asks)); return { ok: true }; }
  /** X wants a post gone within a day when it is gone there. Every post is looked at again and again, for free */
  async rounds() {
    if (this.going) return; this.going = true; try {
      for (const r of [...this.bySlug.values()]) { if (this.stopped) return; if (r.wiped || Date.now() - r.looked < (r.missed ? HOUR : AGAIN)) continue; const t = await this.x.there(r.id).catch(() => null), q = this.rows.get(r.id); if (q.wiped || t === null) { await wait(300); continue; } if (t) this.keep({ ...q, looked: Date.now(), missed: 0 }); else if (q.missed) this.wipe(r.id, 'it is gone on X'); else this.keep({ ...q, looked: Date.now(), missed: 1 }); await wait(300); }
    } finally { this.going = false; }
  }

  // ---- a coin joins a chain that is already there
  /** the chain a coin with this slug would join. null = this is not the chain of a post */
  forCoin(slug) { if (!this.has(slug) || this.hidden.has(slug)) return null; const c = this.chain(slug); if (!c) return null; if (c.page.coin) throw new Say('Somebody was faster. This chain has its coin already.', 409); return c; }
  /** what stands on the coin is what stands on the chain, whoever launches it */
  coin(c, o) { return { ...o, name: c.s.name, ticker: c.s.ticker, about: NOT_BY, links: { website: `https://buildonfork.com/c/${c.slug}` } }; }

  // ---- the owner's page
  enter(o) { const { wallet, at, sig } = o ?? {}, no = () => { throw new Say('This wallet can’t open this page.', 403); }; if (typeof wallet !== 'string' || !this.owners.has(wallet) || typeof sig !== 'string' || sig.length > 100) no(); if (!Number.isInteger(at) || Math.abs(Date.now() - at) > 300000) throw new Say('The clock of this device is wrong, or this took too long. Try again.', 401); if (!signed({ signer: unb58(wallet), sig: Buffer.from(sig, 'base64'), message: Buffer.from(`fork: open the owner page ${at}`) })) no(); const pass = randomBytes(24).toString('hex'); for (const [k, t] of this.passes) if (t < Date.now()) this.passes.delete(k); this.passes.set(pass, Date.now() + HOUR); return { pass }; }
  open(o) { const p = o?.pass; if (typeof p !== 'string' || !((this.passes.get(p) ?? 0) > Date.now())) throw new Say('Sign in again.', 401); }
  look() { return { list: [...this.bySlug.values()].sort((a, b) => b.at - a.at).slice(0, 300).flatMap((r) => { const c = this.all(r.slug); return c ? [{ ...this.show(c, r), hidden: this.hidden.has(r.slug) }] : []; }), asks: this.asks, spend: this.spend.today(), bot: { on: this.x.ready(), handle: this.bot } }; }
  set({ slug, do: what }) { if (typeof slug !== 'string' || !/^[a-z0-9-]{2,20}$/.test(slug)) throw new Say('Which chain?'); if (what === 'hide' || what === 'show') { if (!this.taken(slug)) throw new Say('There is no such chain.', 404); this.hide(slug, what === 'hide'); } else if (what === 'wipe') { const r = this.bySlug.get(slug); if (!r) throw new Say('There is no such post here.', 404); this.wipe(r.id, 'the owner did it'); } else if (what === 'done') { this.asks = this.asks.filter((a) => a.slug !== slug); save(this.dir, 'asks.json', JSON.stringify(this.asks)); } else throw new Say('Do what?'); return { ok: true }; }
}
