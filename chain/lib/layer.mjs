// Layer 2, the server's part: it sets up the two chains of the test, starts the signers, and carries messages from one side to the other. It decides nothing: without two signers no coin moves. See docs/LAYER2.md
import { spawn } from 'node:child_process'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path';
import * as L from './layer-kit.mjs'; import { b58, readTx, unb58 } from './bytes.mjs'; import { Say } from './rules.mjs'; import { digestOf, idOf, metaOf } from './signing.mjs'; import { safe } from './store.mjs';
const HERE = fileURLToPath(new URL('..', import.meta.url)), DAY = 864e5, SO = { [L.MAILBOX]: 'mailbox', [L.ISM]: 'multisig_ism_message_id', [L.LOCK]: 'collateral', [L.MINTER]: 'synthetic', [L.NOOP]: 'noop' }, SIDES = ['solana', 'chain'], /** the signers only run while somebody moves coins, and this long after */ IDLE = 60000;
export const SLUGS = { solana: 'test-solana', chain: 'test-coin' }, COINS = 1000n * L.UNIT;
const across = (s) => (s === 'solana' ? 'chain' : 'solana'), dayOf = (t) => Math.floor(t / DAY), number = { solana: L.SOLANA_SIDE, chain: L.CHAIN_SIDE };
const NEW = { solana: { slug: SLUGS.solana, name: 'Solana copy', ticker: 'TESTSOL', message: 'A copy of Solana for the test of Layer 2. Nothing on it has a value.', about: 'The Solana side of the Layer 2 test: a copy on our server, not Solana itself.' }, chain: { slug: SLUGS.chain, name: 'Test Coin', ticker: 'TEST', message: 'The own chain of a test coin. Nothing on it has a value.', about: 'The own chain of the coin in the Layer 2 test.' } };

export class Layer {
  /** o: dir, files, engine(), fork (its key), chain(slug), create(o), up(), url (where the signers find this server), paused, most (coins a day), log */
  constructor(o) {
    Object.assign(this, o); this.most = BigInt(o.most ?? 100000) * L.UNIT; this.need = 2; /** actions a day on both chains together */ this.room ??= 10000; mkdirSync(this.dir, { recursive: true, mode: 0o700 }); this.reset(); this.busy = false; this.acted = 0;
    this.prints = Object.fromEntries(Object.entries(SO).map(([p, n]) => [p, this.files.put(readFileSync(join(HERE, 'l2', `${n}.so`)))]));
    /** the signers: name -> its program, its address, when we heard from it. The addresses never change after the set-up */ this.kids = [1, 2, 3].map((i) => ({ i, child: null, address: '', seen: 0, again: 0 })); try { JSON.parse(readFileSync(join(this.dir, 'signers.json'), 'utf8')).forEach((a, i) => { this.kids[i].address = a; }); } catch { /* not set up yet */ }
  }
  /** everything that is read out of the blocks. A server that starts again reads them again */
  reset() { /** side -> messages by nonce */ this.moves = { solana: [], chain: [] }; this.mint = ''; /** who got test coins, and on which day */ this.got = new Map(); this.byId = new Map(); this.early = new Map(); }
  has(slug) { return slug === SLUGS.solana || slug === SLUGS.chain; }
  side(slug) { return slug === SLUGS.solana ? 'solana' : 'chain'; }
  at(side) { return this.chain(SLUGS[side]); }
  account(side, address) { const c = this.at(side), b = c && this.engine().account(c.id, Buffer.from(L.key(address))); return b ? L.account(new Uint8Array(b)) : null; }

