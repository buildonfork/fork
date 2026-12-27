// One signer of Layer 2. It needs nothing from Fork but the public blocks: it does every block of both chains again with its own engine, and signs a message only when its own copy has it. Anybody can run one:
//   API=https://chain.buildonfork.com DIR=./my-signer node signer.mjs
// Its key stays in DIR. It signs at most MOST base units a day in each direction, never twice, and nothing at all when the coins on the two sides do not match.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path';
import * as L from './lib/layer-kit.mjs'; import { readBlock, readTx, sha } from './lib/bytes.mjs'; import { Engine } from './lib/engine.mjs'; import { keep } from './lib/holders.mjs'; import { Tree, digestOf, idOf, signerOf } from './lib/signing.mjs'; import { safe } from './lib/store.mjs';
const E = process.env, API = (E.API || 'https://chain.buildonfork.com').replace(/\/+$/, ''), DIR = E.DIR || './signer', MOST = BigInt(E.MOST || 100000n * L.UNIT), DAY = 864e5, wait = (ms) => new Promise((r) => setTimeout(r, ms)), hex = (b) => Buffer.from(b).toString('hex');
mkdirSync(DIR, { recursive: true, mode: 0o700 }); const secret = keep(DIR, 'key'), me = hex(signerOf(secret)), book = join(DIR, 'signed.json'), wasm = new WebAssembly.Module(readFileSync(fileURLToPath(new URL('engine.wasm', import.meta.url))));
/** what it has signed: message -> day and amount. And the two chains it has seen first: later ones with the same name are strangers */
let past = { chains: {}, signed: {} }; try { past = JSON.parse(readFileSync(book, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; } const save = () => safe(book, Buffer.from(JSON.stringify(past)));
async function ask(path, body) { const r = await fetch(API + path, { signal: AbortSignal.timeout(20000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); if (!r.ok) throw new Error(`${path.split('?')[0]}: ${r.status}`); return r; }
const files = new Map(), engine = new Engine(wasm, { get: (print) => files.get(print) ?? null }), HOOK = Buffer.from(L.key(L.OUTBOX));

class Side {
  constructor(name, number) { this.name = name; this.number = number; this.at = 0; this.next = 1; /** messages by nonce, and the root of the tree with each of them */ this.sent = []; this.tree = new Tree(); /** ids of messages that arrived here */ this.done = new Set(); }
  async open(slug) { this.slug = slug; const i = await (await ask(`/c/${slug}`)).json(); this.at = engine.open(i.settings); const id = hex(engine.chainId(this.at)); if ((past.chains[this.name] ??= id) !== id) throw new Error(`${slug} is another chain than before`); save(); }
  account(a) { const b = engine.account(this.at, Buffer.from(L.key(a))); return b ? L.account(new Uint8Array(b)) : null; }
  /** all blocks that are new, every one done again */
  async follow() {
    for (;;) {
      const all = Buffer.from(await (await ask(`/c/${this.slug}/blocks?from=${this.next}&to=${this.next + 1999}`)).arrayBuffer()); if (!all.length) return;
      for (let o = 0; o + 4 <= all.length; ) { const z = all.readUInt32LE(o), raw = all.subarray(o + 4, o + 4 + z); o += 4 + z; const b = readBlock(raw), wrong = await this.check(raw, b); if (b.n !== this.next || wrong) throw Object.assign(new Error(`block ${this.next} of ${this.slug} is wrong (${wrong})`), { wrong: true }); this.next++; if (b.txs.length) this.note(b); }
    }
  }
  async check(raw, b) { for (const t of b.txs) { const x = readTx(t); if (x?.app === 'solana' && x.data[0] === 21) for (let i = 32; i < x.more.length; i += 64) { const print = x.more.toString('hex', i, i + 32); if (!files.has(print)) { const f = Buffer.from(await (await ask(`/file/${print}`)).arrayBuffer()); if (hex(sha(f)) !== print) return 'file'; files.set(print, f); } } } const list = [...files.values()]; for (let i = 0, r; ; i++) { r = engine.check(this.at, raw); if (r !== 9 || i > list.length) return r; } }
  note(b) {
    for (const raw of b.txs) { const t = readTx(raw); if (t?.app !== 'solana' || t.data[0] !== 20) continue; const x = L.read(new Uint8Array(t.more)); if (!x) continue;
      for (const k of x.keys) if (k.write) { const m = L.messageOf(this.account(k.key)); if (!m || m.nonce !== this.sent.length) continue; const id = idOf(m.bytes); this.tree.add(id); this.sent.push({ ...m, id: hex(id), root: this.tree.root() }); }
      for (const i of x.ixs) if (i.program === L.MAILBOX && i.data[0] === 1) { const z = new DataView(i.data.buffer, i.data.byteOffset).getUint32(1, true); this.done.add(hex(idOf(i.data.subarray(9 + z)))); } }
  }
}
const sides = { solana: new Side('solana', L.SOLANA_SIDE), chain: new Side('chain', L.CHAIN_SIDE) }, across = { solana: sides.chain, chain: sides.solana };
/** every coin on the chain is locked on the other side, and nothing more */
function match() { const open = (s) => s.sent.filter((m) => !across[s.name].done.has(m.id)).reduce((n, m) => n + m.amount, 0n); return L.amountOf(sides.solana.account(L.VAULT)) === L.supplyOf(sides.chain.account(L.COIN)) + open(sides.solana) + open(sides.chain); }
async function round() {
  const w = await (await ask(`/l2/wait?who=${me}`)).json(); if (!w.solana) return 2000; for (const s of Object.values(sides)) if (!s.at) await s.open(w[s.name]);
  // what arrived somewhere has left the other side before, so both are read until neither knows more than the other
  for (let i = 0; i < 4; i++) { await sides.solana.follow(); await sides.chain.follow(); if (Object.values(sides).every((s) => [...s.done].every((id) => across[s.name].sent.some((m) => m.id === id)))) break; }
  if (!w.open?.length) return 700; if (!match()) { console.error('signer', me.slice(0, 8), 'the two sides do not match, nothing is signed'); return 3000; }
  const today = Math.floor(Date.now() / DAY);
  for (const o of w.open) {
    const s = sides[o.side], m = s?.sent[o.nonce]; if (!m || !L.right(m, s.number) || across[o.side].done.has(m.id)) continue;
    if (!past.signed[m.id]) { if (o.side === 'solana' && w.paused) continue; const used = Object.values(past.signed).filter((q) => q.day === today && q.side === o.side).reduce((n, q) => n + BigInt(q.amount), 0n); if (used + m.amount > MOST) continue; past.signed[m.id] = { side: o.side, day: today, amount: String(m.amount) }; save(); }
    const d = digestOf(m.bytes, { hook: HOOK, root: m.root, index: m.nonce }); await ask('/l2/sign', { side: o.side, nonce: m.nonce, hook: hex(d.hook), root: hex(d.root), index: d.index, sig: hex(d.sign(secret)) });
  } return 300;
}
console.log(`signer ${me}`); for (;;) { let ms = 2000; try { ms = await round(); } catch (e) { console.error('signer', me.slice(0, 8), e.message); if (e.wrong || e instanceof WebAssembly.RuntimeError) process.exit(1); } await wait(ms); }
