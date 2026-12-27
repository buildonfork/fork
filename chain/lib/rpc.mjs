// Every chain answers like a Solana network (JSON-RPC), so tools made for Solana can read it, explorer.solana.com too. Read only.
// Nothing is made up: what a Fork chain does not have is 0, null or an empty list. See docs/LAYER2.md
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs';
import { APPS, SEAL, b58, readBlock, sha, unb58 } from './bytes.mjs'; import * as L from './layer-kit.mjs';
/** most requests in one list, blocks in one getBlocks, rows of a history, addresses at once, accounts of a program, and bytes of blocks and accounts in one answer */
const LIST = 20, RANGE = 1000, ROWS = 100, MANY = 100, OWNED = 200, BYTES = 6 << 20;
/** the version of Solana's engine inside ours: chain/engine/Cargo.lock */
const VERSION = '4.3.2';
/** A Fork chain has no epochs: nothing happens at the end of one. Tools ask for them, so blocks are counted in Solana's usual pieces */
const EPOCH = 432_000;
const DOOR = 'This door is read only. Actions on a Fork chain need a quantum-safe signature.';
class No extends Error { constructor(code, text) { super(text); this.code = code; } }
const bad = (t) => { throw new No(-32602, t); }, rest = () => new Promise((f) => setImmediate(f)), le = (b, at) => b.readBigUInt64LE(at), own = (o, k) => Object.hasOwn(o, k);

// ---- an action, the way Solana writes it
const SOLANA = sha('fork app solana');
/** The id of an action in Solana's world: 64 bytes in base58, tools refuse anything else. With an old signature it is that signature.
 *  A quantum-safe one has 2,420 bytes, and the same words can be signed in many ways, so the id is sha512 of what was signed: byte 65 to the end of the message */
