// Hard forks: a coin launched here is split into two. Announce, count the holders for 24 hours, wait for the launch, write the shares, start the chain.
import { createHmac, createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto'; import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'; import { join } from 'node:path';
import { b58, sha, signed, unb58 } from './bytes.mjs'; import { TOKENS } from './burn.mjs'; import { address, coinFace, onCurve, poolOf, rightPool } from './coin.mjs'; import { address as walletKey, fits, keep } from './holders.mjs'; import { Say, fold, pace, startWords } from './rules.mjs'; import { safe } from './store.mjs';
import { CP, LOCKED, UNLOCK, budget, bytesOf, cost, cpOf, feeVaultOf, feesIx, message, pack, recordOf, shareIx, transfer } from './tx.mjs';
const DAY = 864e5, MOST = 500, AT_ONCE = 8, PER_TX = 10, UNITS = 400_000, MAX_COUNTING = 20, WATCH = 15 * 60000, EARLY = 5 * 60000, /** a launch that was signed late can still arrive for so long */ LATE = 180000, SUPPLY = 10n ** 15n, /** a wallet on Solana holds nothing or at least this */ LEAST = 890_880n, KIND = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
/** the burn address and the zero address */
const NOBODY = new Set(['1nc1nerator11111111111111111111111111111111', '1'.repeat(32)]), GOING = new Set(['count', 'ready', 'write']);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), silent = () => new Say('Solana does not answer right now. Try again in a minute.', 503);
/** the exact text the wallet signs, with name and ticker the way they were sent */
export const splitWords = (x) => `buildonfork.com hard fork\n\nThis is only a signature. It moves nothing and costs nothing.\n\nOld coin: ${x.from}\nNew coin: ${x.name} $${x.ticker}\nWallet: ${x.wallet}\nBrowser key: ${x.by}\nTime: ${new Date(x.at).toISOString()}`;
/** the same name, whatever the case, the spaces and the signs? Also with letters that only look alike */
const bare = (t) => t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || t.replace(/\s/g, ''), twin = (a, b) => bare(a) === bare(b) || bare(fold(a)) === bare(fold(b));
/** owner -> amount out of the 40 bytes of every token account. Throws when the answer is not a list of accounts */
export function readHolders(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Solana showed no accounts'); const out = new Map();
  for (const a of list) { const d = bytesOf(a?.account); if (d?.length !== 40) throw new Error('an account is not in the right shape'); const n = d.readBigUInt64LE(32); if (n) { const k = b58(d.subarray(0, 32)); out.set(k, (out.get(k) ?? 0n) + n); } } return out;
}
/** the biggest averages and what each gets, rounded down: [[wallet, average, share], …] */
export function shares(sums, good) {
  if (!good) return []; const l = [...sums].map(([k, n]) => [k, n / BigInt(good)]).filter(([, n]) => n > 0n).sort((a, b) => (a[1] === b[1] ? (a[0] < b[0] ? -1 : 1) : a[1] > b[1] ? -1 : 1)).slice(0, MOST), all = l.reduce((n, [, a]) => n + a, 0n);
  return l.map(([k, a]) => [k, a, (LOCKED * a) / all]).filter(([, , s]) => s > 0n);
}
/** the newest block of a chain that is not younger than this moment, null = none */
export function blockAt(c, at) { let i = 0, j = c.file.at.length; while (i < j) { const k = (i + j) >> 1; if (Number(c.file.read(c.file.at[k] + 12, c.file.at[k] + 20).readBigInt64LE(0)) <= at) i = k + 1; else j = k; } return i ? c.first + i - 1 : null; }