  /** a block of one of the two chains: who moved what, and what arrived. Everything in a block has worked */
  see(c, b) {
    const side = this.side(c.slug); for (const raw of b.txs) {
      const t = readTx(raw); if (t?.app !== 'solana' || t.data[0] !== 20) continue; const x = L.read(new Uint8Array(t.more)); if (!x) continue;
      const read = (a) => { const v = this.engine().account(c.id, Buffer.from(L.key(a))); return v ? L.account(new Uint8Array(v)) : null; };
      for (const i of x.ixs) {
        if (i.program === L.routerOf(number[side]) && i.data[8] === 1) for (const k of x.keys) { const m = k.write && L.messageOf(read(k.key)); if (!m || this.moves[side][m.nonce]) continue; const id = idOf(m.bytes).toString('hex'), v = { side, nonce: m.nonce, id, m, from: b58(t.signer), to: m.to, amount: m.amount, n: b.n, time: b.time, signed: new Map(), agreed: 0, done: 0, doneAt: 0, tries: 0, next: 0 }; const e = this.early.get(id); if (e) { v.done = e.n; v.doneAt = v.agreed = e.time; this.early.delete(id); } this.moves[side][m.nonce] = v; this.byId.set(id, v); this.acted = Date.now(); }
        if (i.program === L.MAILBOX && i.data[0] === 1) { const v = new DataView(i.data.buffer, i.data.byteOffset), z = v.getUint32(1, true), m = i.data.subarray(9 + z), id = idOf(m).toString('hex'), w = this.byId.get(id); /* while the server starts, the other chain may not be read yet */ if (w) { w.done = b.n; w.doneAt = b.time; w.agreed ||= b.time; } else this.early.set(id, { n: b.n, time: b.time }); }
        if (side === 'solana' && i.program === L.TOKEN && i.data[0] === 7) this.got.set(i.keys[1], dayOf(b.time)); if (side === 'solana' && i.program === L.TOKEN && i.data[0] === 20) this.mint ||= i.keys[0];
      }
    }
  }

  // ---- the set-up, once
  act(c, list) { const n = c.number(); return c.own(this.fork.solana(c.chainId, n, Buffer.from(L.write(this.fork.name, typeof list === 'function' ? list(L.once(this.fork.address, n)) : list, c.chainId)))); }
  async setUp() {
    for (const s of SIDES) if (!this.at(s)) { await this.create({ by: '1'.repeat(32), blockTime: 1, free: 40, pic: '', links: {}, parent: null, ...NEW[s] }); this.log('Layer 2: a new chain', SLUGS[s]); }
    for (const s of SIDES) { const c = this.at(s); if (!this.engine().world(c.id)) { for (const p of L.programsOf(number[s])) this.engine().file(this.files.get(this.prints[p])); await c.own(this.fork.solana(c.chainId, c.number(), Buffer.concat(L.programsOf(number[s]).flatMap((p) => [Buffer.from(L.key(p)), Buffer.from(this.prints[p], 'hex')])), true)); } }
    if (!this.mint) await this.act(this.at('solana'), (one) => L.newMint(this.fork.name, one)); if (this.kids.some((k) => !k.address)) return false;
    const set = this.kids.map((k) => Uint8Array.from(Buffer.from(k.address, 'hex'))); safe(join(this.dir, 'signers.json'), Buffer.from(JSON.stringify(this.kids.map((k) => k.address))));
    for (const s of SIDES) {
      const parts = L.setUp(number[s], this.fork.name, this.mint, set, this.need), p = L.routerOf(number[s]), owner = (a, at) => { const d = this.account(s, a)?.data; return d ? d[at] === 1 : null; };
      if (!this.account(s, L.OUTBOX)) await this.act(this.at(s), parts[0]); if (!this.account(s, L.tokenOf(p))) await this.act(this.at(s), parts[1]);
      // the last step gives every right away. Nobody can change the signers, the lock or the coin after it
      if (!this.closed(s)) { await this.act(this.at(s), parts[2]); this.log('Layer 2 is set up', SLUGS[s]); }
    } return true;
  }
  /** has Fork given its rights away? Read from the block that did it */
  closed(s) { const c = this.at(s); return !!c && c.busy.some((n) => c.blockTxs(n).some((raw) => { const t = readTx(raw), x = t?.app === 'solana' && t.data[0] === 20 && L.read(new Uint8Array(t.more)); return x && x.ixs.some((i) => i.program === L.ISM && i.data.length === 10 && i.data[8] === 3 && i.data[9] === 0); })); }