export const sigOf = (tx) => { const end = 203 + tx[202]; return b58(tx.length > end ? createHash('sha512').update(tx.subarray(65, end)).digest() : tx.subarray(1, 65)); };
/** An action of an app is a transaction of Solana itself, up to the end of its message. Behind an action of `solana` stands a whole one: that is the one to show */
function open(tx) {
  const end = 203 + tx[202], big = tx[203] === 20 && tx.subarray(133, 165).equals(SOLANA) && tx.length > end + SEAL; let raw = big ? tx.subarray(end, tx.length - SEAL) : tx.subarray(0, end), t = L.read(raw); if (!t) { raw = tx.subarray(0, end); t = L.read(raw); }
  return { sig: sigOf(tx), raw, t, layer: big, /** signatures are counted in one byte: there are never 128 */ version: raw[1 + raw[0] * 64] & 128 ? 0 : 'legacy' };
}
const ui = (n, places) => { const t = String(n).padStart(places + 1, '0'), a = t.slice(0, t.length - places), z = places ? t.slice(-places).replace(/0+$/, '') : ''; return z ? `${a}.${z}` : a; };
const much = (n, decimals) => ({ amount: String(n), decimals, uiAmount: Number(ui(n, decimals)), uiAmountString: ui(n, decimals) });
const TOKENS = { [L.TOKEN]: 'spl-token', [L.TOKEN22]: 'spl-token-2022' };
/** the instructions people use, in words, as a Solana server gives them. null = the tool gets the bytes */
function words({ program, keys: k, data }) {
  const d = Buffer.from(data), is = (label, type, info) => ({ program: label, programId: program, parsed: { type, info }, stackHeight: 1 }), key = (at) => b58(d.subarray(at, at + 32));
  if (program === L.SYSTEM && d.length >= 12) { if (d.readUInt32LE(0) === 2 && d.length === 12 && k.length === 2) return is('system', 'transfer', { source: k[0], destination: k[1], lamports: Number(le(d, 4)) }); if (d.readUInt32LE(0) === 0 && d.length === 52 && k.length === 2) return is('system', 'createAccount', { source: k[0], newAccount: k[1], lamports: Number(le(d, 4)), space: Number(le(d, 12)), owner: key(20) }); }
  if (program === L.ATA && k.length === 6 && (!d.length || (d.length === 1 && d[0] < 2))) return is('spl-associated-token-account', d[0] ? 'createIdempotent' : 'create', { source: k[0], account: k[1], wallet: k[2], mint: k[3], systemProgram: k[4], tokenProgram: k[5] });
  const label = own(TOKENS, program) && TOKENS[program]; if (!label || !d.length) return null; const n = d.length > 8 ? le(d, 1) : 0n, amount = String(n), fits = (keys, bytes) => k.length === keys && d.length === bytes;
  if (d[0] === 3 && fits(3, 9)) return is(label, 'transfer', { source: k[0], destination: k[1], authority: k[2], amount });
  if (d[0] === 7 && fits(3, 9)) return is(label, 'mintTo', { mint: k[0], account: k[1], mintAuthority: k[2], amount });
  if (d[0] === 8 && fits(3, 9)) return is(label, 'burn', { account: k[0], mint: k[1], authority: k[2], amount });
  if (d[0] === 9 && fits(3, 1)) return is(label, 'closeAccount', { account: k[0], destination: k[1], owner: k[2] });
  if (d[0] === 12 && fits(4, 10)) return is(label, 'transferChecked', { source: k[0], mint: k[1], destination: k[2], authority: k[3], tokenAmount: much(n, d[9]) });
  if (d[0] === 14 && fits(3, 10)) return is(label, 'mintToChecked', { mint: k[0], account: k[1], mintAuthority: k[2], tokenAmount: much(n, d[9]) });
  if (d[0] === 15 && fits(3, 10)) return is(label, 'burnChecked', { account: k[0], mint: k[1], authority: k[2], tokenAmount: much(n, d[9]) });
  if (d[0] === 20 && k.length === 1 && d.length >= 35) return is(label, 'initializeMint2', { mint: k[0], decimals: d[1], mintAuthority: key(2), ...(d[34] === 1 && d.length === 67 && { freezeAuthority: key(35) }) });
  return null;
}
const who = (t) => t.keys.map((k) => ({ pubkey: k.key, signer: k.signer, source: 'transaction', writable: k.write }));
function shape(o, encoding) {
  const { t, raw } = o, v0 = o.version === 0 && { addressTableLookups: [] }; if (encoding === 'base64' || encoding === 'base58') { const b = Buffer.from(raw); unb58(o.sig).copy(b, 1); return encoding === 'base64' ? [b.toString('base64'), 'base64'] : [b58(b), 'base58']; }
  // the places of the other signatures are empty: one-time addresses, proven by the signature of the action
  const signatures = t.signers.map((_, i) => (i ? b58(Buffer.alloc(64)) : o.sig)), at = new Map(t.keys.map((k, i) => [k.key, i])), count = (f) => t.keys.filter(f).length;
  if (encoding === 'jsonParsed') return { signatures, message: { accountKeys: who(t), recentBlockhash: t.stamp, instructions: t.ixs.map((i) => words(i) ?? { programId: i.program, accounts: i.keys, data: b58(i.data), stackHeight: 1 }), ...v0 } };
  return { signatures, message: { header: { numRequiredSignatures: t.signers.length, numReadonlySignedAccounts: count((k) => k.signer && !k.write), numReadonlyUnsignedAccounts: count((k) => !k.signer && !k.write) }, accountKeys: t.keys.map((k) => k.key), recentBlockhash: t.stamp, instructions: t.ixs.map((i) => ({ programIdIndex: at.get(i.program), accounts: i.keys.map((k) => at.get(k)), data: b58(i.data), stackHeight: 1 })), ...v0 } };
}
/** An action that fails never gets into a block, so all of them went well. There are no fees and no balances. What a chain does not write down (logs, inner instructions, coins before and after) is null: "not recorded" */
const meta = (o) => { const none = o.t.keys.map(() => 0); return { err: null, status: { Ok: null }, fee: 0, preBalances: none, postBalances: none, innerInstructions: null, logMessages: null, preTokenBalances: null, postTokenBalances: null, rewards: null, loadedAddresses: { writable: [], readonly: [] } }; };

