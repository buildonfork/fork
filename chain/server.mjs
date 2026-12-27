// Makes the blocks of every chain with engine.wasm, keeps them on disk and hands them out. No packages.
import { createServer } from 'node:http';
import { chownSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { gzip, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Engine, WRONG } from './lib/engine.mjs';
import { SEAL, b58, bare, makerWords, readBlock, readTx, sealed, sha, signed, signerOf, unb58 } from './lib/bytes.mjs';
import { ForkKey, NONE, belongs, known, proves, said } from './lib/quantum.mjs';
import { Limit, Say, newChain, posing, rude } from './lib/rules.mjs';
import { breath, Store } from './lib/store.mjs';
import { Holders, RPC, keep } from './lib/holders.mjs';
import { Turns } from './lib/turns.mjs';
import { Votes, checkVote, openTx } from './lib/votes.mjs';
import { Pairs } from './lib/pairs.mjs'; import { Coins, address, readCoin } from './lib/coin.mjs';
import { Splits } from './lib/split.mjs';
import { Market } from './lib/market.mjs';
import { Files, readApp } from './lib/files.mjs';
import { BALLOT, Builds, aboutApp, checkBallot, placeOf } from './lib/builds.mjs';
import { KEEPERS } from './lib/keepers.mjs';
import { CheckUp } from './lib/checkup.mjs'; import { Tweets, postIdOf } from './lib/tweets.mjs';
import { Spend } from './lib/spend.mjs';
import { X } from './lib/x.mjs';
import { Thinker } from './lib/think.mjs';
import { Bot } from './lib/bot.mjs';
import { Witness } from './lib/witness.mjs'; import { Layer } from './lib/layer.mjs'; import { Rpc } from './lib/rpc.mjs'; import { Anchor } from './lib/anchor.mjs';
import { NODES as ASK, PLACES, Solana, addTx, fuelWords, gasTx, readFuel, rightBurn } from './lib/burn.mjs';

const E = process.env, HERE = fileURLToPath(new URL('.', import.meta.url)), DATA = E.DATA_DIR || join(HERE, 'data'), PORT = Number(E.PORT ?? 4700), HOST = E.HOST || '127.0.0.1', PROXY = E.TRUST_PROXY === '1';
const SLEEP = Number(E.SLEEP_MS || 600000), ALONE = Math.min(60000, SLEEP), /** from this size on all files together, only blocks with actions are made */ FULL = Number(E.FULL_BYTES || 1e9), MAX_CHAINS = 200, MAX_TXS = 200, MAX_WAIT = 1000, MAX_LIVE = 2000, MAX_LIVE_IP = 60, NOBODY = '1'.repeat(32), VERSION = '1';
const HIDE = new Set((E.HIDE ?? '').split(',').map((s) => s.trim()).filter(Boolean));
/** on these chains the holders of the coin make the blocks */
const HOLDER_CHAINS = new Set((E.HOLDER_CHAINS ?? 'fork').split(',').map((s) => s.trim()).filter(Boolean)), MINT = E.MINT || '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork', MIN = Number(E.HOLD_MIN || 10000), NODES = E.SOLANA_RPC ? E.SOLANA_RPC.split(',').map((s) => s.trim()).filter(Boolean) : RPC;
/** on these of them the coin is the gas: who burns it gets fuel for actions after the free ones */
const FUEL_CHAINS = new Set((E.FUEL_CHAINS ?? 'fork').split(',').map((s) => s.trim()).filter((s) => HOLDER_CHAINS.has(s))), PRICE = BigInt(E.FUEL_COINS || 100) * 10n ** BigInt(PLACES);
/** here new apps can come in, and this long after a won vote they do. OUT = the finished files of our apps */
const BUILD_CHAINS = new Set((E.BUILD_CHAINS ?? 'fork').split(',').map((s) => s.trim()).filter((s) => HOLDER_CHAINS.has(s))), LIVE_WAIT = Number(E.LIVE_WAIT || 600000), OUT = E.BUILDS_DIR || join(HERE, 'builds/out');
// a volume is handed over as root's: take it over, then stop being root before anything else happens
if (E.RUN_AS && process.getuid?.() === 0) { const id = Number(E.RUN_AS), own = (p) => { chownSync(p, id, id); for (const d of readdirSync(p, { withFileTypes: true })) if (d.isDirectory()) own(join(p, d.name)); else chownSync(join(p, d.name), id, id); }; mkdirSync(DATA, { recursive: true }); own(DATA); process.setgroups([id]); process.setgid(id); process.setuid(id); }

const log = (...a) => console.log(new Date().toISOString(), ...a), wait = () => new Promise((r) => setImmediate(r)), tag = (u) => u.toString('hex');
const code = readFileSync(join(HERE, 'engine.wasm')), codeHash = tag(sha(code)), codeSmall = gzipSync(code), wasm = new WebAssembly.Module(code), store = new Store(DATA), files = new Files(join(DATA, 'files')), holders = openHolders(), OWN = holders ? b58(holders.key) : '', solana = new Solana(E.SOLANA_RPC ? NODES : ASK, log), started = Date.now(),
  coins = new Coins({ dir: join(DATA, 'coins'), solana, platform: E.COIN_PLATFORM || 'CS26bjsXG9GhrPs3q8cStjjRuix849wbTo3moMpuJidZ', url: E.PUBLIC_URL || 'https://chain.buildonfork.com', born: store.coins(), log });
/** without its key file nobody can sign in, but every chain goes on and Fork's server makes the blocks */
function openHolders() { if (!HOLDER_CHAINS.size) return null; try { return new Holders({ dir: DATA, mint: MINT, min: MIN, rpc: NODES, log }); } catch (e) { HOLDER_CHAINS.clear(); log('HOLDERS CANNOT MAKE BLOCKS OR VOTE:', e.message); return null; } }
/** hard forks, closed unless SPLITS=1. The seconds are only changed for tests. */
const splits = openSplits();
/** the quantum-safe key of this server. Without it no chain could go on, so a damaged file stops the start. QUANTUM: the old chains that change over now, or "all". New ones have it from their first block. See docs/QUANTUM.md */
const fork = new ForkKey((mkdirSync(join(DATA, '.fork'), { recursive: true, mode: 0o700 }), keep(join(DATA, '.fork'), 'quantum')), holders), CHANGE = new Set((E.QUANTUM ?? '').split(',').map((s) => s.trim()).filter(Boolean)), MOST_KEYS = 300000, OLD_PAGE = 'Fork has new, quantum-safe signatures. Reload the page and try again.';
if (CHANGE.size) setInterval(() => { try { changeOver(); } catch (e) { log('not changed over', e.message); } }, 300).unref();
/** one chain after the other, Fork's own first. One that cannot change right now never holds up the others */
function changeOver() {
  if (!ready || stopping) return; const c = [...chains.values()].sort((a, b) => (b.slug === 'fork') - (a.slug === 'fork')).find((x) => !x.q && (CHANGE.has('all') || CHANGE.has(x.slug)) && !x.changing && !halted(x) && /* they have lower numbers */ ![...x.now, ...x.queue].some((q) => q.from === OWN)); if (!c) return; c.changing = true;
  c.together([fork.link(c.chainId, c.number(), true)]).then(([n]) => log('quantum-safe since block', c.slug, n), (e) => log('not changed over', c.slug, e.message)).finally(() => { setTimeout(() => { c.changing = false; }, 5000); });
}
function openSplits() {
  if (E.SPLITS !== '1') return null; const times = Object.fromEntries(Object.entries({ wait: E.SPLIT_WAIT, every: E.SPLIT_EVERY, week: E.SPLIT_WEEK, leave: E.SPLIT_LEAVE }).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v) * 1000]));
  try { return new Splits({ dir: join(DATA, 'splits'), own: join(DATA, '.fork'), solana, coins, hidden: HIDE, chain: (slug) => find(slug), start: async (o) => { await create(o); listed.at = 0; }, room: (slug) => room(slug, kept()), up: () => ready && !stopping, times, log }); } catch (e) { log('HARD FORKS ARE CLOSED:', e.message); return null; }
}
/** coins with another coin as their pair. New ones with PAIRS=1, or only from the wallets in PAIRS. The ones that are there go on. See docs/PAIRS.md */
const pairs = new Pairs({ open: E.PAIRS, coins, solana, ours: { slug: E.PAIR_FIRST || 'fork', mint: MINT, wallet: E.FORK_WALLET || 'EK5g2RH8thi4ArMsARfQbsHeLK5FZisJuy4kEt3zFWVC' }, chain: (slug) => find(slug), all: () => [...chains.values()].filter((c) => !HIDE.has(c.slug)), start: async (o) => { await create(o); listed.at = 0; }, join: (c, coin) => { const to = chains.get(c.slug); if (!to) throw new Say('The chain of this coin is not served right now.', 503); if (to.page.coin) throw new Say('Somebody was faster. This chain has its coin already.', 409); to.say({ coin }); coins.chain.set(c.mint, c.slug); }, act: (c, body) => act(c, body), up: () => ready && !stopping, log }); setInterval(() => pairs.rounds(), Number(E.PAIR_ROUNDS || 5000)).unref();
/** prices of the coins that have a chain here, read from Solana. PRICES=0 turns them off. Its own reader, so a refused price never slows down a sign in. */
const market = E.PRICES === '0' ? null : new Market({ dir: join(DATA, '.fork', 'prices'), solana: new Solana(E.SOLANA_RPC ? NODES : ASK), log, ...(Number(E.PRICE_PACE) > 0 && { pace: Number(E.PRICE_PACE), fast: Number(E.PRICE_PACE), slow: Number(E.PRICE_PACE) }), coins: () => [...chains.values()].flatMap((c) => { if (HIDE.has(c.slug)) return []; const own = c.turns ? { mint: MINT, wallet: '' } : c.page.coin; if (!own?.mint) return []; const type = coins.all.get(own.mint)?.type; return [{ slug: c.slug, name: c.s.name, ticker: c.s.ticker, born: c.s.born, mint: own.mint, wallet: own.wallet, pic: type ? `/coin/${own.mint}.${type}` : '', ...(own.pair && { pair: own.pair, way: own.way }) }]; }) });
/** the way of new apps. Without it no app comes in, but every chain goes on */
const builds = openBuilds(); if (builds) setInterval(() => { try { builds.tick(); } catch (e) { if (e instanceof WebAssembly.RuntimeError) return void restart(e); log('builds', e); } }, 1000).unref();
function openBuilds() { if (!holders || !BUILD_CHAINS.size) return null; try { return new Builds({ dir: join(DATA, 'builds'), own: join(DATA, '.fork'), out: OUT, files, holders, keepers: KEEPERS, on: BUILD_CHAINS, chain: (slug) => chains.get(slug), chains: () => [...chains.values()], /* in an engine of its own: a program that makes it fall over hurts nobody */ look: (program) => { try { return new Engine(wasm).look(program); } catch (e) { return `The engine fell over on it: ${e.message}`; } }, give: (program) => engine.file(program), wait: LIVE_WAIT, up: () => ready && !stopping, log, plan: E.START_ORDERS ? JSON.parse(readFileSync(E.START_ORDERS, 'utf8')) : [] }); } catch (e) { log('NO NEW APPS CAN COME IN:', e.message); return null; } }
/** Fork This: a post on X becomes a chain. Closed unless THIS=1: then no new ones start (the owner can connect the bot before), but the ones that are there go on, and what is hidden or removed stays so. The keys only come from the settings of the server. */
let bot = null, gave = null; const tweets = openTweets();
function openTweets() {
  const dir = join(DATA, '.fork', 'tweets'), on = E.THIS === '1'; if (!holders || (!on && !E.X_CLIENT_ID && !E.ANTHROPIC_API_KEY && !existsSync(dir))) return null; try {
    const n = (v, d) => (Number(v) > 0 ? Number(v) : d), handle = (E.X_BOT ?? '').trim().replace(/^@/, ''), site = (E.SITE_URL || 'https://buildonfork.com').replace(/\/+$/, ''); mkdirSync(dir, { recursive: true });
    const spend = new Spend({ file: join(dir, 'spend.json'), most: n(E.THIS_USD, 5), log }), x = new X({ dir: join(DATA, '.fork'), handle, id: E.X_CLIENT_ID ?? '', secret: E.X_CLIENT_SECRET ?? '', back: `${(E.PUBLIC_URL || 'https://chain.buildonfork.com').replace(/\/+$/, '')}/x/back`, api: E.X_API || 'https://api.x.com', site: E.X_SITE || 'https://x.com', embed: E.X_EMBED || 'https://publish.x.com', spend, log }), think = new Thinker({ key: E.ANTHROPIC_API_KEY ?? '', model: E.THIS_MODEL || 'claude-haiku-5-5', api: E.AI_API || 'https://api.anthropic.com', spend, log });
    const t = new Tweets({ dir, files, app: readApp(OUT, 'tug-of-war'), holders, x, think, spend, hidden: HIDE, bot: handle, owners: (E.OWNER_WALLETS ?? '').split(',').map((s) => s.trim()).filter(Boolean), limits: { all: n(E.THIS_MAX, 1000), day: n(E.THIS_DAY, 300), person: n(E.THIS_PERSON, 5), at: n(E.THIS_AT, 8) }, log,
      /* the engine needs the program before the block that names it, and a new engine needs it again */ create: (o) => create({ ...o, first: (c) => { if (gave !== engine) { engine.file(files.get(t.app.program)); gave = engine; } return o.first(c); } }, true), chain: (slug) => find(slug), all: (slug) => chains.get(slug), chains: () => [...chains.values()], taken: (slug) => { try { room(slug, 0, true); coins.free(slug); return false; } catch { return true; } } });
    bot = handle && on ? new Bot({ x, handle, dir, url: site, most: n(E.BOT_MOST, 190), every: n(E.BOT_EVERY, 10000), log, make: (id, o) => { if (!ready || stopping) throw new Say('The server is starting. Try again in a moment.', 503); return t.make(id, o); }, row: (id) => t.row(id), wipe: (id, why) => t.wipe(id, why), answered: (id, answer, talk) => t.answered(id, answer, talk) }) : null;
    t.checkUp = new CheckUp({ x, think, spend, on, set: { X_BOT: handle, X_CLIENT_ID: E.X_CLIENT_ID, X_CLIENT_SECRET: E.X_CLIENT_SECRET, ANTHROPIC_API_KEY: E.ANTHROPIC_API_KEY, OWNER_WALLETS: E.OWNER_WALLETS } });
    setInterval(() => { if (ready && !stopping) void t.rounds().catch((e) => log('posts not looked at', e.message)); }, n(E.THIS_ROUNDS, 600000)).unref(); setInterval(() => { t.person.sweep(); t.askers.sweep(); if (ready && !stopping) void joinLate(); }, 60000).unref(); return t;
  } catch (e) { log('POSTS CANNOT BECOME CHAINS:', e.message); return null; }
}
/** Layer 2: a test coin moves onto its own chain and back. Closed unless LAYER=1. LAYER_PAUSE=1: no new coins onto the chain, taking them back goes on. See docs/LAYER2.md */
const layer = openLayer(); if (layer) setInterval(() => void layer.round(), 500).unref();
/** every chain answers tools made for Solana, its explorer too. Read only */
const rpc = new Rpc({ chain: (slug) => (HIDE.has(slug) ? undefined : chains.get(slug)), engine: () => engine, log });
/** writes one fingerprint over all chains into Solana. Each time costs a fee, so only with ANCHOR=1. See docs/ANCHOR.md */
const anchor = openAnchor(); if (anchor && E.ANCHOR === '1') setInterval(() => { if (ready && !stopping && anchor.due) anchor.write().catch((e) => { anchor.later = Date.now() + 60000; log('not written into Solana', e.message); }); }, 5000).unref();
function openAnchor() { try { return new Anchor({ dir: join(DATA, '.fork', 'anchor'), solana, chains: () => [...chains.values()].map((c) => ({ slug: c.slug, id: tag(c.chainId), height: c.height, hash: c.hash })), every: Number(E.ANCHOR_EVERY || 3600000), log }); } catch (e) { log('NOTHING IS WRITTEN INTO SOLANA:', e.message); return null; } }
function openLayer() { if (E.LAYER !== '1') return null; try { return new Layer({ dir: join(DATA, '.fork', 'layer'), files, engine: () => engine, fork, chain: (slug) => chains.get(slug), create: (o) => create(o, true), up: () => ready && !stopping, url: `http://127.0.0.1:${PORT}`, paused: E.LAYER_PAUSE === '1', most: Number(E.LAYER_DAY) || undefined, room: Number(E.LAYER_ROOM) || undefined, log }); } catch (e) { log('LAYER 2 IS CLOSED:', e.message); return null; } }
/** after the engine fell over on a block with several new apps: only one of them in a block, until we know which one it was. slug -> when that ends */
const doubt = new Map();
/** every chain that is served, and what went wrong with the others */
let engine, chains = new Map(), broken = {}, bytes = 0, ready = false, stopping = false;
/** the second engine: Firedancer runs every action again, in a process of its own. No chain ever waits for it. Without it every block stays on "waiting". See docs/FIREDANCER.md */
const HALT = 'Two engines got different results for an action on this chain, so it takes no new actions until a person has looked at it.', witness = openWitness();
function openWitness() {
  try { return new Witness({ bin: E.WITNESS_BIN || '/firedancer/fork_witness', dir: join(DATA, '.fork'), built: E.APPS_DIR || join(HERE, 'apps/built'), files, engine: () => engine, probe: JSON.parse(readFileSync(join(HERE, 'lib/witness-probe.json'), 'utf8')), go: E.WITNESS_GO, log, hear: (slug) => { const c = chains.get(slug); if (!c) return; if (witness.bad(slug)) for (const q of c.queue.splice(0)) q.fail(new Say(HALT, 503)); c.tell('engines', witness.of(slug)); } }); } catch (e) { log('THERE IS NO SECOND ENGINE:', e.message); return null; }
}
/** both engines have to agree before a chain takes something new */
const halted = (c) => !!witness?.bad(c.slug);
 const lives = new Map(); let liveCount = 0;

