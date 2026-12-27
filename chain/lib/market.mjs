// The prices of the coins that have a chain here. Everything is read from Solana itself: one question for all coins every few seconds, and trades from before that are filled in slowly.
import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { LAUNCHLAB, WSOL, pda, poolOf } from './coin.mjs'; import { CP, bytesOf, cpOf } from './tx.mjs'; import { b58, unb58 } from './bytes.mjs'; import { safe } from './store.mjs'; import { pairPool, readLevel } from './pair-kit.mjs';

const MIN = 60000, DAY = 864e5, COIN = 1e6, SOL = 1e9, wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** the two sides of Raydium's big SOL and USDC pool. Their relation is the price of SOL in dollars */
const SOLS = 'DQyrAcCrDXQ7NeoqGgDCZwBvWDcYmFCjSb9JtteuvPpz', USDS = 'HLmqeL62xR1QoZ1HKKbXRrdN1p3phKpxRMb2VVopvBBz', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
/** candles for each coin before the old ones are put together, and how many trades are asked for at most: all at first, after a pause */
const MANY = 6000, FIRST = 300, LATER = 60, /** lists of 1000 transactions. A busy pool has more than 100 of them in one night, most of them from bots */ PAGES = 500, LIST = 900;
const n = (b, at) => Number(b.readBigUInt64LE(at)), key = (b, at) => b58(b.subarray(at, at + 32)), round = (p) => Number(p.toPrecision(6));

/** what we need of a LaunchLab pool. vb and vq make the curve, sold: coins that left it */
export function readPool(b) { return { status: b[17], supply: n(b, 21), sell: n(b, 29), vb: n(b, 37), vq: n(b, 45), sold: n(b, 53), raised: n(b, 61), goal: n(b, 69), base: key(b, 269), creator: key(b, 333) }; }
/** SOL for one coin after so many base units were sold on the curve */
export const curve = (k, sold) => ((k.vq * k.vb) / (k.vb - sold) ** 2) * (COIN / SOL);
/** the coins and the SOL of the normal pool that belong to nobody yet as a fee: [first mint, second mint] */
const owed = (b) => [n(b, 341) + n(b, 357) + n(b, 397), n(b, 349) + n(b, 365) + n(b, 405)];
/** SOL for one coin right after this transaction, null = it did not touch the pool */
export function priceIn(k, t) {
  const m = t?.meta, keys = [...(t?.transaction?.message?.accountKeys ?? []), ...(m?.loadedAddresses?.writable ?? []), ...(m?.loadedAddresses?.readonly ?? [])]; if (!m || m.err) return null;
  const left = (v) => { const i = keys.indexOf(v), b = i < 0 ? null : m.postTokenBalances?.find((x) => x.accountIndex === i); return b ? Number(b.uiTokenAmount.amount) : null; };
  const [a, b] = [left(k.cp.sol), left(k.cp.coin)]; if (a && b) return ((a - (k.owed?.sol ?? 0)) / (b - (k.owed?.coin ?? 0))) * (COIN / SOL);
  const c = left(k.base), sold = k.supply - c; return c !== null && sold >= 0 && sold <= k.sell ? curve(k, sold) : null;
}
/** adds a price to the candle of its minute: [minute, high, low, last, second of the last, first, second of the first]. Times can come in any order */
export function put(l, t, price) {
  const p = round(price), m = Math.floor(t / MIN), s = Math.floor((t % MIN) / 1000); if (!(p > 0) || !Number.isFinite(p)) return; let i = 0, j = l.length; while (i < j) { const h = (i + j) >> 1; if (l[h][0] <= m) i = h + 1; else j = h; }
  const c = l[i - 1]; if (c?.[0] !== m) return void l.splice(i, 0, [m, p, p, p, s, p, s]); if (p > c[1]) c[1] = p; if (p < c[2]) c[2] = p; if (s >= c[4]) { c[3] = p; c[4] = s; } if (s < c[6]) { c[5] = p; c[6] = s; }
}
/** older candles are put together: 15 minutes each after 2 days, 4 hours after 30 days */
export function thin(l, now) {
  const out = []; for (const c of l) { const age = now - c[0] * MIN, w = age > 30 * DAY ? 240 : age > 2 * DAY ? 15 : 1, m = c[0] - (c[0] % w), o = out.at(-1); if (o && o[0] === m) { o[1] = Math.max(o[1], c[1]); o[2] = Math.min(o[2], c[2]); o[3] = c[3]; o[4] = c[4]; } else out.push([m, ...c.slice(1)]); } return out;
}
/** at most this many, evenly over the time, and in an order that shows the whole line early */
export function pick(l, most) {
  if (l.length > most) { const a = l[0][0], w = (l.at(-1)[0] - a) / most || 1, by = new Map(); for (const x of l) { const i = Math.min(most - 1, Math.floor((x[0] - a) / w)); /* the first one is the launch itself */ if (i || !by.size) by.set(i, x); } l = [...by.values()]; }
  const out = [], had = new Set(); for (let step = 64; step >= 1; step /= 2) for (let i = 0; i < l.length; i += step) if (!had.has(i)) { had.add(i); out.push(l[i]); } return out;
}