// ---- accounts
const LOADER = 'BPFLoader2111111111111111111111111111111111', LOADER3 = 'BPFLoaderUpgradeab1e11111111111111111111111', NEVER = JSON.rawJSON('18446744073709551615'), /** what the engine asks for an account of this size: its rent account says 2,575 a byte */ rent = (bytes) => (128 + bytes) * 2575;
/** the old apps: address of the program and of the state -> its number in the engine */
const PROGRAMS = new Map(APPS.slice(0, 4).map((a, i) => [sha('fork app ' + a).toString('hex'), i])), STATES = new Map(APPS.slice(0, 4).map((a, i) => [sha('fork state ' + a).toString('hex'), i])), codes = new Map();
const code = (i) => { if (!codes.has(i)) { let b = null; try { b = readFileSync(new URL(`../apps/built/${APPS[i]}.so`, import.meta.url)); } catch { /* not here: then the account is not shown */ } codes.set(i, b); } return codes.get(i); };
/** Solana's own fields of a program. since: the block in which Fork took the programs in, because the engine writes a number there that is no block. null = something else */
function loaded(a, since) {
  const d = a.data, is = (type, info) => ({ program: 'bpf-upgradeable-loader', parsed: { type, info }, space: d.length }); if (a.owner !== LOADER3) return null; if (d.length === 36 && d.readUInt32LE(0) === 2) return is('program', { programData: b58(d.subarray(4)) });
  return d.length > 45 && d.readUInt32LE(0) === 3 ? is('programData', { authority: d[12] === 1 ? b58(d.subarray(13, 45)) : null, data: [d.toString('base64', 45), 'base64'], slot: since }) : null;
}
/** Solana's own fields of a token account or a coin. null = neither */
function token(a, decimalsOf) {
  const d = a.data, program = own(TOKENS, a.owner) ? TOKENS[a.owner] : null, more = a.owner === L.TOKEN22 && d.length > 165 && d.length !== 355; if (!program) return null;
  const maybe = (at) => (d.readUInt32LE(at) === 1 ? b58(d.subarray(at + 4, at + 36)) : null), extensions = more ? extras(d) : [], is = (type, info) => ({ program, parsed: { type, info: { ...info, ...(more && { extensions }) } }, space: d.length });
  if (d.length === 82 || (more && d[165] === 1)) return d[45] === 1 ? is('mint', { decimals: d[44], freezeAuthority: maybe(46), isInitialized: true, mintAuthority: maybe(0), supply: String(le(d, 36)) }) : null;
  if (!(d.length === 165 || (more && d[165] === 2)) || !d[108] || d[108] > 2) return null;
  const mint = b58(d.subarray(0, 32)), places = decimalsOf(mint), native = d.readUInt32LE(109) === 1, delegate = maybe(72), close = maybe(129); if (places === null) return null;
  return is('account', { isNative: native, mint, owner: b58(d.subarray(32, 64)), state: d[108] === 1 ? 'initialized' : 'frozen', tokenAmount: much(le(d, 64), places), ...(delegate && { delegate, delegatedAmount: much(le(d, 121), places) }), ...(close && { closeAuthority: close }), ...(native && { rentExemptReserve: much(le(d, 113), places) }) });
}
/** what stands behind a Token-2022 account */
function extras(d) {
  const l = [], key = (at) => { const k = d.subarray(at, at + 32); return k.some((v) => v) ? b58(k) : null; };
  for (let at = 166; at + 4 <= d.length;) {
    const type = d.readUInt16LE(at), size = d.readUInt16LE(at + 2), from = at + 4; at = from + size; if (!type || at > d.length) break;
    if (type === 7) l.push({ extension: 'immutableOwner' }); else if (type === 18 && size === 64) l.push({ extension: 'metadataPointer', state: { authority: key(from), metadataAddress: key(from + 32) } });
    else if (type === 19) { try { let i = from + 64; const text = () => { const n = d.readUInt32LE(i); if (i + 4 + n > at) throw 0; return d.toString('utf8', i + 4, (i += 4 + n)); }, name = text(), symbol = text(), uri = text(), n = d.readUInt32LE(i), additionalMetadata = []; i += 4; for (let j = 0; j < n; j++) additionalMetadata.push([text(), text()]); l.push({ extension: 'tokenMetadata', state: { updateAuthority: key(from), mint: key(from + 32), name, symbol, uri, additionalMetadata } }); } catch { l.push({ extension: 'unparseableExtension' }); } }
    else l.push({ extension: 'unparseableExtension' });
  }
  return l;
}