  // ---- the signers. Each one is a program of its own with its own key, and only comes with signatures. When nobody moves anything they rest
  start() {
    for (const k of this.kids) if (!k.child && Date.now() > k.again) {
      const child = spawn(process.execPath, [join(HERE, 'signer.mjs')], { env: { PATH: process.env.PATH, API: this.url, DIR: join(this.dir, `signer-${k.i}`), MOST: String(this.most) }, stdio: ['ignore', 'pipe', 'inherit'] }); k.child = child; k.again = Date.now() + 5000; let text = '';
      child.stdout.on('data', (d) => { text += d; const m = text.match(/^signer ([0-9a-f]{40})$/m); if (!m) { text = text.slice(-2000); return; } text = ''; if (k.address && k.address !== m[1]) { this.log('A SIGNER HAS ANOTHER KEY', k.i); return void child.kill(); } k.address = m[1]; k.seen = Date.now(); }); child.on('error', (e) => this.log('signer', k.i, e.message)); child.on('exit', () => { if (k.child === child) k.child = null; });
    }
  }
  rest() { for (const k of this.kids) { k.child?.kill(); k.child = null; k.again = 0; } }
  /** a signature comes in */
  sign(o) {
    const v = SIDES.includes(o?.side) && Number.isInteger(o.nonce) ? this.moves[o.side][o.nonce] : null, hex = (t, n) => typeof t === 'string' && t.length === n * 2 && /^[0-9a-f]+$/.test(t); if (!v || !hex(o.sig, 65) || !hex(o.root, 32) || !hex(o.hook, 32) || !Number.isInteger(o.index) || o.index < 0 || o.index > 0xffffffff) throw new Say('That is not a signature.');
    const d = digestOf(v.m.bytes, { hook: Buffer.from(o.hook, 'hex'), root: Buffer.from(o.root, 'hex'), index: o.index }), who = d.who(Buffer.from(o.sig, 'hex')), k = this.kids.find((x) => x.address === who); if (!k) throw new Say('This is not one of the signers.', 403);
    k.seen = Date.now(); if (!v.done) { v.signed.set(who, { d, sig: Buffer.from(o.sig, 'hex'), at: `${o.hook}${o.root}${o.index}` }); if (v.signed.size >= this.need) v.agreed ||= Date.now(); void this.carry(); } return { ok: true };
  }
  /** what still waits, for the signers */
  waiting(who) { const k = this.kids.find((x) => x.address === who); if (k) k.seen = Date.now(); return { paused: this.paused, solana: SLUGS.solana, chain: SLUGS.chain, open: SIDES.flatMap((s) => this.moves[s].filter((v) => !v.done && !v.signed.has(who)).map((v) => ({ side: s, nonce: v.nonce }))) }; }
  /** takes every message with enough signatures to the other side */
  async carry() {
    for (const s of SIDES) for (const v of this.moves[s]) {
      if (v.done || v.sending || v.next > Date.now() || v.signed.size < this.need) continue; const same = new Map(); for (const [a, x] of v.signed) same.set(x.at, [...(same.get(x.at) ?? []), [a, x]]); const l = [...same.values()].find((q) => q.length >= this.need); if (!l) continue;
      // in the order of the list that the security program has
      const use = l.sort((a, b) => this.kids.findIndex((k) => k.address === a[0]) - this.kids.findIndex((k) => k.address === b[0])).slice(0, this.need).map((q) => q[1]), to = this.at(across(s)); if (!to) continue; v.sending = true;
      this.act(to, L.arrive(number[across(s)], this.mint, this.fork.name, v.m.bytes, metaOf(use[0].d, use.map((x) => x.sig)), new Uint8Array(Buffer.from(v.id, 'hex')))).catch((e) => { v.tries++; v.next = Date.now() + Math.min(60000, 2000 * v.tries); this.log('Layer 2: a message did not arrive', s, v.nonce, e.message); }).finally(() => { v.sending = false; });
    }
  }
  async round() {
    if (this.busy || !this.up()) return; this.busy = true; try {
      const waits = SIDES.some((s) => this.moves[s].some((v) => !v.done)); if (!this.ready || waits || Date.now() - this.acted < IDLE) this.start(); else this.rest(); if (!this.ready) { this.ready = await this.setUp(); if (this.ready) this.acted = Date.now(); } if (this.ready) await this.carry();
    } catch (e) { this.log('Layer 2 waits', e.message); await new Promise((r) => setTimeout(r, 3000)); } finally { this.busy = false; }
  }
  stop() { this.rest(); }