class Chain {
  constructor(slug, files, id) {
    this.slug = slug; this.id = id; this.settings = files.settings; this.s = JSON.parse(files.settings); this.page = files.page; this.file = files.file; this.chainId = Buffer.from(engine.chainId(id));
    this.first = this.s.parent ? this.s.parent.block + 1 : 1; this.hash = tag(this.chainId); this.lastTime = this.s.born; this.people = new Set(); this.day = 0; this.today = new Set(); this.actions = 0; /** numbers of the blocks with actions */ this.busy = [];
    this.live = new Set(); /** the last action or new visitor, and when the last visitor left */ this.wanted = 0; this.left = 0; this.queue = []; /** in the block that is being made */ this.now = []; this.timer = null; this.next = 0;
    /** who made which blocks (key -> numbers), and the claimed names. Only where holders make them */
    this.turns = null; if (HOLDER_CHAINS.has(slug)) { this.made = new Map(); this.byHolders = 0; this.names = new Map(); this.votes = new Votes(); this.opening = false; this.top = { at: 0, list: [] }; this.turns = new Turns(this, holders); }
    /** the coin and the price of an action, then every burn that was counted (Solana signature -> what), and how much for whom */
    this.gas = null; this.fuels = !!this.turns && FUEL_CHAINS.has(slug); this.starting = false; this.burns = new Map(); this.burned = new Map(); this.total = 0n; /** burns that are being looked at */ this.looking = new Map(); this.last = 0n;
    /** the new apps, as the engine lists them, their cards, and how to find them in an action */ this.added = []; this.cards = new Map(); this.programs = new Map(); /** apps whose keeper is in */ this.kept = new Set(); this.freshApps();
    /** the new signatures: since which block, how many keys, and Fork's address. null = this chain has not changed over */ this.q = engine.quantum(id); this.changing = false; /** Fork's key comes before all of Fork's actions on a new chain, so its number is taken first */ this.keyNumber = this.needsKey ? this.number() : 0n; /** who made the block that waits in the file for the next one */ this.tipBy = null; /** the empty blocks that went out without their signature: how many, by whom, and the signature of the newest one */ this.sent = null;
  }
  get height() { return this.first - 1 + this.file.at.length; }
  /** a new chain, and Fork's key is not on it yet: it comes with the first block */
  get needsKey() { return !!this.q && this.q.guard.equals(Buffer.alloc(32)); }
  get awake() { return this.timer !== null; }
  /** asks the engine which new apps there are. Every file of them has to be here */
  freshApps() {
    const l = engine.apps(this.id); this.programs = new Map(l.map((a) => { const p = placeOf(a.id); return [tag(p.program), { id: a.id, state: tag(p.state) }]; }));
    this.added = l.map((a) => { if (!this.cards.has(a.id)) this.cards.set(a.id, files.card(a.card)); return { i: a.i, id: a.id, slug: this.cards.get(a.id).slug, name: a.name, by: a.by, program: a.program, card: a.card, size: a.size, vote: a.vote, block: a.block, paused: a.paused }; });
  }
  /** what stands beside the chain changes: its coin, or its sentence */
  say(o) { const page = { ...this.page, ...o }; store.page(this.slug, page); this.page = page; listed.at = 0; }
  state(a) { return engine.state(this.id, a.i); }
  timeOf(n) { return n < this.first || n > this.height ? Date.now() : Number(this.file.raw(n - this.first).readBigInt64LE(12)); }
  /** an app with a keeper is closed to everybody else until its keeper is in. Before that its state is all zeros */
  closed(a) { if (this.kept.has(a.id) || (a.slug !== BALLOT && !this.cards.get(a.id).keeper)) return false; if (!this.state(a).some((v) => v)) return true; this.kept.add(a.id); return false; }
  /** tried: every action that was handed in for this block, with what the engine said */
  note(block, tried = null) {
    const b = readBlock(block), day = Math.floor(b.time / 864e5); this.hash = b.hash; this.lastTime = b.time; if (day !== this.day) { this.day = day; this.today = new Set(); }
    if (b.txs.length) { this.busy.push(b.n); let fresh = false; for (const t of b.txs) { const w = signerOf(t), r = readTx(t); if (r?.app === 'keys') { /* a new key is no action, and nobody counts as a visitor for it */ if (!known.has(w)) known.set(w, tag(sha(r.pub))); this.q = engine.quantum(this.id); continue; } this.actions++; if (r?.app === 'apps') fresh = true; if (this.turns) this.learn(t, w, b); if (w === OWN) continue; this.people.add(w); this.today.add(w); } if (fresh) this.freshApps(); }
    if (this.turns) { if (b.maker) { this.byHolders++; const l = this.made.get(b.maker); if (l) l.push(b.n); else this.made.set(b.maker, [b.n]); } this.turns.done(b); } this.lastMaker = b.maker; witness?.see(this, b, block, tried); if (b.txs.length && layer?.has(this.slug)) layer.see(this, b); return b;
  }
  blockTxs(n) { return readBlock(this.file.raw(n - this.first).subarray(4)).txs; }
  /** names, votes and fuel */
  learn(raw, who, b) { const t = readTx(raw); if (t?.app === 'names' && !this.names.has(who)) this.names.set(who, t.data.subarray(1).toString('latin1')); if (t?.app === 'vote') this.votes.note(raw, b.n, b.time); if (t?.app === 'fuel') this.fuel(readFuel(t.data), b.n); }
  fuel(f, n) { if (f?.mint) this.gas = f; else if (f) { this.burns.set(f.sig, { n, key: f.key, amount: f.amount }); this.burned.set(f.key, (this.burned.get(f.key) ?? 0n) + f.amount); this.total += f.amount; } }
  /** the number of Fork's own next action: always higher than the last one */
  number() { const now = BigInt(Date.now()) * 1000n; return (this.last = now > this.last ? now : this.last + 1n); }
  own(tx) { if (halted(this)) return Promise.reject(new Say(HALT, 503)); return new Promise((done, fail) => { this.queue.push({ tx, from: OWN, done, fail }); this.wake(); this.hurry(); }); }
  /** actions of Fork's key that belong together, before everything that waits, in a block that Fork's server makes. Answers the numbers of their blocks. missed: hears when a later one was refused */
  together(txs, missed = () => {}) {
    if (chains.get(this.slug) !== this || stopping || !ready) return Promise.reject(new Say('The server is starting again. Try once more in a moment.', 503)); if (halted(this)) return Promise.reject(new Say(HALT, 503));
    const l = txs.map((tx) => { let q; const p = new Promise((done, fail) => { q = { tx, from: OWN, done, fail, alone: true }; }); return { q, p }; }); this.queue.unshift(...l.map((x) => x.q)); this.wake(); this.hurry();
    return Promise.all(l.map((x, i) => (i ? x.p.catch((e) => { missed(e); return 0; }) : x.p)));
  }
  /** blocks by this maker up to block n */
  madeBy(key, n = this.height) { if (!key) { let k = n - this.first + 1; for (const l of this.made.values()) k -= upTo(l, n); return k; } return upTo(this.made.get(key) ?? [], n); }
  makers() {
    const row = (key) => ({ key, name: this.names.get(key) ?? '', made: this.made.get(key)?.length ?? 0 }), t = this.turns;
    if (Date.now() - this.top.at > 1000) this.top = { at: Date.now(), list: [...this.made].sort((a, b) => b[1].length - a[1].length).slice(0, 20).map(([k]) => row(k)) };
    return { min: MIN, mint: MINT, online: t.ring.map((s) => ({ ...row(s.key), since: s.since })), turn: t.now(), thrown: t.thrown, top: this.top.list, holders: this.byHolders, fork: this.file.at.length - this.byHolders };
  }
  info() {
    const s = this.s, today = this.day === Math.floor(Date.now() / 864e5) ? this.today.size : 0;
    return { slug: this.slug, name: s.name, ticker: s.ticker, message: s.message, by: s.by, born: s.born, blockTime: s.blockTime, free: s.free, apps: s.apps, colors: s.colors, parent: s.parent, id: tag(this.chainId), settings: this.settings, height: this.height, hash: this.hash, lastTime: this.lastTime, status: this.awake ? 'live' : 'asleep', people: this.people.size, today, actions: this.actions, about: this.page.about, pic: this.page.pic, links: this.page.links, coin: this.page.coin ?? null, engines: witness?.of(this.slug) ?? { on: false, upTo: 0, actions: 0 }, quantum: this.safe(), ...(pairs.under(this.slug) && { coins: pairs.under(this.slug) }), ...(this.added.length && { added: this.added }), ...(splits && { split: splits.tag(this) }), ...(tweets && this.added.length && tweets.of(this) && { tweet: tweets.of(this) }), ...(this.turns && { holders: true, mint: MINT, min: MIN, madeBy: { holders: this.byHolders, fork: this.file.at.length - this.byHolders }, online: this.turns.size }), ...(this.fuels && { gas: this.gas && { mint: this.gas.mint, price: String(this.gas.price), decimals: PLACES, burned: String(this.total), burns: this.burns.size } }) };
  }
  /** somebody is here */
  wake() { this.wanted = Date.now(); if (this.awake || stopping || !ready) return; this.next = Date.now(); this.plan(); }
  plan() { this.timer = setTimeout(() => this.beat(), Math.max(0, this.next - Date.now())); }
  stop() { clearTimeout(this.timer); this.timer = null; this.closeSent(); }
  /** the server stops or starts again: nobody waits for an answer that never comes */
  quit(why) { this.stop(); this.turns?.stop(); for (const q of [...this.now.splice(0), ...this.queue.splice(0)]) q.fail(new Say(why, 503)); for (const r of this.live) r.end(); }
  beat() {
    const now = Date.now(); if (this.live.size) this.left = now; if (!this.queue.length && (bytes > FULL || (!this.turns?.size && (now - this.wanted > SLEEP || now - Math.max(this.left, this.wanted) > ALONE)))) { this.stop(); return; }
    if (!this.turns?.start()) this.makeAlone();
  }
  /** Fork's server makes the block itself */
  makeAlone() { try { this.make(); } catch (e) { return this.fall(e); } this.after(); }
  fall(e) {
    if (chains.get(this.slug) !== this) return; const apps = e instanceof WebAssembly.RuntimeError ? [...new Set(this.now.flatMap((q) => this.about(q.tx) ?? []))] : [];
    if (apps.length === 1) { doubt.delete(this.slug); log('THE ENGINE FELL OVER ON AN APP, IT IS PAUSED:', this.slug, apps[0]); builds?.stop(apps[0], 'the engine fell over'); } else if (apps.length) doubt.set(this.slug, Date.now() + 600000);
    this.quit('This chain stopped. Your action was not saved.'); if (e instanceof WebAssembly.RuntimeError) return void restart(e, apps.length ? undefined : this.slug); chains.delete(this.slug); broken[this.slug] = 'its blocks could not be saved'; log('stopped', this.slug, e.message);
  }
  /** the new app an action is about, also when it comes in with it */
  about(tx) { const t = readTx(tx, this.programs); return t?.app === 'new' ? t.id : t?.app === 'apps' ? aboutApp(t.data) : null; }
  /** plans the next block */
  after() {
    // every beat counts from the one before, so the clock does not drift. A late one is skipped, never made up for
    const step = this.turns?.slow || this.s.blockTime * 1000; this.next += step; const late = Date.now() - this.next; if (late > 0) this.next += Math.ceil(late / step) * step; this.plan();
  }
  /** somebody did something. A chain that went slowly is back at its usual pace at once */
  hurry() { const t = this.turns; if (!t) return; t.acted = Date.now(); if (!this.awake || t.turn || this.next - Date.now() <= this.s.blockTime * 1000) return; clearTimeout(this.timer); this.next = Date.now(); this.plan(); }
  takeActions(most = MAX_TXS, room = 230000) {
    if (this.queue[0]?.tx.length > 3000 && readTx(this.queue[0].tx)?.data[0] === 11) most = 1;
    if (this.q) { let size = 0, i = 0; for (const q of this.queue.slice(0, most)) { /* signed before the chain changed over */ if (q.from === fork.name && q.tx.length < 400) q.tx = fork.again(q.tx); size += q.tx.length + 4; if (size > room && i) break; i++; } most = Math.min(most, i); }
    if ((doubt.get(this.slug) ?? 0) > Date.now()) { let one = null; for (let i = 0; i < Math.min(most, this.queue.length); i++) { const id = this.about(this.queue[i].tx); if (id && one && id !== one) { most = i; break; } one ??= id; } }
    return (this.now = this.queue.splice(0, most));
  }
  giveBack() { this.queue.unshift(...this.now.splice(0)); }
  make() {
    const mine = this.takeActions(), lead = this.needsKey ? [fork.link(this.chainId, this.keyNumber)] : [], { r, block, results, err } = engine.make(this.id, Math.max(Date.now(), this.lastTime + 1), [...lead, ...mine.map((q) => q.tx)]);
    if (block.length < 148) throw new Error(`the engine made no block (${r}) ${err}`); if (lead.length && !results.shift()?.ok) throw new Error('the engine did not take the key of this server');
    const q = this.q ?? engine.quantum(this.id); if (q) fork.seal(block, this.chainId, engine.quantum(this.id).guard); this.keep(block, results, lead);
  }
  /** what a browser should have made from these actions. Nothing changes on the chain */
  tryOut(time, maker, txs) { const id = engine.copy(this.id), made = engine.make(id, time, txs, maker); engine.drop(id); return made; }
  /** did the maker of this block sign it? */
  provenBy(b) { if (!this.q) return sealed(b, this.chainId); const pub = engine.key(this.id, b.maker); return !!pub && proves(pub, b.seal, b.maker, makerWords(b, this.chainId)); }
  /** does a block from a browser on the chain. '' = it is right */
  checkIn(block) { const wrong = engine.check(this.id, block); return wrong ? WRONG[wrong] ?? 'The block is wrong.' : ''; }
  /** a finished block goes into the file and out to everybody */
  keep(block, results, lead = []) {
    const mine = this.now, had = this.file.size, first = readBlock(block), hold = first.seal === 'new' && !first.txs.length, before = this.q; this.file.add(block, hold, this.tipBy === first.maker); this.tipBy = hold ? first.maker : null; bytes += this.file.size - had;
    const b = this.note(block, [...lead.map((tx) => ({ tx, want: '' })), ...mine.map((q, i) => ({ tx: q.tx, want: results[i]?.ok ? '' : String(results[i]?.error ?? '') }))]); if (b.txs.length) this.file.sync(); if (!before && this.q) { this.turns?.clear(OLD_PAGE); this.tell('quantum', this.safe()); }
    this.now = []; mine.forEach((q, i) => (results[i]?.ok ? q.done(b.n) : q.fail(new Say(plain(results[i]?.error)))));
    // A signature is 16 times as big as an empty block. Whoever watches gets one for every 16 empty blocks, and always before somebody else makes the next one
    const s = this.sent; if (s && s.maker !== b.maker) this.closeSent(); if (hold && (this.sent?.run ?? 0) < 15) { this.toAll(`event: block\ndata: ${bare(block).toString('base64')}\n\n`); this.sent = { maker: b.maker, n: b.n, seal: block.subarray(block.length - SEAL), run: (this.sent?.run ?? 0) + 1 }; } else { this.toAll(`event: block\ndata: ${block.toString('base64')}\n\n`); this.sent = null; }
  }
  toAll(line) { if (!this.live.size && !this.turns?.size) return; this.shout(line); for (const s of this.turns?.ring ?? []) this.turns.write(s, line); }
  /** the signature for the blocks that went out without one */
  closeSent() { const s = this.sent; this.sent = null; if (s) this.toAll(`event: seal\ndata: ${JSON.stringify({ n: s.n, seal: s.seal.toString('base64') })}\n\n`); }
  /** what a page says about the new signatures. since 0 = from the start */
  safe() { return this.q && { since: this.q.since, keys: this.q.keys, by: b58(this.q.guard) }; }
  shout(line) { for (const res of this.live) if (res.writableLength > 1 << 20) res.destroy(); else res.write(line); }
  tell(event, data) { if (this.live.size) this.shout(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
  /** says once, in a block, which coin is the gas of this chain and what an action costs */
  startGas() { if (!this.fuels || this.gas || this.starting) return; this.starting = true; this.own(gasTx(this.chainId, holders, this.number(), MINT, PRICE)).then((n) => log('the gas is set', this.slug, n), (e) => log('the gas was not set', this.slug, e.message)).finally(() => { this.starting = false; }); }
  /** a burn on Solana becomes fuel. Everybody may tell us about one: the burn itself says who gets the fuel */
  async addBurn(sig) {
    const said = () => { const b = this.burns.get(sig); return b && { state: 'done', n: b.n, key: b.key, amount: String(b.amount), actions: Number(b.amount / this.gas.price) }; }; if (said()) return said();
    if (!this.looking.has(sig)) this.looking.set(sig, (async () => {
      const t = await solana.done(sig); if (!t) return { state: 'wait', say: 'Solana has no finished transaction with this signature yet.' };
      const b = rightBurn({ ...t, sig, mint: this.gas?.mint ?? MINT, slug: this.slug, id: tag(this.chainId) }); if (chains.get(this.slug) !== this) throw new Say('The server is starting again. Try once more in a moment.', 503);
      if (!this.gas) { this.startGas(); return { state: 'wait', say: 'The chain is getting ready for fuel.' }; } if (this.queue.length >= MAX_WAIT) throw new Say('This chain is very busy. Try again in a moment.', 503);
      if (!said()) await this.own(addTx(this.chainId, holders, this.number(), { key: b.key, amount: b.amount, sig })); return said();
    })().finally(() => this.looking.delete(sig)));
    return this.looking.get(sig);
  }
  /** the first vote. It opens when somebody is here, so its days do not run while nobody can see it */
  openVote() {
    if (!this.turns || this.opening || !this.votes.due()) return; this.opening = true;
    this.own(openTx(this.chainId, holders, this.number())).then((n) => log('the first vote is open', this.slug, n), (e) => log('the first vote did not open', this.slug, e.message)).finally(() => { this.opening = false; });
  }
}
/** how many numbers in a growing list are not above n */
function upTo(list, n) { let i = 0, j = list.length; while (i < j) { const k = (i + j) >> 1; if (list[k] <= n) i = k + 1; else j = k; } return i; }
/** what the engine says, as a sentence */
function plain(e = '') { const t = String(e).trim(); if (/^The app refused this action\. \(\d+\)$/.test(t) || /^[A-Z][^{}[\]]{3,160}\.$/.test(t)) return t; log('engine said', t.slice(0, 300)); return t ? `The chain refused this action: ${t.replace(/[^\w ,.:'()-]/g, ' ').replace(/\s+/g, ' ').slice(0, 140)}` : 'The chain refused this action.'; }

/** starts everything again from the files. Forks leave their parent while the parent passes the right block */
async function load() {
  engine = new Engine(wasm, files); chains = new Map(); known.clear(); layer?.reset(); broken = {}; bytes = 0; const again = []; const kids = new Map(), roots = [], t0 = Date.now();
  if (!store.list().length) { const s = { slug: 'fork', name: 'Fork', ticker: 'FORK', message: 'One line splits, and now there is something of your own.', by: NOBODY, blockTime: 1, free: 40 }; store.create('fork', settingsOf(s, Date.now(), null), { about: 'The first chain. Every other chain leaves this line.', pic: '', links: {} }).file.close(); }
  for (const slug of store.list()) { if (parked.has(slug)) { broken[slug] = 'the engine falls over on it'; continue; } try { const f = store.open(slug), p = JSON.parse(f.settings).parent; if (p) { if (!kids.has(p.slug)) kids.set(p.slug, []); kids.get(p.slug).push([slug, f, p]); } else roots.push([slug, f]); } catch (e) { broken[slug] = `its settings cannot be read: ${e.message}`; } }
  const work = roots.map(([slug, f]) => () => ({ slug, f, id: engine.open(f.settings) })), lost = (slug, why) => { broken[slug] = why; log('not served:', slug, why); for (const [k] of kids.get(slug) ?? []) if (!chains.has(k) && !broken[k]) lost(k, `it leaves ${slug}, and ${slug} is not right`); };
  // a fork is taken off its parent at once (the parent moves on), and replayed when its turn comes
  while (work.length) {
    let slug = '?'; try {
      const w = work.shift()(); slug = w.slug; const c = new Chain(slug, w.f, w.id); witness?.open(c); const mine = kids.get(slug) ?? []; let n = c.first - 1, t = Date.now(), wrong = 0;
      try { for (const block of c.file.scan()) { wrong = engine.check(c.id, block); if (wrong) { broken[slug] = `block ${n + 1}: ${WRONG[wrong] ?? wrong}${wrong === 9 ? ` ${engine.missing}` : ''}`; break; } n++; c.note(block); for (const [k, f, p] of mine) if (p.block === n && !f.taken) { if (p.hash !== c.hash) { lost(k, `it leaves a block that ${slug} does not have`); continue; } const id = engine.fork(c.id, f.settings); work.push(() => ({ slug: k, f, id })); f.taken = true; } if (Date.now() - t > 25) { await wait(); t = Date.now(); } } } catch (e) { if (e instanceof WebAssembly.RuntimeError) throw e; broken[slug] = e.message; }
      if (!broken[slug] && c.q && !c.needsKey && !engine.key(c.id, c.q.guard)?.equals(fork.pub)) broken[slug] = 'the key that signs its blocks is not the one of this server';
      // only after the power went out in the middle of a write: blocks at the end whose signature did not reach the disk. Fork signs its next block at once, and that one is good for them too. A browser that is gone cannot, so those blocks go
      const open = broken[slug] ? 0 : engine.quantum(c.id)?.open ?? 0; if (open && !c.lastMaker) again.push(c); else if (open) { if (c.s.parent || mine.some(([, , p]) => p.block > c.height - open)) broken[slug] = 'the signatures of its last blocks are missing'; else { log('blocks without a signature are taken away', slug, open); c.file.cut(open); engine.drop(c.id); work.push(() => ({ slug, f: { settings: w.f.settings, page: w.f.page, file: c.file }, id: engine.open(w.f.settings) })); continue; } }
      if (broken[slug]) { log('not served:', slug, broken[slug]); engine.drop(c.id); c.file.close(); } else chains.set(slug, c);
      for (const [k, f] of mine) if (!f.taken && !broken[k]) lost(k, `the block it leaves from is not in ${slug}`);
    } catch (e) { if (e instanceof WebAssembly.RuntimeError) { for (const x of chains.values()) x.file.close(); parked.add(slug); log('parked', slug, e.message); return load(); } broken[slug] = e.message; log('not served:', slug, e.message); }
  }
  for (const [p, list] of kids) if (!chains.has(p) && !broken[p]) for (const [k] of list) broken[k] ??= `its parent ${p} is gone`;
  bytes = sum((c) => c.file.size); witness?.ready(); ready = true; for (const c of again) c.wake(); try { builds?.tick(); } catch (e) { if (e instanceof WebAssembly.RuntimeError) throw e; log('builds', e); } market?.start(); tweets?.adopt(); bot?.start(); log(`ready: ${chains.size} chains, ${sum((c) => c.file.at.length)} blocks checked again in ${Date.now() - t0} ms`);
}
let again = null; /** chains the engine cannot do, and how often a chain made it fall over */ const parked = new Set(), falls = new Map();
/** the engine fell over. Nothing is lost: only finished blocks are in the files */
function restart(e, slug) { log('the engine stopped, starting it again', slug ?? '', e.message); if (slug) { const n = (falls.get(slug) ?? 0) + 1; falls.set(slug, n); if (n >= 3) parked.add(slug); } if (again) return again; ready = false; for (const c of chains.values()) { c.quit('The server is starting again. Try once more in a moment.'); c.file.close(); } chains = new Map(); return (again = load().catch((x) => { log('cannot start again', x); process.exit(1); }).finally(() => { again = null; })); }
const sum = (f) => { let n = 0; for (const c of chains.values()) n += f(c); return n; };
const settingsOf = (s, born, parent) => JSON.stringify({ v: 1, slug: s.slug, name: s.name, ticker: s.ticker, message: s.message, by: s.by, born, blockTime: s.blockTime, free: s.free, apps: ['crown', 'wall', 'names'], colors: 8, parent, quantum: fork.print });

/** one new chain at a time */
let line = Promise.resolve(), inLine = 0;
/** quick: a post, it has its own line in front of this one */
function create(o, quick = false) { if (quick) { const q = line.then(breath).then(() => createNow(o)); line = q.catch(() => {}); return q; } if (inLine >= 4) throw new Say('Many people are starting a chain right now. Try again in a minute.', 503); inLine++; const p = line.then(() => createNow(o)); line = p.catch(() => {}).finally(() => { inLine--; }); return p; }
/** places that are kept: coins that are being launched, and hard forks */
const kept = () => coins.held().filter((c) => !c.join).length + (splits?.held() ?? 0);
/** can one more chain start with this name? kept: places for people who are launching a coin right now */
function room(slug, kept, post = false) { if (!post && store.list().length - (tweets?.count ?? 0) + kept >= MAX_CHAINS) throw new Say(`There are already ${MAX_CHAINS} chains, and that is all this server takes for now.`, 503); if (store.has(slug)) throw new Say(`${slug} already exists. Pick another name.`, 409); }
async function createNow(o) {
  if (stopping || !ready) throw new Say('The server is starting. Try again in a moment.', 503);
  room(o.slug, o.coin ? 0 : kept(), !!o.first); coins.free(o.slug, o.coin?.mint, o.by, o.split?.id);
  let from = null, spare = 0, parent = null; const eng = engine;
  if (o.parent) {
    from = find(o.parent.slug); if (!from) throw new Say(`There is no chain called ${o.parent.slug}.`, 404); if (from.height < from.first) throw new Say(`${from.s.name} has no block yet. Wait for its first one.`);
    const n = o.parent.block ?? from.height; if (n > from.height) throw new Say(`${from.s.name} is only at block ${from.height}.`); if (n < from.first) throw new Say(`The own blocks of ${from.s.name} start at ${from.first}. Fork ${from.s.parent.slug} for an earlier one.`);
    if (n < from.height) spare = await replay(eng, from, n, !!o.split); parent = { slug: from.slug, block: n, hash: tag(from.file.raw(n - from.first).subarray(116, 148)) };
  }
  if (eng !== engine || !ready) throw new Say('The server is starting again. Try once more in a moment.', 503); coins.free(o.slug, o.coin?.mint, o.by, o.split?.id);
  try {
    const settings = settingsOf(o, Date.now(), parent), id = from ? eng.fork(spare || from.id, settings) : eng.open(settings); let files; try { files = store.create(o.slug, settings, { about: o.about, pic: o.pic, links: o.links, ...(o.coin && { coin: o.coin }), ...(o.split && { split: o.split }) }); if (o.coin) coins.chain.set(o.coin.mint, o.slug); } catch (e) { eng.drop(id); throw e; }
    const c = new Chain(o.slug, files, id); witness?.open(c); chains.set(o.slug, c); if (o.first) return { chain: c, first: c.together(o.first(c)) }; const info = c.info(); c.wake(); return { ...info, status: 'live' };
  } catch (e) { if (e instanceof WebAssembly.RuntimeError) void restart(e); throw e; } finally { if (spare && eng === engine && ready) eng.drop(spare); }
}
/** the state of a chain at an older block, in a spare copy: its line is done again from the very first block. far: also when that takes long, for hard forks */
async function replay(eng, c, n, far) {
  const path = []; for (let x = c, to = n; x; ) { path.unshift([x, to]); const p = x.s.parent; if (!p) break; to = p.block; x = chains.get(p.slug); if (!x) throw new Say('The line of this chain cannot be followed back right now.', 503); }
  if (!far && path.reduce((k, [x, to]) => k + to - x.first + 1, 0) > 200000) throw new Say('That block is too far back to fork from. Fork from the newest block.');
  let id = 0, t = Date.now(); try { for (const [x, to] of path) { const old = id; id = old ? eng.fork(old, x.settings) : eng.open(x.settings); if (old) eng.drop(old); for (let k = 0; k <= to - x.first; k++) { if (eng.check(id, x.file.raw(k).subarray(4))) throw new Error(`block ${x.first + k} of ${x.slug} is wrong`); if (Date.now() - t > 25) { await wait(); if (eng !== engine) throw new Say('The server is starting again. Try once more in a moment.', 503); t = Date.now(); } } } return id; } catch (e) { if (id && eng === engine && !(e instanceof WebAssembly.RuntimeError)) eng.drop(id); throw e; }
}
/** chains of coins that are being started: two at the same moment give one chain */
const starting = new Map();
async function startCoin(body, who) {
  const mint = address(body?.mint, 'The address of the coin'), there = () => { const slug = coins.chain.get(mint); if (!slug) return null; const c = find(slug); if (!c) throw new Say('The chain of this coin is not served right now.', 503); return [200, c.info()]; };
  const c = coins.all.get(mint); if (there()) return there(); if (!c) throw new Say('This coin was not prepared here.', 404); if (c.split) throw new Say('The chain of a hard fork starts by itself.', 409); if (c.join) return [200, await joinCoin(c)]; const o = newChain(body); if (o.name !== c.name || o.ticker !== c.ticker) throw new Say('Name and ticker have to be the ones of the coin.', 403); if (c.by && o.by !== c.by) throw new Say('Only the browser that launched this coin can start its chain.', 403);
  while (starting.has(mint)) try { return [200, await starting.get(mint)]; } catch { /* then this one tries by itself */ } if (there()) return there();
  const p = (async () => { const coin = await coins.check(c); return makeChain({ ...o, about: c.about, links: c.links, coin }, who); })().finally(() => starting.delete(mint)); starting.set(mint, p); return [201, await p];
}
/** a coin joins the chain of a post. The first one that is really on Solana counts */
async function joinCoin(c) {
  const coin = await coins.check(c), to = chains.get(c.slug); if (!to) throw new Say('The chain of this coin is not served right now.', 503); if (coins.chain.get(c.mint) === c.slug) return to.info(); if (to.page.coin) throw new Say('Somebody was faster. This chain has its coin already.', 409);
  to.say({ coin }); coins.chain.set(c.mint, c.slug); log('a coin joined the chain of a post', c.slug, c.mint); return to.info();
}
/** the page was closed after the wallet had paid: the coin joins its chain anyway */
async function joinLate(slug = '') { for (const c of coins.waiting()) if (c.join && (!slug || c.slug === slug) && !chains.get(c.slug)?.page.coin) try { await joinCoin(c); } catch (e) { if (!(e instanceof Say)) log('coin not looked at', c.mint, e.message); else if (slug && e.code === 503) throw e; } }
/** a new chain counts for the visitor only when it really starts */
async function makeChain(o, who) { if (!LIMITS.make.hit(who)) throw new Say('You can start 3 chains an hour. Try again later.', 429); let c; try { c = await create(o); } catch (e) { const l = LIMITS.make.m.get(who); if (l) l.n--; throw e; } listed.at = 0; return c; }
const find = (slug) => (HIDE.has(slug) ? null : chains.get(slug));

/** an action in a new app */
async function door(c, t) {
  const a = () => c.added.find((x) => x.id === t.id), key = b58(t.signer); if (a().paused || builds?.d.stop[t.id]) throw new Say('This app is paused.', 403); if (c.closed(a())) throw new Say('This app opens in a moment. Try again.', 503); if (a().slug !== BALLOT) return;
  if (!c.turns) throw new Say(`Votes are only on the chains whose holders sign in, and ${c.s.name} is not one of them.`); const poll = checkBallot(t.data, holders.pass(key), c.state(a())); if (builds?.d.apps.some((b) => b.id === poll.id && b.paused)) throw new Say('This app is paused, so nobody can vote on it.', 403);
  if (!(await holders.recheck(key))) throw new Say('This wallet does not hold enough $FORK any more.', 403); if (chains.get(c.slug) !== c) throw new Say('The server is starting again. Try once more in a moment.', 503); if (a().paused) throw new Say('This app is paused.', 403); checkBallot(t.data, holders.pass(key), c.state(a()));
}
async function act(c, body) {
  if (halted(c)) throw new Say(HALT, 503);
  const read = (x, most) => { if (typeof x !== 'string' || x.length > most || !/^[A-Za-z0-9+/]+={0,2}$/.test(x)) throw new Say('That is not an action.'); return Buffer.from(x, 'base64'); };
  if (body && body.tx === undefined && body.link !== undefined) { const l = newKey(c, readTx(read(body.link, 5400))); if (!l) return c.height; return new Promise((done, fail) => { c.queue.push({ tx: Buffer.from(body.link, 'base64'), from: l, done, fail }); c.wake(); c.hurry(); }); }
  const tx = read(body?.tx, 5400), t = readTx(tx, c.programs); if (!t || t.app === 'fuel' || t.app === 'apps' || t.app === 'keys' || (t.app === 'vote' && !c.turns)) throw new Say('That is not an action this chain knows.'); if (!t.stamp.subarray(0, 24).equals(c.chainId.subarray(0, 24))) throw new Say('This action was signed for another chain.');
  let link = null; if (c.q) {
    if (!t.seal || !t.sig.equals(NONE)) throw new Say(OLD_PAGE, 409); let pub = engine.key(c.id, t.signer);
    if (!pub) { const k = body.link === undefined ? null : readTx(read(body.link, 5400)); if (!k || !k.signer.equals(t.signer)) throw new Say('This browser has no quantum-safe key on this chain yet. Reload the page and try again.', 409); if (newKey(c, k)) link = Buffer.from(body.link, 'base64'); pub = k.pub; }
    if (!proves(pub, t.seal, t.signer, t.message)) throw new Say('The signature is not right.');
  } else { if (t.seal) throw new Say(`${c.s.name} gets its quantum-safe signatures in a few minutes. Try again then.`, 409); if (!signed(t)) throw new Say('The signature is not right.'); }
  if (t.app === 'names') { const w = t.data.subarray(1).toString('latin1'); if (rude(w) || posing(w) || w === 'you') throw new Say('This name has a word we do not allow. Pick another one.'); }
  if (t.app === 'vote') { const key = b58(t.signer); checkVote(t, holders.pass(key)); if (!(await holders.recheck(key))) throw new Say('This wallet does not hold enough $FORK any more.', 403); if (chains.get(c.slug) !== c) throw new Say('The server is starting again. Try once more in a moment.', 503); }
  if (t.app === 'new') await door(c, t); if (t.app === 'solana') { if (!layer) throw new Say('That is not an action this chain knows.'); layer.door(c, t); }
  if (c.queue.length >= MAX_WAIT) throw new Say('This chain is very busy. Try again in a moment.', 503); const waiting = c.turns ? [...c.now, ...c.queue] : c.queue; if (waiting.some((q) => q.tx.equals(tx))) throw new Say('This action is already on its way.', 409);
  const from = b58(t.signer); if (waiting.reduce((n, q) => n + (q.from === from), 0) >= 10) throw new Say('Wait until your last actions are in a block.', 429);
  if (link) c.queue.push({ tx: link, from, done() {}, fail() {} }); return new Promise((done, fail) => { c.queue.push({ tx, from, done, fail }); c.wake(); c.hurry(); });
}
/** somebody brings a new key to a chain. Answers the address, '' when it is there already or on its way, and throws when it is not right */
function newKey(c, k) {
  if (!c.q) throw new Say(`${c.s.name} gets its quantum-safe signatures in a few minutes. Try again then.`, 409);
  if (k?.app !== 'keys' || !k.pub || k.data.length !== 1 || k.data[0] !== 10 || !k.stamp.subarray(0, 24).equals(c.chainId.subarray(0, 24)) || !belongs(k.signer, k.sig, k.pub) || !proves(k.pub, k.seal, k.signer, k.message)) throw new Say('The new key of this browser is not right.');
  const who = b58(k.signer), print = tag(sha(k.pub)), has = known.get(who); if (has && has !== print) throw new Say('This address already has another quantum-safe key. Bring that one back with your saved code.', 409);
  if (engine.key(c.id, k.signer) || [...c.now, ...c.queue].some((q) => q.from === who && q.tx.length > 3000)) return ''; if (c.queue.length >= MAX_WAIT) throw new Say('This chain is very busy. Try again in a moment.', 503); if (sum((x) => x.q?.keys ?? 0) >= MOST_KEYS) throw new Say('There is no room for more new keys right now.', 503); return who;
}

// ---- http
const LIMITS = { read: new Limit(3000, 60000), act: new Limit(300, 60000), /** a new key takes 4 KB on a chain forever */ key: new Limit(200, 3600000), make: new Limit(3, 3600000), tries: new Limit(30, 60000), /** blocks handed in: one a second from 3 browsers, and some more */ hand: new Limit(400, 60000), sign: new Limit(30, 60000), /** a page asks every 2 seconds if Solana is done */ burn: new Limit(90, 60000), look: new Limit(40, 60000), coin: new Limit(10, 3600000), /** a page asks every second or two if Solana shows the coin */ start: new Limit(90, 60000), split: new Limit(3, 864e5), idea: new Limit(3, 864e5), report: new Limit(5, 864e5), /** three signers, and room for others */ signer: new Limit(1200, 60000), /** a page of the explorer asks about 20 things at once */ rpc: new Limit(600, 60000), /** test coins */ give: new Limit(30, 864e5) }; setInterval(() => void coins.sweep(), 600000).unref(); if (holders) setInterval(() => { for (const c of chains.values()) c.turns?.lookAll(); }, Math.min(15000, Number(E.RECHECK_MS || 15000))).unref(); setInterval(() => Object.values(LIMITS).forEach((l) => l.sweep()), 60000).unref();
function visitor(req) { let ip = req.socket.remoteAddress ?? '?'; if (PROXY) { /* the proxy in front writes this header itself */ const l = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',').pop().trim(); if (l) ip = l.slice(0, 60); } ip = ip.replace(/^::ffff:(?=\d+\.)/, ''); if (!ip.includes(':')) return ip; const [a, b] = ip.split('::'), h = a.split(':'), z = b ? b.split(':') : []; if (ip.includes('::')) while (h.length + z.length < 8) h.push('0'); return [...h, ...z].slice(0, 4).join(':'); }
const read = (req, max, raw = false) => new Promise((done, fail) => { if (Number(req.headers['content-length']) > max) { req.resume(); return fail(new Say('That is too much at once.', 413)); } const p = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > max) { fail(new Say('That is too much at once.', 413)); req.removeAllListeners('data'); req.resume(); } else p.push(d); }); req.on('end', () => { if (raw) return done(Buffer.concat(p)); try { done(JSON.parse(Buffer.concat(p).toString('utf8'))); } catch { fail(new Say('That is not JSON.')); } }); req.on('error', fail); req.on('close', () => fail(new Say('The connection was closed.'))); });
const HEAD = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'etag, x-next, x-block, x-time', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
function send(req, res, status, body, head = {}, small = false) { if (res.headersSent || res.destroyed) return; const raw = Buffer.isBuffer(body), b = raw ? body : Buffer.from(JSON.stringify(body)), h = { ...HEAD, 'content-type': raw ? 'application/octet-stream' : 'application/json; charset=utf-8', ...head }, out = (d, extra) => { if (res.destroyed) return; res.writeHead(status, { ...h, ...extra, 'content-length': d.length }); res.end(d); }; if ((small || !raw) && b.length > 1400 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) gzip(b, (e, z) => out(e ? b : z, e ? {} : { 'content-encoding': 'gzip', vary: 'accept-encoding' })); else out(b); }
const num = (v, d) => { if (v === null) return d; if (!/^\d{1,13}$/.test(v)) throw new Say('Block numbers are whole numbers.'); return Number(v); };
let listed = { at: 0, full: null, slim: null };
/** big answers count for more than one question */
const heavy = (who, b) => { LIMITS.read.add(who, b.length >> 17); return b; };