// ---- what is in a chain. Made from the blocks with actions the first time somebody asks, and it grows with the chain
class Index {
  constructor(c, engine) { this.c = c; this.engine = engine; /** so many of c.busy are in here */ this.upTo = 0; /** {sig, n, i, time}, oldest first */ this.list = []; this.sigs = new Map(); /** address -> places in the list */ this.of = new Map(); /** token account -> {mint, owner, amount}. null = nobody asked yet */ this.held = null; /** accounts that could have changed since then */ this.dirty = new Set(); this.jobs = {}; this.samples = { at: -1, list: [] }; this.rows = new Map(); /** the block in which Fork took in Solana's programs */ this.opened = c.first; }
  /** two visitors at once wait for the same work */
  #once(name, f) { return (this.jobs[name] ??= f().finally(() => { delete this.jobs[name]; })); }
  get #behind() { const { c } = this; return this.upTo < c.busy.length && c.busy[this.upTo] <= c.height; }
  async ready() { while (this.#behind) await this.#once('blocks', async () => { for (let n = 1; this.#behind; n++) { this.#add(this.c.busy[this.upTo]); this.upTo++; if (n % 40 === 0) await rest(); } }); return this; }
  #add(n) {
    const b = readBlock(this.c.file.raw(n - this.c.first).subarray(4)), all = b.txs.map(open);
    if (b.txs.some((t) => t[203] === 21 && t.subarray(133, 165).equals(SOLANA))) this.opened = n;
    all.forEach((o, i) => { const at = this.list.push({ sig: o.sig, n, i, time: Math.floor(b.time / 1000) }) - 1; this.sigs.set(o.sig, at); for (const k of o.t.keys) { const l = this.of.get(k.key); if (l) l.push(at); else this.of.set(k.key, [at]); if (o.layer && k.write) this.dirty.add(k.key); } });
  }
  /** how many actions are in the blocks before block n */
  before(n) { let a = 0, z = this.list.length; while (a < z) { const m = (a + z) >> 1; if (this.list[m].n < n) a = m + 1; else z = m; } return a; }
  /** Every token account of the chain. A program can only change accounts that its transaction names, so after the first time only those are looked at again */
  async tokens() {
    await this.ready(); const e = this.engine(), { id } = this.c; if (!this.held) { if (!e.world(id)) return new Map(); this.held = new Map(); for (const p of Object.keys(TOKENS)) for (const a of e.owned(id, unb58(p))) this.dirty.add(a); }
    while (this.dirty.size) await this.#once('tokens', async () => { let n = 0; for (const a of [...this.dirty]) { const b = e.account(id, unb58(a)), x = b && L.account(b), d = x?.data; if (x && own(TOKENS, x.owner) && (d.length === 165 || (d.length > 165 && d.length !== 355 && d[165] === 2)) && d[108]) this.held.set(a, { mint: b58(d.subarray(0, 32)), owner: b58(d.subarray(32, 64)), amount: le(d, 64) }); else this.held.delete(a); this.dirty.delete(a); if (++n % 500 === 0) await rest(); } });
    return this.held;
  }
}

export class Rpc {
  /** chain(slug): the live Chain of server.mjs or null. engine(): the Engine */
  constructor({ chain, engine, log = () => {} }) { this.chain = chain; this.engine = engine; this.log = log; /** slug -> Index, the one that was used last at the end */ this.kept = new Map(); }
  /** body: what JSON.parse made of the request, one or a list. Never throws */
  async answer(slug, body) {
    try {
      const c = this.chain(slug), room = { left: BYTES }; if (!Array.isArray(body)) return await this.#one(c, slug, body, room);
      if (!body.length || body.length > LIST) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: `A list needs 1 to ${LIST} requests.` } };
      const l = []; for (const q of body) { l.push(await this.#one(c, slug, q, room)); await rest(); } return l;
    } catch (e) { this.log('rpc:', e?.message); return { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Something went wrong here.' } }; }
  }
  async #one(c, slug, q, room) {
    const id = ['string', 'number'].includes(typeof q?.id) ? q.id : null, not = (code, message) => ({ jsonrpc: '2.0', error: { code, message }, id });
    if (!q || typeof q !== 'object' || Array.isArray(q) || typeof q.method !== 'string') return not(-32600, 'This is not a request.'); if (!c) return not(-32000, 'There is no chain with this name.');
    if (!own(METHODS, q.method)) return not(-32601, 'Method not found'); const p = q.params ?? []; if (!Array.isArray(p)) return not(-32602, 'The params have to be a list.');
    try {
      const x = this.#index(slug, c), o = p.find((v) => v && typeof v === 'object' && !Array.isArray(v) && 'minContextSlot' in v); if (o && !(o.minContextSlot <= c.height)) throw new No(-32016, 'Minimum context slot has not been reached');
      return { jsonrpc: '2.0', result: await METHODS[q.method].call(new Ask(c, x, this.engine(), room), ...p), id };
    } catch (e) { if (e instanceof No) return not(e.code, e.message); this.log(`rpc: ${slug} ${q.method}:`, e?.message); return not(-32603, 'Something went wrong here.'); }
  }
  /** after a restart there are new Chains: the index of an old one is thrown away. Only the 24 chains that were asked for last keep theirs */
  #index(slug, c) { let x = this.kept.get(slug); this.kept.delete(slug); if (!x || x.c !== c || x.upTo > c.busy.length) x = new Index(c, this.engine); this.kept.set(slug, x); if (this.kept.size > 24) this.kept.delete(this.kept.keys().next().value); return x; }
}

// ---- one question. Everything in it comes from a stranger
const whole = (v, name = 'number') => (Number.isSafeInteger(v) && v >= 0 ? v : bad(`Invalid params: ${name} has to be a whole number.`));
const bytes = (v, size, name) => { const b = typeof v === 'string' && v.length >= size && v.length <= Math.ceil(size * 1.4) ? unb58(v) : null; return b?.length === size ? b : bad(`Invalid param: this is not ${name}.`); };
const address = (v) => bytes(v, 32, 'an address'), signature = (v) => { bytes(v, 64, 'a signature'); return v; };
const options = (v) => (v === undefined || v === null ? {} : typeof v === 'object' && !Array.isArray(v) ? v : bad('Invalid params: the settings have to be an object.'));
const oneOf = (v, l, name) => (l.includes(v) ? v : bad(`Invalid params: ${name} has to be one of ${l.join(', ')}.`));
class Ask {
  constructor(c, x, e, room) { this.c = c; this.x = x; this.e = e; this.room = room; }
  /** an answer never gets bigger than a few MB, whatever somebody puts into a list */
  spend(n) { if ((this.room.left -= n) < 0) throw new No(-32005, 'This answer would be too big. Ask for less at once.'); }
  now(value) { return { context: { apiVersion: VERSION, slot: this.c.height }, value }; }
  block(n) {
    const { c } = this; if (whole(n, 'the block') > c.height) throw new No(-32004, `Block not available for slot ${n}`); if (n < c.first) throw new No(-32001, `Block ${n} cleaned up, does not exist on node. First available block: ${c.first}`);
    const raw = c.file.raw(n - c.first).subarray(4), b = readBlock(raw); return { ...b, size: raw.length, parent: raw.subarray(16, 48) };
  }
  timeAt(i) { return Number(this.c.file.raw(i).readBigInt64LE(12)); }
  /** {lamports, runs, owner, data} or null. A person has no account: the engine never keeps one for a key */
  look(key) {
    const { c, e } = this, b = e.account(c.id, key); if (b) return { lamports: Number(le(b, 0)), runs: b[8] === 1, owner: b58(b.subarray(9, 41)), data: b.subarray(41) }; const h = key.toString('hex');
    const state = (data, program) => data && { lamports: 1_000_000_000, runs: false, owner: b58(Buffer.from(program, 'hex')), data }, program = (data) => data && { lamports: rent(data.length), runs: true, owner: LOADER, data };
    if (STATES.has(h)) { const i = STATES.get(h); return state(e.read(c.id, i), sha('fork app ' + APPS[i])); } if (PROGRAMS.has(h)) { const i = PROGRAMS.get(h); return e.read(c.id, i) ? program(code(i)) : null; }
    for (const [at, a] of c.programs ?? []) if (at === h || a.state === h) { const n = e.apps(c.id).find((v) => v.id === a.id); return !n ? null : at === h ? program(e.files?.get(n.program) ?? null) : state(e.state(c.id, n.i), at); } return null;
  }
  mint(key) { const a = this.look(key), t = a && token(a, () => 0); return t?.parsed.type === 'mint' ? t.parsed.info : null; }
  show(a, o) {
    if (!a) return null; const encoding = oneOf(o.encoding ?? 'base64', ['base58', 'base64', 'base64+zstd', 'jsonParsed'], 'encoding'); let d = a.data; const parsed = encoding === 'jsonParsed' ? token(a, (m) => this.mint(unb58(m))?.decimals ?? null) ?? loaded(a, this.x.opened) : null; if (parsed) this.spend(d.length * 1.4 + 700);
    if (o.dataSlice !== undefined && o.dataSlice !== null) { const s = options(o.dataSlice), from = whole(s.offset, 'offset'); d = d.subarray(from, from + whole(s.length, 'length')); } if (!parsed) this.spend(d.length * 1.4 + 300);
    if (encoding === 'base58' && d.length > 128) bad('Encoded binary (base 58) data should be less than 128 bytes, please use Base64 encoding.');
    return { data: parsed ?? (encoding === 'base58' ? [b58(d), 'base58'] : [d.toString('base64'), 'base64']), executable: a.runs, lamports: a.lamports, owner: a.owner, rentEpoch: NEVER, space: a.data.length };
  }
  /** the coin of a token question, or a clear no */
  coin(v) { return this.mint(address(v)) ?? bad('Invalid param: not a Token mint'); }
  sample(limit) {
    const { c, x } = this; if (x.samples.at !== c.height) {
      // One piece = 60 seconds, counted back from the newest block and not from now: tools cannot show a chain that has slept for an hour. A minute in which it slept is in the list with 0 blocks
      const list = [], first = c.first; let hi = c.height - first, last = hi < 0 ? 0 : this.timeAt(hi), step = 1; for (let end = last; hi >= 0 && list.length < 720; end -= 60_000) {
        const edge = end - 60_000, slot = first + hi; if (last <= edge) { list.push({ slot, numSlots: 0, numTransactions: 0, numNonVoteTransactions: 0, samplePeriodSecs: 60 }); continue; }
        // the first block of this minute: big steps back, then the middle again and again. Every step reads one block
        let z = hi, a; for (;;) { a = Math.max(-1, z - step); if (a < 0 || this.timeAt(a) <= edge) break; z = a; step *= 2; } while (z - a > 1) { const m = (a + z) >> 1; if (this.timeAt(m) > edge) z = m; else a = m; }
        const n = x.before(slot + 1) - x.before(first + z); step = hi - z + 1; list.push({ slot, numSlots: step, numTransactions: n, numNonVoteTransactions: n, samplePeriodSecs: z ? 60 : Math.min(60, Math.max(1, Math.ceil((end - Math.max(edge, c.s.born)) / 1000))) }); hi = z - 1; if (hi >= 0) last = this.timeAt(hi);
      } x.samples = { at: c.height, list };
    } return x.samples.list.slice(0, limit);
  }
  encoded(o) { return oneOf((typeof o === 'string' ? o : options(o).encoding) ?? 'json', ['json', 'jsonParsed', 'base64', 'base58'], 'encoding'); }
  /** a transaction with everything around it */
  full(tx, encoding, most) { const o = open(tx); if (o.version === 0 && most !== 0) throw new No(-32015, 'Transaction version (0) is not supported by the requesting client. Please try the request again with the following configuration parameter: "maxSupportedTransactionVersion": 0'); return { meta: meta(o), transaction: encoding === 'accounts' ? { accountKeys: who(o.t), signatures: shape(o, 'json').signatures } : shape(o, encoding), version: o.version }; }
}

/** `this` is an Ask. A name that is not in here answers "Method not found", and the explorer then goes another way */
const METHODS = {
  getHealth: () => 'ok', getVersion: () => ({ 'solana-core': VERSION, 'feature-set': null }),
  /** the id of the chain. It is the parent of its first block, like the genesis hash on Solana */
  getGenesisHash() { return b58(this.c.chainId); },
  getSlot() { return this.c.height; }, getBlockHeight() { return this.c.height; }, getFirstAvailableBlock() { return this.c.first; }, minimumLedgerSlot() { return this.c.first; },
  async getTransactionCount() { return (await this.x.ready()).list.length; },
  async getEpochInfo() { const n = this.c.height; return { absoluteSlot: n, blockHeight: n, epoch: Math.floor(n / EPOCH), slotIndex: n % EPOCH, slotsInEpoch: EPOCH, transactionCount: (await this.x.ready()).list.length }; },
  getEpochSchedule: () => ({ slotsPerEpoch: EPOCH, leaderScheduleSlotOffset: EPOCH, warmup: false, firstNormalEpoch: 0, firstNormalSlot: 0 }),
  async getRecentPerformanceSamples(limit = 720) { if (whole(limit, 'the limit') > 720) bad('Invalid limit; max 720'); await this.x.ready(); return this.sample(limit); },
  getBlockTime(n) { return Math.floor(this.block(n).time / 1000); },
  getBlocks(from, to) { const end = typeof to === 'number' ? whole(to, 'the end') : whole(from, 'the start') + RANGE - 1; if (end - whole(from, 'the start') >= RANGE) bad(`Slot range too large; max ${RANGE}`); return range(this.c, from, end); },
  getBlocksWithLimit(from, limit) { if (whole(limit, 'the limit') > RANGE) bad(`Limit too large; max ${RANGE}`); return range(this.c, from, whole(from, 'the start') + limit - 1); },
  getBlock(n, o) {
    const b = this.block(n), all = typeof o === 'string' ? {} : options(o), encoding = this.encoded(o), detail = oneOf(all.transactionDetails ?? 'full', ['full', 'accounts', 'signatures', 'none'], 'transactionDetails'); if (detail === 'full' || detail === 'accounts') this.spend(b.size * 1.5 + b.txs.length * 1200); else if (detail === 'signatures') this.spend(b.txs.length * 100);
    return { blockHeight: b.n, blockTime: Math.floor(b.time / 1000), blockhash: b58(Buffer.from(b.hash, 'hex')), parentSlot: b.n - 1, previousBlockhash: b58(b.parent), ...(all.rewards !== false && { rewards: [] }), ...(detail === 'signatures' ? { signatures: b.txs.map(sigOf) } : detail !== 'none' && { transactions: b.txs.map((t) => this.full(t, detail === 'accounts' ? detail : encoding, all.maxSupportedTransactionVersion)) }) };
  },
  /** who made these blocks: the holder in whose browser it was made, or else the address that signs for Fork's server */
  getSlotLeaders(from, limit) { if (!whole(limit, 'the limit') || limit > MANY) bad(`Invalid limit; max ${MANY}`); const guard = this.c.q?.guard?.some((v) => v) ? b58(this.c.q.guard) : ''; return Array.from({ length: limit }, (_, i) => this.block(whole(from, 'the start') + i).maker || guard || bad('Nobody is written down as the maker of this block.')); },
  async getTransaction(sig, o) { signature(sig); const encoding = this.encoded(o), x = await this.x.ready(), at = x.sigs.get(sig); if (at === undefined) return null; const { n, i, time } = x.list[at], tx = this.block(n).txs[i]; this.spend(tx.length * 3 + 1200); return { slot: n, transactionIndex: i, blockTime: time, ...this.full(tx, encoding, typeof o === 'string' ? undefined : o?.maxSupportedTransactionVersion) }; },
  async getSignatureStatuses(l) { if (!Array.isArray(l) || l.length > 256) bad('Invalid params: a list of at most 256 signatures.'); l.forEach(signature); const x = await this.x.ready(); return this.now(l.map((s) => { const at = x.sigs.get(s); return at === undefined ? null : { slot: x.list[at].n, confirmations: null, err: null, status: { Ok: null }, confirmationStatus: 'finalized' }; })); },
  /** newest first, at most 100 */
  async getSignaturesForAddress(a, o) {
    address(a); const { limit = ROWS, before, until } = options(o), most = Math.min(ROWS, whole(limit, 'the limit')); if (limit < 1 || limit > 1000) bad('Invalid limit; max 1000'); for (const s of [before, until]) if (s !== undefined && s !== null) signature(s);
    const x = await this.x.ready(), l = x.of.get(a) ?? [], end = before ? x.sigs.get(before) ?? -1 : Infinity, stop = until ? x.sigs.get(until) ?? -1 : -1, rows = []; let i = l.length; if (before) { let lo = 0; while (lo < i) { const m = (lo + i) >> 1; if (l[m] < end) lo = m + 1; else i = m; } }
    while (i-- > 0 && rows.length < most && l[i] > stop) { const e = x.list[l[i]]; rows.push({ signature: e.sig, slot: e.n, transactionIndex: e.i, blockTime: e.time, err: null, memo: null, confirmationStatus: 'finalized' }); } return rows;
  },
  async getAccountInfo(a, o) { address(a); await this.x.ready(); return this.now(this.show(this.look(address(a)), options(o))); },
  async getMultipleAccounts(l, o) { if (!Array.isArray(l) || l.length > MANY) bad(`Too many inputs provided; max ${MANY}`); const all = l.map(address), how = options(o); await this.x.ready(); return this.now(all.map((a) => this.show(this.look(a), how))); },
  getBalance(a) { return this.now(this.look(address(a))?.lamports ?? 0); },
  /** the state of an app has one account. The token programs have too many to hand out */
  async getProgramAccounts(a, o) {
    const key = address(a), how = options(o), { c, e, x } = this, filters = how.filters ?? []; if (!Array.isArray(filters) || filters.length > 4) bad('Too many filters provided; max 4'); const tests = filters.map(filter);
    const known = e.world(c.id)?.programs.some((p) => p.address === a) || a === L.SYSTEM || own(TOKENS, a); let l = [];
    if (own(TOKENS, a) && (await x.tokens()).size > OWNED) throw new No(-32010, 'This program has too many accounts here for one answer.');
    // looking for them costs more the more accounts a chain has, so the answer is good for a moment
    if (known) { const r = x.rows.get(a); if (r && (r.upTo === c.busy.length || Date.now() - r.at < 5000)) ({ l } = r); else x.rows.set(a, { upTo: c.busy.length, at: Date.now(), l: (l = e.owned(c.id, key)) }); }
    else { const h = key.toString('hex'), s = PROGRAMS.has(h) ? sha('fork state ' + APPS[PROGRAMS.get(h)]).toString('hex') : c.programs?.get(h)?.state; if (s) l = [b58(Buffer.from(s, 'hex'))]; }
    if (l.length > OWNED) throw new No(-32010, `This program has ${l.length} accounts here. That is too many for one answer.`);
    const rows = l.map((pubkey) => ({ pubkey, account: this.look(unb58(pubkey)) })).filter((r) => r.account && tests.every((f) => f(r.account.data))).map((r) => ({ pubkey: r.pubkey, account: this.show(r.account, how) })); return how.withContext === true ? this.now(rows) : rows;
  },
  async getTokenAccountsByOwner(a, which, o) {
    address(a); const w = options(which), how = options(o); if (!w.mint === !w.programId) bad('Invalid params: name a mint or a programId.'); address(w.mint ?? w.programId); if (w.programId && !own(TOKENS, w.programId)) bad('Invalid param: unrecognized Token program id');
    const rows = []; for (const [pubkey, t] of await this.x.tokens()) if (t.owner === a && (!w.mint || t.mint === w.mint)) { const v = this.look(unb58(pubkey)); if (!v || (w.programId && v.owner !== w.programId)) continue; rows.push({ pubkey, account: this.show(v, how) }); } return this.now(rows);
  },
  getTokenAccountBalance(a) { const v = this.look(address(a)), t = v && token(v, (m) => this.mint(unb58(m))?.decimals ?? null); return t?.parsed.type === 'account' ? this.now(t.parsed.info.tokenAmount) : bad('Invalid param: not a Token account'); },
  getTokenSupply(a) { const m = this.coin(a); return this.now(much(BigInt(m.supply), m.decimals)); },
  async getTokenLargestAccounts(a) { const m = this.coin(a), l = [...(await this.x.tokens())].filter(([, t]) => t.mint === a && t.amount > 0n).sort((p, q) => (p[1].amount < q[1].amount ? 1 : p[1].amount > q[1].amount ? -1 : 0)); return this.now(l.slice(0, 20).map(([address, t]) => ({ address, ...much(t.amount, m.decimals) }))); },
  /** Solana's own rule, which the engine keeps */
  getMinimumBalanceForRentExemption(size) { return whole(size, 'the size') > 10 << 20 ? bad('Invalid params: an account has at most 10 MB.') : rent(size); },
  /** An action here names the chain and a number instead of a new block, so a block hash is only ever good for this moment */
  getLatestBlockhash() { return this.now({ blockhash: b58(Buffer.from(this.c.hash, 'hex')), lastValidBlockHeight: this.c.height }); },
  isBlockhashValid(h) { return this.now(b58(bytes(h, 32, 'a block hash')) === b58(Buffer.from(this.c.hash, 'hex'))); },
  getFeeForMessage(m) { return typeof m === 'string' ? this.now(0) : bad('Invalid params: the message has to be base64.'); },
  // a Fork chain has no money of its own, no votes, no nodes and no rewards
  getSupply() { return this.now({ total: 0, circulating: 0, nonCirculating: 0, nonCirculatingAccounts: [] }); }, getLargestAccounts() { return this.now([]); }, getVoteAccounts: () => ({ current: [], delinquent: [] }), getClusterNodes: () => [], getRecentPrioritizationFees: () => [],
  getInflationReward(l) { if (!Array.isArray(l) || l.length > MANY) bad(`Too many inputs provided; max ${MANY}`); return l.map(() => null); },
  sendTransaction() { throw new No(-32000, DOOR); }, simulateTransaction() { throw new No(-32000, DOOR); }, requestAirdrop() { throw new No(-32000, DOOR); },
};
const range = (c, from, to) => { const a = Math.max(c.first, from), z = Math.min(c.height, to); return Array.from({ length: Math.max(0, z - a + 1) }, (_, i) => a + i); };
/** dataSize and memcmp, as in Solana */
function filter(f) {
  if (own(options(f), 'dataSize')) { const n = whole(f.dataSize, 'dataSize'); return (d) => d.length === n; } const m = options(options(f).memcmp), at = whole(m.offset, 'offset'); if (typeof m.bytes !== 'string' || m.bytes.length > 175) bad('Invalid params: a filter has at most 128 bytes.');
  const b = m.encoding === 'base64' ? Buffer.from(m.bytes, 'base64') : unb58(m.bytes); return b && b.length <= 128 ? (d) => Buffer.from(d.subarray(at, at + b.length)).equals(b) : bad('Invalid params: a filter has at most 128 bytes.');
}