export class Market {
  /** coins: () => [{ slug, name, ticker, mint, wallet, born, pic }]. fast, slow, pace: ms between two looks while somebody watches, without anybody, and between two old trades */
  constructor({ dir, solana, coins, log = () => {}, fast = 4000, slow = 20000, pace = 4000 }) {
    Object.assign(this, { dir, solana, coins, log, fast, slow, pace }); this.all = new Map(); this.usd = 0; this.at = 0; this.seen = 0; this.told = false; this.off = false; this.made = { at: 0, list: null }; mkdirSync(dir, { recursive: true });
  }
  start() { void this.#looks(); void this.#fills(); }
  stop() { this.off = true; this.save(); }
  save() { for (const k of this.all.values()) if (k.dirty) try { const f = join(this.dir, `${k.mint}.json`); safe(f + '.new', JSON.stringify({ seen: k.seen, full: k.full, c: k.c })); renameSync(f + '.new', f); k.dirty = false; } catch (e) { this.log('prices cannot be written', k.mint, e.message); } }
  #open(x) {
    // a coin with a pair: its price is the one of its pair times what its own pool says. There are no trades from before we looked, because the chain starts right after the launch
    if (x.way) { let old = {}; try { old = JSON.parse(readFileSync(join(this.dir, `${x.mint}.json`), 'utf8')); } catch { /* the first time */ } return { ...x, low: x.way.levels.at(-1).low, pool: pairPool(x.mint, x.pair.mint).pool, grad: false, price: 0, raised: 0, goal: 0, supply: 1e15, creator: x.wallet, c: Array.isArray(old.c) ? old.c : [], seen: Number(old.seen) || 0, full: true, from: null, dirty: false, left: 0, rest: 0, job: null }; }
    const { pool, solFirst, mints } = cpOf(x.mint), v = (m) => pda([Buffer.from('pool_vault'), unb58(pool), unb58(m)], CP), [a, b] = mints.map(v); let old = {}; try { old = JSON.parse(readFileSync(join(this.dir, `${x.mint}.json`), 'utf8')); } catch { /* the first time */ }
    const seen = Number(old.seen) || 0; return { ...x, pool: poolOf(x.mint), cp: { pool, solFirst, sol: solFirst ? a : b, coin: solFirst ? b : a }, vb: 0, grad: false, price: 0, raised: 0, goal: 0, owed: null, c: Array.isArray(old.c) ? old.c : [], seen, full: !!old.full, /** where the filling starts, null = nothing is missing */ from: old.full ? (Date.now() - seen > 3 * MIN ? seen : null) : 0, dirty: false, /** the filling: what is left to ask, and when it may go on */ left: 0, rest: 0, job: null };
  }
  async #looks() { for (let saved = Date.now(); !this.off;) { try { await this.look(); this.told = false; } catch (e) { if (!this.told) this.log('prices', e.message); this.told = true; } if (Date.now() - saved > MIN) { saved = Date.now(); this.save(); } await wait([...this.all.values()].some((k) => k.grad && !k.price && k.vb && !k.asked && (k.asked = true)) ? 500 : Date.now() - this.seen < MIN ? this.fast : this.slow); } }
  /** one look at every coin */
  async look() {
    const now = this.coins(), here = new Set(now.map((x) => x.mint)); for (const m of this.all.keys()) if (!here.has(m)) this.all.delete(m); for (const x of now) { const k = this.all.get(x.mint); if (k) Object.assign(k, x); else this.all.set(x.mint, this.#open(x)); }
    if (!now.length) return;
    const depth = (k) => k.way?.levels.length ?? 0, list = [...this.all.values()].sort((a, b) => depth(a) - depth(b)), keys = [SOLS, USDS, ...list.flatMap((k) => [...(k.grad && k.vb ? [] : [k.pool]), ...(k.grad ? [k.cp.pool, k.cp.sol, k.cp.coin] : [])])], got = new Map();
    for (let i = 0; i < keys.length; i += 100) { const part = keys.slice(i, i + 100), a = await this.solana.ask('getMultipleAccounts', [part, { encoding: 'base64', commitment: 'confirmed' }]); if (!Array.isArray(a?.value) || a.value.length !== part.length) throw new Error('Solana gave an answer we cannot read'); part.forEach((p, j) => got.set(p, a.value[j])); }
    const t = Date.now(), s = bytesOf(got.get(SOLS)), u = bytesOf(got.get(USDS)); if (s?.length >= 72 && u?.length >= 72 && key(s, 0) === WSOL && key(u, 0) === USDC && n(s, 64) > 0) this.usd = Number((n(u, 64) / 1e6 / (n(s, 64) / SOL)).toFixed(2));
    for (const k of list) { const p = this.#read(k, got); if (!p) continue; k.seen = t; if (k.price !== p) { k.price = p; put(k.c, t, p); k.dirty = true; if (k.c.length > MANY) k.c = thin(k.c, t); } } this.at = t; this.made.at = 0;
  }
  #read(k, got) {
    if (k.way) { const up = this.all.get(k.pair.mint)?.price, a = got.get(k.pool); if (!up || !a) return 0; try { return round((Number(readLevel(k.pool, new Uint8Array(bytesOf(a)), k.mint, k.low).root) / 2 ** 64) ** 2 * up); } catch { return 0; } }
    const a = got.get(k.pool), b = a?.owner === LAUNCHLAB ? bytesOf(a) : null; if (b?.length >= 429) { const p = readPool(b); Object.assign(k, { supply: p.supply, sell: p.sell, vb: p.vb, vq: p.vq, base: p.base, creator: p.creator, raised: p.raised / SOL, goal: p.goal / SOL }); if (p.status === 2) k.grad = true; else return round(curve(k, p.sold)); }
    if (!k.grad) return 0; const c = got.get(k.cp.pool), d = c?.owner === CP ? bytesOf(c) : null, x = bytesOf(got.get(k.cp.sol)), y = bytesOf(got.get(k.cp.coin)); if (!(d?.length >= 413) || !(x?.length >= 72) || !(y?.length >= 72)) return 0;
    const [o0, o1] = owed(d); k.owed = k.cp.solFirst ? { sol: o0, coin: o1 } : { sol: o1, coin: o0 }; const sol = n(x, 64) - k.owed.sol, coin = n(y, 64) - k.owed.coin; return sol > 0 && coin > 0 ? round((sol / coin) * (COIN / SOL)) : 0;
  }

  // ---- trades from before we looked
  /** one question at a time. The coin with the least left to read goes first, so a new coin never waits for a long history */
  async #fills() {
    while (!this.off) {
      const k = [...this.all.values()].filter((x) => x.from !== null && x.vb && x.price && x.rest <= Date.now()).sort((x, y) => x.left - y.left)[0]; if (!k) { await wait(Math.min(this.pace, 1000)); continue; } let quick = false;
      try { k.job ??= this.fill(k); const step = await k.job.next(); if (step.done) k.job = null; else quick = step.value === LIST; } catch (e) { k.job = null; k.rest = Date.now() + this.pace * 8; this.log('old prices', k.slug, e.message); } await wait(quick ? Math.min(this.pace, LIST) : this.pace);
    }
  }
  /** stops after every question */
  async *fill(k) {
    const from = k.from, all = []; k.left = 0; for (const pool of k.grad ? [k.pool, k.cp.pool] : [k.pool]) for (let i = 0, no = 0, before; i < PAGES; i++) {
      let l; try { l = await this.solana.ask('getSignaturesForAddress', [pool, { limit: 1000, commitment: 'confirmed', ...(before && { before }) }]); if (!Array.isArray(l)) throw new Error('no list'); no = 0; } catch (e) { /* the same list again, a long history must not start over */ if (++no > 8) throw e; i--; k.rest = Date.now() + this.pace * no; yield LIST; continue; }
      // a part of every list is enough, but always its oldest one: that can be the launch
      const good = l.filter((x) => !x.err && x.blockTime && x.blockTime * 1000 >= from), each = Math.ceil(good.length / (i < 5 ? 300 : 60)); good.forEach((x, n) => { if (n % each === 0 || n === good.length - 1) all.push([x.blockTime * 1000, x.signature]); });
      before = l.at(-1)?.signature; if (l.length < 1000 || l.at(-1).blockTime * 1000 < from) break; if (i === PAGES - 1) this.log('old prices', k.slug, 'has more transactions than are looked at'); k.left += 10; yield LIST;
    }
    const list = pick(all.sort((x, y) => x[0] - y[0]), k.full ? LATER : FIRST), again = new Map(); k.left = list.length; yield;
    for (let i = 0; i < list.length; i++, k.left = list.length - i) {
      const [t, sig] = list[i], later = () => { const n = again.get(sig) ?? 0; again.set(sig, n + 1); if (n < 3) list.push(list[i]); }; let tx = null;
      try { tx = await this.solana.ask('getTransaction', [sig, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 1 }]); if (!tx) later(); } catch { later(); k.rest = Date.now() + this.pace * 4; } const p = tx && priceIn(k, tx); if (p) { put(k.c, t, p); k.dirty = true; } yield;
    }
    k.from = null; k.full = true; k.dirty = true;
  }