async function answer(req, res) {
  const u = new URL(req.url, 'http://x'), path = u.pathname, who = visitor(req), m = req.method;
  if (m === 'OPTIONS') { res.writeHead(204, { ...HEAD, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, solana-client', 'access-control-max-age': '86400' }); return void res.end(); }
  if (path === '/health') return send(req, res, 200, { ok: true, ready, version: VERSION, engine: codeHash, started, chains: chains.size, blocks: sum((c) => c.file.at.length), actions: sum((c) => c.actions), broken: Object.fromEntries(Object.entries(broken).filter(([k]) => !HIDE.has(k))), engines: witness?.sum() ?? { on: false } });
  if (m !== 'GET' && m !== 'POST') throw new Say('Only GET and POST work here.', 405);
  if (m === 'GET' && !LIMITS.read.hit(who)) throw new Say('That is a lot of questions. Wait a minute.', 429);
  if (path === '/engine.wasm' && m === 'GET') { const h = { etag: `"${codeHash}"`, 'cache-control': 'public, max-age=60', 'content-type': 'application/wasm', vary: 'accept-encoding' }; if ((req.headers['if-none-match'] ?? '').includes(codeHash)) { res.writeHead(304, { ...HEAD, ...h }); return void res.end(); } return /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') ? send(req, res, 200, codeSmall, { ...h, 'content-encoding': 'gzip' }) : send(req, res, 200, code, h); }
  const k = path.match(/^\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})(?:\.(json|png|jpg|webp))?$/); if (k) { if (m !== 'GET') throw new Say('Only GET works here.', 405); const c = coins.all.get(k[1]); if (c?.pair && !k[2]) return send(req, res, 200, pairs.state(c)); const a = coins.get(k[1], k[2]); if (!a) throw new Say('There is no such coin here.', 404); return send(req, res, 200, ...a); }
  if (!ready || stopping) throw new Say('The server is starting. Try again in a moment.', 503);
  if (path === '/pairs') { if (m !== 'GET') throw new Say('Only GET works here.', 405); return send(req, res, 200, pairs.list(market?.list(), u.searchParams.has('try'))); }
  if (path === '/coin/pair') {
    if (m !== 'POST') throw new Say('Send this with POST.', 405); if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); const b = await read(req, 65536), c = coins.all.get(b?.mint);
    return send(req, res, 200, await pairs.take(b, () => { if (!c.join) { room(c.slug, coins.held().filter((x) => x.mint !== c.mint && !x.join).length + (splits?.held() ?? 0)); if (!LIMITS.make.hit(who)) throw new Say('You can start 3 chains an hour. Try again later.', 429); } }));
  }
  if (path === '/coin/prepare' || path === '/coin/start') {
    if (m !== 'POST') throw new Say('Send this with POST.', 405); if (path === '/coin/start') { if (!LIMITS.start.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); return send(req, res, ...(await startCoin(await read(req, 16384), who))); }
    // whoever cannot start a chain now hears it here, before the wallet pays for a coin
    if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); if (LIMITS.coin.full(who)) throw new Say('You can prepare 10 coins an hour. Try again later.', 429);
    const body = await read(req, 300000), o = readCoin(body); if (body.pair != null) o.coin.pair = await pairs.plan(body.pair, o.coin.wallet, o.coin.mint); const say = (j) => (o.coin.pair ? { ...j, pair: pairs.said(coins.all.get(o.coin.mint)) } : j); if (E.THIS === '1' && tweets?.forCoin(o.coin.slug)) { const { slug } = o.coin, may = () => { const c = tweets.forCoin(slug); if (!c) throw new Say('There is no such chain.', 404); /* a coin that is already paid for still gets its chain in /coin/start */ if (tweets.of(c)?.gone) throw new Say('The post was removed, so nobody can launch a new coin here.', 410); return c; }; await joinLate(slug); const to = may(), j = await coins.prepare({ pic: o.pic, coin: { ...tweets.coin(to, o.coin), join: true } }, () => { may(); }); LIMITS.coin.add(who); return send(req, res, 200, say(j)); }
    if (LIMITS.make.full(who)) throw new Say('You can start 3 chains an hour. Try again later.', 429); const a = await coins.prepare(o, () => room(o.coin.slug, coins.held().filter((c) => c.mint !== o.coin.mint && !c.join).length + (splits?.held() ?? 0))); LIMITS.coin.add(who); return send(req, res, 200, say(a));
  }
  if (path.startsWith('/file/')) { if (m !== 'GET') throw new Say('Only GET works here.', 405); const f = files.get(path.slice(6)); if (!f) throw files.gone.has(path.slice(6)) ? new Say('This card had a post in it, and the post was removed.', 410) : new Say('There is no such file here.', 404); return send(req, res, 200, heavy(who, f), { /* a card may have a post in it, and a post may have to go */ 'cache-control': f[0] === 0x7b ? 'public, max-age=300' : 'public, max-age=31536000, immutable', 'content-disposition': 'attachment' }, true); }
  if (tweets && (E.THIS === '1' || path.startsWith('/x/'))) { const a = await posts(path, m, req, who, u.searchParams, res); if (a === true) return; if (a) return send(req, res, ...a); }
  if (builds) { const a = await build(path, m, req, who); if (a) return send(req, res, ...a); }
  if (splits) { const a = await split(path, m, req, who); if (a) return send(req, res, ...a); }
  if (path.startsWith('/l2') && (path === '/l2' || path[3] === '/')) {
    if (!layer) { if (path !== '/l2') throw new Say('This is closed.', 404); return send(req, res, 200, { on: false }); }
    if (m === 'GET') { const q = u.searchParams.get('who'); if (path === '/l2/wait') return send(req, res, 200, layer.waiting(String(q ?? ''))); if (path === '/l2') return send(req, res, 200, layer.about(q ? Layer.who(q) : '')); }
    if (path === '/l2/sign' && m === 'POST') { if (!LIMITS.signer.hit(who)) throw new Say('That is a lot of signatures. Wait a minute.', 429); return send(req, res, 200, layer.sign(await read(req, 2048))); }
    if (path === '/l2/coins' && m === 'POST') { if (LIMITS.give.full(who)) throw new Say('There were many test coins for this place today. Try again tomorrow.', 429); const a = Layer.who((await read(req, 1024))?.who), n = await layer.coins(a); LIMITS.give.add(who); return send(req, res, 200, n); }
    throw new Say('There is nothing here.', 404);
  }
  const r = path.match(/^\/rpc\/([a-z0-9-]{2,20})$/); if (r) { if (m !== 'POST') throw new Say('This address is for tools made for Solana. They ask with POST.', 405); if (!LIMITS.rpc.hit(who)) throw new Say('That is a lot of questions. Wait a minute.', 429); if (!find(r[1])) throw new Say(`There is no chain called ${r[1]}.`, 404); return send(req, res, 200, await rpc.answer(r[1], await read(req, 65536))); }
  if (path === '/anchor') { if (m !== 'GET') throw new Say('Only GET works here.', 405); const s = u.searchParams.get('chain'), a = anchor?.done.at(-1); if (s === null) return send(req, res, 200, { on: !!anchor && E.ANCHOR === '1', by: anchor?.address ?? '', every: anchor?.every ?? 0, last: a ? { sig: a.sig, slot: a.slot, time: a.time, count: a.list.length } : null }); const c = find(s); if (!c) throw new Say('There is no such chain.', 404); /* null: it does not stand in Solana yet */ return send(req, res, 200, anchor?.proof(tag(c.chainId)) ?? null); }
  if (path === '/market' && market) { if (m !== 'GET') throw new Say('Only GET works here.', 405); return send(req, res, 200, market.list()); }
  if (path === '/chains') {
    if (m === 'GET') { if (Date.now() - listed.at > 500) { const l = [...chains.values()].filter((c) => !HIDE.has(c.slug) && !tweets?.has(c.slug) && !layer?.has(c.slug)).map((c) => c.info()); listed = { at: Date.now(), full: l, slim: l.map(({ pic, ...i }) => i) }; } return send(req, res, 200, u.searchParams.has('slim') ? listed.slim : listed.full); }
    if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); if (LIMITS.make.full(who)) throw new Say('You can start 3 chains an hour. Try again later.', 429);
    return send(req, res, 201, await makeChain(newChain(await read(req, 16384)), who));
  }
  const p = path.match(/^\/c\/([a-z0-9-]{2,20})(?:\/(blocks|actions|live|act|holder|make|block|makers|votes|fuel|burn|lost|market|block\/\d{1,13}|app\/[a-z0-9-]{1,64}\/state))?$/); if (!p) throw new Say('There is nothing here.', 404); const c = find(p[1]), what = p[2]; if (!c) throw new Say(`There is no chain called ${p[1]}.`, 404); const post = what === 'act' || what === 'holder' || what === 'block' || ((what === 'burn' || what === 'make') && m === 'POST'); if (post !== (m === 'POST')) throw new Say(what === 'act' ? 'Send an action with POST.' : post ? 'Send this with POST.' : 'Only GET works here.', 405);
  if (!c.turns && /^(holder|make|block|makers|votes)$/.test(what)) throw new Say(`On ${c.s.name}, Fork's server makes the blocks. Holders make them on the Fork chain.`, 404);
  if (!c.fuels && /^(fuel|burn|lost)$/.test(what)) throw new Say(`${c.s.name} has no gas. Actions on it are free.`, 404);
  if (!what) return send(req, res, 200, c.info());
  if (what.startsWith('app/')) { const id = what.slice(4, -6), a = c.added.find((x) => x.id === id) ?? c.added.findLast((x) => x.slug === id); if (!a) throw new Say(`${c.s.name} does not have this app.`, 404); return send(req, res, 200, heavy(who, c.state(a)), { 'x-block': String(c.height), 'x-time': String(c.lastTime), vary: 'accept-encoding' }, true); }
  if (what === 'market') { const own = c.turns ? MINT : c.page.coin?.mint, a = own && market?.one(own, num(u.searchParams.get('from'), 0)); if (!a) throw new Say(own ? 'The price of this coin is not known yet.' : `${c.s.name} has no coin.`, 404); return send(req, res, 200, a); }
  if (what === 'act') { if (!LIMITS.act.hit(who)) throw new Say('That is a lot of actions. Wait a minute.', 429); const o = await read(req, 12000); if (o?.link !== undefined && !LIMITS.key.hit(who)) throw new Say('That is a lot of new keys. Try again later.', 429); return send(req, res, 200, { n: await act(c, o) }); }
  if (what === 'holder') { if (!LIMITS.sign.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); const o = await read(req, 12000); if (!o || typeof o !== 'object') throw new Say('That is not a sign in.'); const { tag, amount, until } = await holders.signIn(c.slug, o); return send(req, res, 200, { ok: true, tag, amount, until }); }
  if (what === 'block') { if (!LIMITS.hand.hit(who)) throw new Say('That is a lot of blocks. Wait a minute.', 429); const raw = await read(req, 250000, true); if (chains.get(c.slug) !== c) throw new Say('The server is starting again. Try once more in a moment.', 503); let n; try { n = c.turns.hand(raw, who); } catch (e) { if (e instanceof Say) throw e; c.fall(e); throw new Say('The server is starting again. Try once more in a moment.', 503); } return send(req, res, 200, { ok: true, n }); }
  if (what === 'burn' && post) { if (!LIMITS.burn.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); const { sig } = (await read(req, 1024)) ?? {}; if (typeof sig !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(sig) || unb58(sig)?.length !== 64) throw new Say('That is not the signature of a Solana transaction.'); return send(req, res, 200, await c.addBurn(sig)); }
  if (what === 'fuel') { const key = u.searchParams.get('key') ?? '', k = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key) ? unb58(key) : null; if (k?.length !== 32) throw new Say('The key of this browser is not right.'); const f = engine.fuel(c.id, k); return send(req, res, 200, { left: String(f?.left ?? 0n), actions: f ? Number(f.left / f.price) : 0, burned: String(c.burned.get(key) ?? 0n) }); }
  if (what === 'burn' || what === 'lost') {
    if (!LIMITS.look.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); const w = u.searchParams.get('wallet') ?? ''; if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w) || unb58(w)?.length !== 32) throw new Say('The wallet address is not right.'); const mint = c.gas?.mint ?? MINT;
    if (what === 'burn') { c.startGas(); const [l, b] = await Promise.all([solana.accounts(w, mint), solana.ask('getLatestBlockhash', [{ commitment: 'confirmed' }])]); return send(req, res, 200, { account: l[0]?.address ?? '', amount: String(l[0]?.amount ?? 0n), all: String(l.reduce((n, a) => n + a.amount, 0n)), blockhash: String(b.value.blockhash), until: Number(b.value.lastValidBlockHeight) }); }
    const start = fuelWords(c.slug, tag(c.chainId), ''), out = []; for (const a of (await solana.accounts(w, mint)).slice(0, 3)) for (const s of (await solana.ask('getSignaturesForAddress', [a.address, { limit: 50, commitment: 'confirmed' }])) ?? []) if (!s.err && typeof s.memo === 'string' && s.memo.includes(start) && !c.burns.has(s.signature)) out.push({ sig: s.signature, time: (s.blockTime ?? 0) * 1000 }); return send(req, res, 200, { burns: out });
  }
  if (what === 'makers') return send(req, res, 200, c.makers());
  if (what === 'votes') return send(req, res, 200, c.votes.list());
  if (what === 'make') return seat(req, res, c, post ? (await read(req, 12000)) ?? {} : Object.fromEntries(u.searchParams), who);
  if (what.startsWith('block/')) { const n = Number(what.slice(6)); if (n < c.first || n > c.height) throw new Say(`${c.s.name} has no block ${n} of its own.`, 404); const raw = c.file.raw(n - c.first).subarray(4), b = readBlock(raw); return send(req, res, 200, { n, time: b.time, hash: b.hash, parent: tag(raw.subarray(16, 48)), maker: b.maker, name: c.names?.get(b.maker) ?? '', actions: b.txs.length, made: c.turns ? c.madeBy(b.maker, n) : n - c.first + 1, /** new, old or '', and the block whose signature is good for this one */ seal: b.seal, sealedBy: sealedBy(c, n, b) }); }
  if (what === 'blocks') { const from = Math.max(c.first, num(u.searchParams.get('from'), c.first)), to = Math.min(c.height, num(u.searchParams.get('to'), c.height), from + 1999); if (from > to) return send(req, res, 200, Buffer.alloc(0)); let end = to; while (end > from && c.file.end(end - c.first) - c.file.at[from - c.first] > 8 << 20) end--; return send(req, res, 200, heavy(who, c.file.raw(from - c.first, end - c.first))); }
  if (what === 'actions') { const from = num(u.searchParams.get('from'), 0), out = []; let size = 0, next = null; let i = 0, j = c.busy.length; while (i < j) { const k = (i + j) >> 1; if (c.busy[k] < from) i = k + 1; else j = k; } for (; i < c.busy.length; i++) { if (size > 4 << 20) { next = c.busy[i]; break; } const b = c.file.raw(c.busy[i] - c.first); out.push(b); size += b.length; } return send(req, res, 200, heavy(who, Buffer.concat(out)), next ? { 'x-next': String(next) } : {}); }
  const mine = lives.get(who) ?? 0; if (mine >= MAX_LIVE_IP || liveCount >= MAX_LIVE) throw new Say(mine >= MAX_LIVE_IP ? 'Too many open pages from one place. Close one.' : 'Too many people are watching right now. Try again soon.', 429);
  lives.set(who, mine + 1); liveCount++; const hum = setInterval(() => res.write(': here\n\n'), 20000); res.on('close', () => { clearInterval(hum); c.live.delete(res); c.left = Date.now(); liveCount--; const k = lives.get(who) - 1; if (k > 0) lives.set(who, k); else lives.delete(who); });
  res.writeHead(200, { ...HEAD, 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' }); c.live.add(res); if (!req.headers['last-event-id'] || !c.wanted) { c.wake(); c.openVote(); c.startGas(); } res.write(`retry: 2000\nid: 1\nevent: hello\ndata: ${JSON.stringify(c.info())}\n\n`);
}
/** everything about posts: [status, body], true = answered already, or null when the path is something else */
async function posts(path, m, req, who, q, res) {
  const tries = () => { if (m !== 'POST') throw new Say('Send this with POST.', 405); if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); }, body = async () => { const o = await read(req, 4096); if (!o || typeof o !== 'object') throw new Say('That is not right.'); return o; };
  if (path === '/this' && m === 'GET') { const old = num(q.get('before'), 0); return [200, old ? tweets.wall(old) : tweets.first(num(q.get('n'), 0) || undefined)]; }
  if (path === '/this') { tries(); const id = postIdOf((await body()).url); if (!id) throw new Say('This is not a link to a post on X.'); const a = await tweets.make(id, { via: 'site', who }); return [a.fresh ? 201 : 200, a]; }
  const k = path.match(/^\/this\/([a-z0-9-]{2,20})\/ask$/); if (k) { tries(); return [200, tweets.ask(k[1], await body(), who)]; }
  if (path === '/this/owner') { tries(); return [200, tweets.enter(await body())]; }
  if (path === '/this/owner/look') { tries(); const o = await body(); tweets.open(o); return [200, tweets.look()]; }
  if (path === '/this/owner/set') { tries(); const o = await body(); tweets.open(o); return [200, tweets.set(o)]; }
  if (path === '/x/check') { if (m !== 'GET') throw new Say('Only GET works here.', 405); if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); const say = await tweets.checkUp.look(); res.writeHead(200, { ...HEAD, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); res.end(say); return true; }
  if (path === '/x/connect' || path === '/x/back') {
    if (m !== 'GET') throw new Say('Only GET works here.', 405); if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); if (path === '/x/connect') { const to = tweets.x.connect(); res.writeHead(302, { ...HEAD, location: to, 'referrer-policy': 'no-referrer' }); res.end(); return true; }
    let say = 'The bot is connected. You can close this page.', code = 200; try { await tweets.x.connected({ code: q.get('code') ?? '', state: q.get('state') ?? '' }); } catch (e) { if (!(e instanceof Say)) throw e; say = e.message; code = e.code; }
    res.writeHead(code, { ...HEAD, 'content-type': 'text/plain; charset=utf-8', 'referrer-policy': 'no-referrer' }); res.end(say); return true;
  }
  return null;
}
/** everything about new apps that anybody may ask: [status, body], or null when the path is something else */
async function build(path, m, req, who) {
  if (path === '/builds') { if (m !== 'GET') throw new Say('Only GET works here.', 405); return [200, builds.list()]; }
  if (path === '/ideas' || path === '/report') {
    if (m !== 'POST') throw new Say('Send this with POST.', 405); const l = path === '/ideas' ? LIMITS.idea : LIMITS.report, full = () => { if (l.full(who)) throw new Say(path === '/ideas' ? 'You can send 3 ideas a day. Try again tomorrow.' : 'You can send 5 reports a day. Try again tomorrow.', 429); };
    if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); full(); const o = await read(req, 4096); full(); const a = path === '/ideas' ? [201, builds.idea(o)] : [200, builds.report(o)]; l.add(who); return a;
  }
  const p = path.match(/^\/ideas\/([0-9a-f]{16})$/); if (!p) return null; if (m !== 'GET') throw new Say('Only GET works here.', 405); const { id, text, by, at, state, app } = builds.oneIdea(p[1]); return [200, { id, text, by, at, state, ...(app && { app }) }];
}
/** everything about hard forks: [status, body, headers], or null when the path is something else */
async function split(path, m, req, who) {
  const get = () => { if (m !== 'GET') throw new Say('Only GET works here.', 405); }, tries = () => { if (m !== 'POST') throw new Say('Send this with POST.', 405); if (!LIMITS.tries.hit(who)) throw new Say('That is a lot of tries. Wait a minute.', 429); };
  if (path === '/splits') { get(); return [200, splits.list()]; }
  const old = path.match(/^\/c\/([a-z0-9-]{2,20})\/split$/); if (old) {
    const chain = () => { const c = find(old[1]); if (!c) throw new Say(`There is no chain called ${old[1]}.`, 404); return c; }, some = () => { if (LIMITS.split.full(who)) throw new Say('You can announce 3 hard forks a day. Try again tomorrow.', 429); }; if (m === 'GET') return [200, splits.can(chain())];
    tries(); some(); chain(); const o = await read(req, 300000); some(); if (!ready || stopping) throw new Say('The server is starting. Try again in a moment.', 503); const s = splits.announce(chain(), o); LIMITS.split.add(who); listed.at = 0; return [201, s];
  }
  const p = path.match(/^\/split\/([0-9a-f]{16})(?:\/(image|list\.json|prepare|fees|of\/([1-9A-HJ-NP-Za-km-z]{32,44})))?$/); if (!p) return null; const x = splits.one(p[1]), what = p[2];
  if (what === 'prepare') { tries(); return [200, await splits.prepare(x, await read(req, 12000))]; } if (what === 'fees') { tries(); return [200, await splits.fees(x)]; }
  get(); if (!what) { splits.poke(x); return [200, splits.show(x)]; } if (what === 'image') return [200, ...splits.image(x)]; if (what === 'list.json') return [200, heavy(who, splits.listFile(x)), { 'content-type': 'application/json; charset=utf-8' }]; return [200, splits.mine(x, p[3])];
}
/** which block has the signature for block n: itself, or a later one of the same maker. 0 = there was none yet */
function sealedBy(c, n, b) { if (b.seal) return n; if (!c.q || n < c.q.since) return 0; for (let k = n + 1; k <= Math.min(n + 64, c.height); k++) if (readBlock(c.file.raw(k - c.first).subarray(4)).seal === 'new') return k; return 0; }
/** somebody wants to make blocks */
function seat(req, res, c, q, who) {
  const key = String(q.key ?? ''), at = Number(q.at), sig = String(q.sig ?? ''), signer = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key) ? unb58(key) : null; if (signer?.length !== 32) throw new Say('The key of this browser is not right.');
  if (!Number.isInteger(at) || Math.abs(Date.now() - at) > 60000) throw new Say('The clock of this device is wrong, or this took too long. Try again.', 401);
  if (c.q && !engine.key(c.id, signer)) throw new Say(OLD_PAGE, 403); if (!said(signer, `fork: I am here to make blocks ${c.slug} ${at}`, sig)) throw new Say('The signature is not right.', 401);
  const pass = holders.pass(key); if (!pass) throw new Say('Sign in with your wallet first.', 401);
  const wait = c.turns.mayI(pass.wallet, who); res.writeHead(200, { ...HEAD, 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
  if (wait) return void res.end(`event: out\ndata: ${JSON.stringify({ why: 'You handed in a wrong block. You can come back later.', wait })}\n\n`);
  res.write(`event: hello\ndata: ${JSON.stringify(c.info())}\n\n`); const hum = setInterval(() => res.write(': here\n\n'), 20000); res.on('close', () => clearInterval(hum));
  c.turns.sit({ wallet: pass.wallet, key, who, res }); c.wake(); c.openVote(); c.startGas();
}
const server = createServer({ requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 65000, maxHeaderSize: 16384 }, (req, res) => { res.on('error', () => {}); answer(req, res).catch((e) => { if (!(e instanceof Say)) log('error', req.method, req.url?.slice(0, 200), e); if (res.headersSent) return res.destroy(); send(req, res, e instanceof Say ? e.code : 500, { error: e instanceof Say ? e.message : 'Something went wrong on the server.' }); }); });
server.maxConnections = 5000; server.on('clientError', (_, s) => { if (s.writable) s.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n'); });
server.listen(PORT, HOST, () => { log(`listening on http://${HOST}:${server.address().port}`); splits?.run(); load().then(() => { for (const c of chains.values()) if (!c.file.at.length) c.wake(); }).catch((e) => { log('cannot start', e); process.exit(1); }); });
function bye() { if (stopping) return; stopping = true; market?.stop(); bot?.stop(); layer?.stop(); if (tweets) tweets.stopped = true; for (const c of chains.values()) c.quit('The server is starting again. Try once more in a moment.'); for (const c of chains.values()) try { c.file.sync(); } catch (e) { log('could not save', c.slug, e.message); } server.close(async () => { await Promise.all([bot?.file.done(), tweets?.spend.file.done(), witness?.stop()]); log('stopped'); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGTERM', bye); process.on('SIGINT', bye);