export class Splits {
  #secret; #person = new Map();
  /** chain(slug): a served chain. start(o): starts one. room(slug): throws when no chain can start with this name. up(): are the chains there? times in ms */
  constructor({ dir, own, solana, coins, hidden, chain, start, room, up, times = {}, log = () => {} }) {
    Object.assign(this, { dir, solana, coins, hidden, chain, start, room, up, log }); this.t = { wait: DAY, every: 300000, week: 7 * DAY, leave: 2 * DAY, ...times }; this.total = Math.max(1, Math.round(this.t.wait / this.t.every)); this.pause = Math.min(1000, Math.max(20, this.t.every / 10)); this.late = Math.min(LATE, this.t.leave);
    mkdirSync(own, { recursive: true, mode: 0o700 }); this.#secret = keep(own, 'split'); mkdirSync(dir, { recursive: true }); /** id -> { s: what is in the file, and what only the memory knows } */ this.all = new Map(); /** is there a key for this address? */ this.curve = new Map();
    for (const n of readdirSync(dir)) if (n.startsWith('.new-')) rmSync(join(dir, n)); else if (/^[0-9a-f]{16}\.json$/.test(n)) {
      let x; try { const s = JSON.parse(readFileSync(join(dir, n), 'utf8')); if (`${s.id}.json` !== n) throw new Error('another hard fork is in the file'); x = this.fresh(s); if (s.state === 'count') this.sums(x); if (s.block) x.list = JSON.parse(readFileSync(join(dir, `${s.id}.list.json`), 'utf8')).holders; } catch (e) { log('hard fork cannot be read', n, e.message); continue; }
      // the shares can only be written with the same key
      if (this.#key(x.s.id).at !== x.s.creator) throw new Error('The file .fork/split is not the one the hard forks were made with. Put back a copy of it.'); this.all.set(x.s.id, x);
    }
    coins.split = (slug) => [...this.all.values()].find((x) => x.s.slug === slug && this.holds(x))?.s.id ?? '';
  }
  fresh(s) { return { s, sums: null, good: 0, next: 0, plan: null, list: null, rank: null, busy: new Set(), rest: {}, fails: {}, /** until when the pool is looked for every second */ watch: s.tries.length ? Date.now() + WATCH : 0, /** the last good look for it */ seen: 0, looked: false }; }
  /** the key that may hand out the shares, one for each hard fork */
  #key(id) { let k = this.#person.get(id); if (!k) { const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), createHmac('sha256', this.#secret).update(id).digest()]), format: 'der', type: 'pkcs8' }); k = { key, at: b58(createPublicKey(key).export({ type: 'spki', format: 'der' }).subarray(12)) }; this.#person.set(id, k); } return k; }
  write(name, data) { const t = join(this.dir, `.new-${name}`); safe(t, data); renameSync(t, join(this.dir, name)); }
  save(x) { this.write(`${x.s.id}.json`, JSON.stringify(x.s)); }
  saveSums(x) { this.write(`${x.s.id}.sums.json`, JSON.stringify({ good: x.good, next: x.next, sums: Object.fromEntries([...x.sums].map(([k, n]) => [k, String(n)])) })); }
  sums(x) { if (!x.sums) { const o = JSON.parse(readFileSync(join(this.dir, `${x.s.id}.sums.json`), 'utf8')); x.sums = new Map(Object.entries(o.sums).map(([k, n]) => [k, BigInt(n)])); x.good = o.good; x.next = o.next; } return x.sums; }
  /** its name is taken and its place is kept, but there is no chain yet */
  holds(x) { return GOING.has(x.s.state) && !(x.s.mint && this.coins.chain.has(x.s.mint)); }
  held() { let n = 0; for (const x of this.all.values()) n += this.holds(x); return n; }
  seen(x) { return !this.hidden.has(x.s.slug) && !this.hidden.has(x.s.from.slug); }
  one(id) { const x = this.all.get(id); if (!x || !this.seen(x)) throw new Say('There is no such hard fork.', 404); return x; }
  written(x) { return x.s.marks.split('1').length - 1; }
  show(x) {
    const { id, from, name, ticker, slug, about, links, wallet, by, state, why, announced, at, until, block, list, message, mint, pool, creator, sig, counts, holders } = x.s;
    return { id, from, name, ticker, slug, about, links, image: `/split/${id}/image`, wallet, by, state, ...(why && { why }), announced, at, until, counts: counts ?? { good: x.good, missed: x.next - x.good }, holders: x.list?.length ?? holders ?? x.sums?.size ?? 0, ...(block && { block, list, message }), ...(mint && { mint, pool, creator, ...(sig && { sig }), written: this.written(x) }) };
  }
  list() { return [...this.all.values()].filter((x) => this.seen(x)).sort((a, b) => b.s.announced - a.s.announced).slice(0, 100).map((x) => this.show(x)); }
  /** all hard forks of a coin, the newest first */
  of(slug) { return [...this.all.values()].filter((x) => x.s.from.slug === slug).sort((a, b) => b.s.announced - a.s.announced); }
  /** what the info of a chain says about it. A new coin that is split again says both */
  tag(c) { const from = c.page.split, x = this.of(c.slug).find((y) => GOING.has(y.s.state) && this.seen(y)), now = x && { id: x.s.id, state: x.s.state, at: x.s.at }; return from ? { ...from, ...(now && { now }) } : now ?? null; }
  /** can somebody announce one for this coin? now: the newest one, in any state */
  can(c) {
    const mine = this.of(c.slug), newest = mine.find((x) => this.seen(x)), now = newest ? this.show(newest) : null, last = mine.find((x) => x.s.state !== 'off'), no = (why, next) => ({ can: false, why, ...(next && { next }), now });
    if (!c.page.coin) return no('Only a coin that was launched on Fork can be split.'); const next = last ? last.s.announced + this.t.week : 0;
    if (last && GOING.has(last.s.state)) return no('A hard fork of this coin is already going on.', next); if (next > Date.now()) return no('A coin can be split once a week.', next);
    if ([...this.all.values()].filter((x) => x.s.state === 'count').length >= MAX_COUNTING) return no('Many coins are being split right now. Try again tomorrow.'); return { can: true, now };
  }
  announce(c, o) {
    const { f, pic, type } = coinFace(o), p = pace(o), wallet = address(o.wallet, 'The wallet address'), by = address(o.by, 'The address of the starter'), now = Date.now(), k = walletKey(wallet); if (!k) throw new Say('The wallet address is not right.');
    if (!Number.isSafeInteger(o.at) || Math.abs(now - o.at) > EARLY) throw new Say('The clock of this device is wrong, or this took too long. Try again.'); if (!fits(k, splitWords({ from: c.slug, name: o.name, ticker: o.ticker, wallet, by, at: o.at }), o.sig)) throw new Say('The signature of the wallet does not fit. Try again.');
    const may = this.can(c); if (!may.can) throw new Say(may.why, !c.page.coin ? 403 : may.next ? 409 : 503); if (twin(f.name, c.s.name) || twin(f.ticker, c.s.ticker)) throw new Say('The new coin needs another name and another ticker than the old one.'); if (c.height < c.first) throw new Say('The chain of this coin has no block yet. Try again in a moment.', 503);
    this.room(f.slug); this.coins.free(f.slug); const id = randomBytes(8).toString('hex');
    const s = { id, from: { slug: c.slug, name: c.s.name, ticker: c.s.ticker, mint: c.page.coin.mint }, name: f.name, ticker: f.ticker, slug: f.slug, about: f.about, links: f.links, type, ...p, wallet, by, creator: this.#key(id).at, state: 'count', announced: now, at: now + this.t.wait, until: now + this.t.wait + this.t.leave, /** every coin the starter prepared */ tries: [], /** one sign for each holder on the list: is the share written? */ marks: '' };
    const x = this.fresh(s); x.sums = new Map(); this.write(`${id}.${type}`, pic); this.saveSums(x); this.save(x); this.all.set(id, x); this.log('hard fork announced', id, c.slug, '->', s.slug); return this.show(x);
  }
  image(x) { return [readFileSync(join(this.dir, `${x.s.id}.${x.s.type}`)), { 'cache-control': 'public, max-age=60', 'content-type': KIND[x.s.type], 'content-security-policy': "default-src 'none'" }]; }
  listFile(x) { if (!x.list) throw new Say('The list is not ready yet. The holders are still being counted.', 404); return readFileSync(join(this.dir, `${x.s.id}.list.json`)); }
  /** average and share of one wallet, in the smallest units. Before the list is ready: the numbers so far */
  mine(x, wallet) {
    const sums = this.sums(x); if (x.rank?.good !== x.good || x.rank.list !== x.list) x.rank = { good: x.good, list: x.list, at: new Map((x.list ?? shares(sums, x.good)).map((r, i) => [r[0], { r, i }])) };
    const e = x.rank.at.get(wallet); return e ? { average: String(e.r[1]), share: String(e.r[2]), written: x.s.marks[e.i] === '1' } : { average: String(x.good ? (sums.get(wallet) ?? 0n) / BigInt(x.good) : 0n), share: '0', written: false };
  }

  // ---- the clock
  run() { setInterval(() => { for (const x of this.all.values()) try { this.beat(x); } catch (e) { this.log('hard fork', x.s.id, e.message); } }, this.pause); }
  /** one kind of work at a time for each hard fork. After trouble it waits a bit longer every time */
  work(x, name, f) {
    if (x.busy.has(name) || Date.now() < (x.rest[name] ?? 0)) return; x.busy.add(name);
    f().then(() => { x.fails[name] = 0; }, (e) => { const n = (x.fails[name] = (x.fails[name] ?? 0) + 1); x.rest[name] = Date.now() + Math.min(30000, 500 * 2 ** n); this.log('hard fork', x.s.id, name, e.message); }).finally(() => x.busy.delete(name));
  }
  beat(x) {
    const { s } = x, now = Date.now();
    if (s.state === 'count') { if (x.busy.has('look')) return; if (now < s.at) return this.count(x, now); if (this.up()) this.close(x, now); }
    // it is only called off after Solana said that no prepared coin arrived
    else if (s.state === 'ready') { const last = s.tries.at(-1), end = Math.max(s.until, last ? last.at + this.late : 0); if (last && (now < x.watch || now >= end) && now - x.seen >= Math.min(1000, this.pause * 5)) this.work(x, 'seek', () => this.seek(x)); if (now >= end && (!last || x.seen >= end)) this.off(x, 'It was not launched in time.'); }
    else if (s.state === 'write') { const born = this.coins.chain.has(s.mint); if (!s.over) this.work(x, 'shares', () => this.share(x)); if (!born && this.up()) this.work(x, 'chain', () => this.begin(x)); if (s.over && born) { s.state = 'done'; this.save(x); this.log('hard fork done', s.id, this.written(x), 'of', x.list.length, s.over); } }
    else if (!s.back) this.work(x, 'back', () => this.giveBack(x));
  }
  off(x, why) { const { s } = x; s.counts ??= { good: x.good, missed: x.next - x.good }; Object.assign(s, { state: 'off', why, holders: x.list?.length ?? x.sums?.size ?? 0, back: !s.tries.length && !s.wrong }); this.save(x); this.log('hard fork called off', s.id, why); }

  // ---- counting
  /** one look in every window, at a random second. A window that went by without a good look is missed */
  count(x, now) {
    const { every } = this.t, w = Math.min(this.total - 1, Math.floor((now - x.s.announced) / every)); if (w > x.next) x.next = w; if (x.next > w) return;
    if (x.plan?.w !== w) { const start = x.s.announced + w * every, from = Math.max(start, now); x.plan = { w, at: from + Math.random() * Math.max(0, start + every - 2 * this.pause - from) }; } if (now < x.plan.at) return;
    x.busy.add('look'); this.look(x).then(() => { x.good++; }, (e) => this.log('hard fork', x.s.id, 'look missed', e.message)).then(() => { x.next = w + 1; this.saveSums(x); }).catch((e) => this.log('hard fork', x.s.id, 'look not saved', e.message)).finally(() => x.busy.delete('look'));
  }
  /** every wallet that holds the old coin right now is added to the sums. All of it or nothing */
  async look(x) {
    const l = await this.solana.ask('getProgramAccounts', [TOKENS, { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 32, length: 40 }, filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: x.s.from.mint } }] }], 30000), real = [];
    let t = Date.now(); for (const [k, n] of readHolders(l)) { if (!NOBODY.has(k) && this.person(k)) real.push([k, n]); if (Date.now() - t > 25) { await wait(0); t = Date.now(); } } for (const [k, n] of real) x.sums.set(k, (x.sums.get(k) ?? 0n) + n);
  }
  /** an address somebody can have a key for. Pools and vaults are none */
  person(k) { let y = this.curve.get(k); if (y === undefined) { if (this.curve.size > 200000) this.curve.clear(); y = onCurve(unb58(k)); this.curve.set(k, y); } return y; }
  /** the moment of the split: the list is made, and the block of the old chain is fixed */
  close(x, now) {
    const { s } = x; x.next = this.total; if (x.good < this.total * 0.8) return this.off(x, 'Solana could not be read often enough while the holders were counted, so the list would not be fair.');
    const l = shares(x.sums, x.good); if (!l.length) return this.off(x, 'Nobody held the old coin in a wallet.'); const c = this.chain(s.from.slug); if (!c || c.height < c.first) { c?.wake(); if (now > s.until) this.off(x, 'The chain of the old coin could not be read.'); return; }
    // from here on this block never changes, also when the computer stops
    const block = blockAt(c, s.at) ?? c.first; c.file.sync(); const counts = { good: x.good, missed: x.next - x.good }, holders = l.map(([k, a, n]) => [k, String(a), String(n)]), file = JSON.stringify({ id: s.id, coin: s.from.mint, block, counts, holders }), list = sha(file).toString('hex').slice(0, 24);
    this.saveSums(x); this.write(`${s.id}.list.json`, file); Object.assign(s, { state: 'ready', until: Math.max(s.at, now) + this.t.leave, counts, block, list, message: `hard fork of ${s.from.slug} at ${block}, list ${list}`, marks: '0'.repeat(holders.length) }); this.save(x); x.list = holders; this.log('hard fork ready', s.id, 'block', block, holders.length, 'holders');
  }

  // ---- the launch
  async prepare(x, o) {
    const { s } = x, fine = () => { if (s.state !== 'ready') throw new Say(s.state === 'count' ? 'The holders are still being counted. Come back when the countdown is over.' : s.state === 'off' ? 'This hard fork was called off.' : 'The new coin is already launched.', 409); if (Date.now() >= s.until) throw new Say('The time for the launch is over.', 409); }; fine(); const mint = address(o?.mint, 'The address of the coin');
    if (o.by !== s.by) throw new Say('Only the browser that announced this hard fork can launch it.', 403); if (typeof o.sig !== 'string' || o.sig.length > 100 || !signed({ message: startWords(s.slug, s.name, s.message, s.by), signer: unb58(s.by), sig: Buffer.from(o.sig, 'base64') })) throw new Say('The signature of the starter does not fit. Load the page again and try once more.', 403);
    // an earlier try can still have arrived: then there must not be a second coin
    await this.seek(x); fine(); const lamports = Number(await this.need(x)), a = await this.coins.prepare({ coin: { mint, wallet: s.wallet, by: s.by, split: s.id, slug: s.slug, name: s.name, ticker: s.ticker, about: s.about, links: s.links, type: s.type }, pic: this.image(x)[0] }, fine);
    s.tries = [...s.tries.filter((t) => t.mint !== mint), { mint, pool: poolOf(mint), at: Date.now() }].slice(-50); this.save(x); x.watch = Date.now() + WATCH; return { uri: a.uri, name: s.name, ticker: s.ticker, creator: s.creator, lamports };
  }
  async rent() { const n = await this.solana.ask('getMinimumBalanceForRentExemption', [160]); if (!Number.isSafeInteger(n) || n <= 0) throw silent(); return BigInt(n); }
  /** what the shares cost, with room for sending some of them again. The rest goes back */
  async need(x) { return (await this.rent()) * BigInt(x.list.length) + cost(UNITS) * 3n * BigInt(Math.ceil(x.list.length / PER_TX)) + 2_000_000n; }
  /** without so much the shares could not all be written */
  async least(x) { return (await this.rent()) * BigInt(x.list.length) + cost(UNITS) * BigInt(Math.ceil(x.list.length / PER_TX)) + LEAST; }
  async accounts(list) { const r = await this.solana.ask('getMultipleAccounts', [list, { encoding: 'base64', commitment: 'confirmed' }]); if (!Array.isArray(r?.value) || r.value.length !== list.length) throw silent(); return r.value; }
  async balance(x) { const r = await this.solana.ask('getBalance', [x.s.creator, { commitment: 'confirmed' }]); if (!Number.isSafeInteger(r?.value)) throw silent(); return BigInt(r.value); }
  /** somebody looks at the page: the pool is looked for again */
  poke(x) { if (x.s.state === 'ready' && x.s.tries.length) x.watch = Math.max(x.watch, Date.now() + 60000); }
  /** is one of the prepared coins on Solana? The first right one wins */
  async seek(x) {
    const { s } = x, tries = s.tries, began = Date.now(), [bag, ...there] = tries.length ? await this.accounts([s.creator, ...tries.map((t) => t.pool)]) : [null], least = there.some(Boolean) ? await this.least(x) : 0n; if (s.state !== 'ready') return;
    for (const [i, t] of tries.entries()) if (there[i]) {
      try { this.right(there[i], t.mint, s.creator); /* the SOL for the shares comes in the same transaction as the coin, so it has to be there too */ if (BigInt(bag?.lamports ?? 0) < least) throw new Say('The SOL for the shares of the old holders is missing.', 403); } catch (e) { this.log('hard fork', s.id, 'wrong pool', t.mint, e.message); s.tries = s.tries.filter((q) => q !== t); s.wrong = true; this.save(x); continue; }
      Object.assign(s, { state: 'write', mint: t.mint, pool: t.pool }); this.save(x); this.log('hard fork launched', s.id, t.mint); const c = this.coins.all.get(t.mint); if (c && !c.there) { c.there = true; this.coins.save(c); } void this.launchSig(x); return;
    } x.seen = began;
  }
  /** made with our settings, by our key, with exactly 20% locked for 7 days */
  right(a, mint, creator) { const d = rightPool(a, { mint, platform: this.coins.platform, creator }), n = (at) => d.readBigUInt64LE(at); if (n(21) !== SUPPLY || n(101) !== LOCKED || n(109) !== 0n || n(117) !== UNLOCK) throw new Say('This coin does not have the shares of the old holders locked.', 403); }
  /** only for the link on the page */
  async launchSig(x) { try { const l = await this.solana.ask('getSignaturesForAddress', [x.s.mint, { limit: 1000, commitment: 'confirmed' }]), sig = l?.length < 1000 && l.at(-1)?.signature; if (typeof sig === 'string' && /^\w{64,88}$/.test(sig)) { x.s.sig = sig; this.save(x); } } catch { /* the page does without it */ } }
  begin(x) { const { s } = x; return this.start({ slug: s.slug, name: s.name, ticker: s.ticker, message: s.message, about: s.about, blockTime: s.blockTime, free: s.free, pic: s.pic, links: s.links, by: s.by, parent: { slug: s.from.slug, block: s.block }, coin: { mint: s.mint, pool: s.pool, wallet: s.wallet }, split: { id: s.id, from: s.from.slug, block: s.block } }); }

  // ---- the shares
  /** looks which of these records exist, and at the pool. true = the new coin has graduated, so no share can be written any more */
  async check(x, some) {
    let over = false; const marks = [...x.s.marks]; for (let i = 0; i < some.length; i += 99) { const part = some.slice(i, i + 99), [pool, ...there] = await this.accounts([x.s.pool, ...part.map((k) => x.records[k])]); over ||= bytesOf(pool)?.[17] === 2; part.forEach((k, j) => { if (there[j]) marks[k] = '1'; }); }
    const m = marks.join(''); if (m !== x.s.marks) { x.s.marks = m; this.save(x); } return over;
  }
  async send(x, list, hash) { const { key, at } = this.#key(x.s.id), m = message(at, list, hash), raw = pack(m, { [at]: sign(null, m.message, key) }); return this.solana.ask('sendTransaction', [raw.toString('base64'), { encoding: 'base64', preflightCommitment: 'confirmed' }]); }
  async blockhash() { const h = (await this.solana.ask('getLatestBlockhash', [{ commitment: 'confirmed' }]))?.value?.blockhash; if (typeof h !== 'string' || unb58(h)?.length !== 32) throw silent(); return h; }
  /** one round: up to 80 shares in 8 transactions, then it waits until Solana shows them. Every group of 10 arrives as a whole or not at all, and Solana refuses a second record, so nothing is written twice */
  async share(x) {
    const { s, list } = x, over = (why) => { s.over = why; this.save(x); }, left = () => list.map((_, i) => i).filter((i) => s.marks[i] !== '1');
    if (!x.records) { const r = []; for (const [k] of list) { r.push(recordOf(s.pool, k)); if (r.length % 20 === 0) await wait(0); } x.records = r; }
    // after a start nobody knows what arrived before it
    if (!x.looked) { if (await this.check(x, list.map((_, i) => i))) return over('graduated'); x.looked = true; } if (!left().length) return over('all');
    const groups = new Map(); for (const i of left()) { const g = Math.floor(i / PER_TX); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); }
    const rent = await this.rent(), now = []; let money = (await this.balance(x)) - LEAST; for (const g of groups.values()) { const c = rent * BigInt(g.length) + cost(UNITS); if (now.length >= AT_ONCE || money < c) break; money -= c; now.push(g); }
    if (!now.length) { if (await this.check(x, left())) return over('graduated'); throw new Error('there is not enough SOL for the shares'); }
    const hash = await this.blockhash(), sent = await Promise.allSettled(now.map((g) => this.send(x, [...budget(UNITS), ...g.map((i) => shareIx({ holder: list[i][0], creator: s.creator, mint: s.mint, share: BigInt(list[i][2]), pool: s.pool, record: x.records[i] }))], hash)));
    const flying = now.flat(), before = this.written(x), most = sent.some((r) => r.status === 'fulfilled') ? 25 : 1; for (let n = 0; n < most; n++) { await wait(this.pause); if (await this.check(x, flying)) return over('graduated'); if (flying.every((i) => s.marks[i] === '1')) return; }
    if (this.written(x) === before) throw new Error('no share arrived');
  }
  /** what is left of the SOL goes back to the starter, to the last lamport */
  async giveBack(x) {
    const { s } = x, fee = cost(1000), has = await this.balance(x); if (has <= fee) { if (Date.now() >= (s.tries.at(-1)?.at ?? 0) + this.late) { s.back = true; this.save(x); } return void (await wait(this.pause * 5)); }
    await this.send(x, [...budget(1000), transfer(s.creator, s.wallet, has - fee)], await this.blockhash()); for (let n = 0; n < 25; n++) { await wait(this.pause); if ((await this.balance(x)) <= fee) return this.log('hard fork', s.id, 'the rest went back'); } throw new Error('the rest did not go back yet');
  }
  /** a transaction that brings the fees of the trades to the starter. Our key signs its part, the starter signs and pays */
  async fees(x) {
    const { s } = x, none = () => new Say('No fees are waiting right now.', 404); if (!s.mint) throw none(); const cp = cpOf(s.mint), [vault, pool, normal] = await this.accounts([feeVaultOf(s.creator), s.pool, cp.pool]), v = bytesOf(vault), d = bytesOf(normal);
    const early = v?.length >= 72 && v.readBigUInt64LE(64) > 0n, late = bytesOf(pool)?.[17] === 2 && normal?.owner === CP && d.length >= 413 && d.readBigUInt64LE(cp.solFirst ? 397 : 405) > 0n; if (!early && !late) throw none();
    const { key, at } = this.#key(s.id), m = message(s.wallet, feesIx({ creator: at, mint: s.mint, to: s.wallet, early, late }), await this.blockhash()); return { tx: pack(m, { [at]: sign(null, m.message, key) }).toString('base64') };
  }
}