  // ---- the page
  about(who) {
    if (!this.ready || SIDES.some((s) => !this.at(s))) return { on: false, soon: true }; const today = dayOf(Date.now()), sum = (l) => l.reduce((n, v) => n + v.amount, 0n), all = SIDES.flatMap((s) => this.moves[s]), open = (s) => sum(this.moves[s].filter((v) => !v.done)), used = (s) => sum(this.moves[s].filter((v) => v.agreed && dayOf(v.agreed) === today));
    const locked = L.amountOf(this.account('solana', L.VAULT)), supply = L.supplyOf(this.account('chain', L.COIN)), coming = open('solana'), going = open('chain'), c = (s) => ({ slug: SLUGS[s], id: this.at(s).chainId.toString('hex') });
    const own = who && this.places(who), mine = own && { solana: String(L.amountOf(this.account('solana', own.solana))), chain: String(L.amountOf(this.account('chain', own.chain))), got: this.got.get(own.solana) === today };
    return { on: true, coin: { name: NEW.chain.name, ticker: NEW.chain.ticker, mint: this.mint, places: L.PLACES }, solana: c('solana'), chain: c('chain'), locked: String(locked), supply: String(supply), coming: String(coming), going: String(going), match: locked === supply + coming + going, paused: this.paused, limit: { most: String(this.most), toChain: String(used('solana')), toSolana: String(used('chain')) }, need: this.need, resting: !this.kids.some((k) => k.child),
      signers: this.kids.map((k) => ({ address: `0x${k.address}`, seen: k.seen, up: Date.now() - k.seen < 15000 })), ...(mine && { mine }), moves: all.filter((v) => !who || v.from === who || v.to === who).sort((a, b) => b.time - a.time).slice(0, 20).map((v) => ({ side: v.side, nonce: v.nonce, from: v.from, to: v.to, amount: String(v.amount), n: v.n, time: v.time, signed: v.done ? Math.max(this.need, v.signed.size) : v.signed.size, done: v.done, doneAt: v.doneAt })) };
  }
  places(who) { return { solana: L.holding(who, this.mint, L.TOKEN), chain: L.holding(who, L.COIN, L.TOKEN22) }; }
  static who(a) { if (typeof a !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) || unb58(a)?.length !== 32) throw new Say('This is not an address.'); return a; }
  async coins(who) { if (!this.ready) throw new Say('The test is getting ready. Try again in a moment.', 503); const at = this.places(who).solana, day = dayOf(Date.now()); if (this.got.get(at) === day) throw new Say('You had your test coins today. There are new ones tomorrow.', 429); this.got.set(at, day); this.acted = Date.now(); try { return { n: await this.act(this.at('solana'), [L.openHolding(this.fork.name, who, this.mint, L.TOKEN), L.mintTo(this.mint, who, this.fork.name, COINS)]) }; } catch (e) { this.got.delete(at); throw e; } }
  /** Of all that is possible on such a chain people only do two things here: send coins, and move them to the other side. Everything else is refused before it takes room */
  door(c, t) {
    const no = () => { throw new Say('That is not something this test can do.'); }; if (!this.ready || !this.has(c.slug) || t.data[0] !== 20) no(); const side = this.side(c.slug), x = L.read(new Uint8Array(t.more)), who = b58(t.signer); if (!x || x.signers[0] !== who) no();
    const stamp = L.key(x.stamp), n = t.stamp.readBigUInt64LE(24), mint = side === 'solana' ? this.mint : L.COIN, program = side === 'solana' ? L.TOKEN : L.TOKEN22, p = L.routerOf(number[side]), [i] = x.ixs, big = (d, at) => new DataView(d.buffer, d.byteOffset).getBigUint64(at, true); let same, amount;
    try { if (x.ixs.length === 1 && i.program === p && i.data.length === 77) { amount = big(i.data, 45); same = L.write(who, [L.move(number[side], this.mint, who, b58(i.data.subarray(13, 45)), amount, L.once(t.signer, n))], stamp); if (side === 'solana' && this.paused) throw new Say('Moving coins onto the chain is paused. Taking them back still works.', 403); if (amount > this.most) throw new Say('That is more than the limit for one day.'); } else if (x.ixs.length === 2 && x.ixs[1].program === program && x.ixs[1].data.length === 10) { amount = big(x.ixs[1].data, 1); same = L.write(who, L.give(who, i.keys[2], mint, program, amount), stamp); } } catch (e) { if (e instanceof Say) throw e; }
    if (!same || amount <= 0n || !Buffer.from(same).equals(t.more)) no(); const back = side === 'chain' && x.ixs.length === 1;
    // every action takes 4 KB of the disk forever. Taking coins back never counts
    const day = dayOf(Date.now()); if (this.today?.day !== day) this.today = { day, n: 0 }; if (!back && this.today.n >= this.room) throw new Say('The test is full for today. Taking coins back still works.', 429); const have = L.amountOf(this.account(side, this.places(who)[side])); if (have < amount) throw new Say('You do not have that many test coins here.'); if (!back) this.today.n++; this.acted = Date.now();
  }
}