  // ---- what the site asks for
  /** the last price before a time, null = older than everything we know */
  #before(k, t) { let p = null; const m = t / MIN; for (const c of k.c) { if (c[0] > m) break; p = c[3]; } return p; }
  #sum(k) {
    const now = Date.now(), old = this.#before(k, now - DAY), base = old ?? (k.way ? k.pair.first : k.full ? curve(k, 0) : null), a = Math.max(now - DAY, old === null ? (k.c[0]?.[0] ?? 0) * MIN : 0), line = []; for (let i = 0, j = 0, p = base ?? k.c[0]?.[3] ?? k.price; i < 40; i++) { const t = a + ((now - a) * i) / 39; while (j < k.c.length && k.c[j][0] * MIN <= t) p = k.c[j++][3]; line.push(p); } line[39] = k.price;
    return { slug: k.slug, name: k.name, ticker: k.ticker, mint: k.mint, pic: k.pic, born: k.born, wallet: k.wallet || k.creator, price: k.price, supply: k.supply / COIN, cap: k.price * (k.supply / COIN), graduated: k.grad, raised: k.raised, goal: k.goal, /** the coin it is paired with, null = SOL */ pair: k.pair ? { slug: k.pair.slug, mint: k.pair.mint, name: k.pair.name, ticker: k.pair.ticker } : null, ...(k.way && { way: k.way }), /** against the price a day ago, or at the launch when it is younger. null = not known yet */ change: base ? k.price / base - 1 : null, day: old !== null, line };
  }
  list() { this.seen = Date.now(); if (!this.made.list || Date.now() - this.made.at > 1500) this.made = { at: Date.now(), list: { at: this.at, usd: this.usd, coins: [...this.all.values()].filter((k) => k.price).map((k) => this.#sum(k)) } }; return this.made.list; }
  /** one coin with its candles from this minute on. filling: older ones are still being read */
  one(mint, from = 0) { this.seen = Date.now(); const k = this.all.get(mint); return k?.price ? { at: this.at, usd: this.usd, coin: this.#sum(k), filling: k.from !== null, candles: k.c.filter((c) => c[0] >= from) } : null; }
}
