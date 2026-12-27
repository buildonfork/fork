import { createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto';
import { chmodSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs'; import { join } from 'node:path';
import { sha, signed, unb58 } from './bytes.mjs'; import { said } from './quantum.mjs'; import { Say } from './rules.mjs';
/** free public addresses that answer without a key. SOLANA_RPC replaces them */
export const RPC = ['https://api.mainnet-beta.solana.com', 'https://api.mainnet.solana.com'];
const WEEK = 7 * 864e5, EARLY = 5 * 60e3, HOUR = 36e5, KEEP = 60e3, WAIT = 6000, AT_ONCE = 4, LINE = 200, REST = 10e3, MANY = 20000;
/** the exact text the wallet signs */
export const holderWords = (wallet, key, at) => `buildonfork.com checks that you hold $FORK.\n\nThis is only a signature. It moves nothing and costs nothing.\n\nWallet: ${wallet}\nBrowser key: ${key}\nTime: ${new Date(at).toISOString()}`;
export const proofWords = (wallet, at) => `fork: my wallet is ${wallet} ${at}`;
/** addresses with no real key behind them (points of small order): anybody could make a signature that fits */
const WEAK = new Set(['00'.repeat(32), '01' + '00'.repeat(31), 'ec' + 'ff'.repeat(30) + '7f', 'ed' + 'ff'.repeat(30) + '7f', 'ee' + 'ff'.repeat(30) + '7f', '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05', 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a']);
export function address(s) { if (typeof s !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return null; const b = unb58(s); if (b?.length !== 32) return null; const y = Buffer.from(b); y[31] &= 127; return WEAK.has(y.toString('hex')) ? null : b; }
export const fits = (signer, words, sig) => { if (typeof sig !== 'string' || sig.length > 100) return false; const b = Buffer.from(sig, 'base64'); return b.length === 64 && signed({ message: Buffer.from(words), signer, sig: b }); };
/** 32 random bytes on the disk, made once. A damaged file stops the start */
export function keep(dir, name) {
  const f = join(dir, name);
  if (!existsSync(f)) { const t = f + '.new', d = openSync(t, 'w', 0o600); try { writeSync(d, randomBytes(32)); fsyncSync(d); } finally { closeSync(d); } renameSync(t, f); }
  chmodSync(f, 0o600); const b = readFileSync(f); if (b.length !== 32) throw new Error(`The file .fork/${name} is damaged. Put back a copy of it.`); return b;
}
export class Holders {
  #secret; #private;
  constructor({ dir, mint, min, rpc, log }) {
    this.mint = mint; this.min = Number(min); if (!address(mint) || !Number.isSafeInteger(this.min) || this.min < 1) throw new Error('MINT or HOLD_MIN is not right.');
    this.rpc = (rpc?.length ? rpc : RPC).map((url) => ({ url, rest: 0 })); this.log = log ?? (() => {});
    const own = join(dir, '.fork'); mkdirSync(own, { recursive: true, mode: 0o700 }); chmodSync(own, 0o700); this.#secret = keep(own, 'secret');
    this.#private = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), keep(own, 'key')]), format: 'der', type: 'pkcs8' });
    this.key = createPublicKey(this.#private).export({ type: 'spki', format: 'der' }).subarray(12);
    this.passes = new Map(); this.known = new Map(); this.asking = new Map(); this.busy = 0; this.line = [];
  }
  sign(bytes) { return sign(null, bytes, this.#private); }
  tag(wallet) { return sha('fork holder', this.#secret, unb58(wallet)).subarray(0, 16).toString('hex'); }
  /** one sign in is good on every holder chain, so slug changes nothing */
  async signIn(slug, body) {
    const { wallet, key, at, sig, proof } = body ?? {}, w = address(wallet), k = address(key), now = Date.now();
    if (!w) throw new Say('The wallet address is not right.'); if (!k) throw new Say('The key of this browser is not right.'); if (!Number.isSafeInteger(at) || at < 0) throw new Say('The time of the sign in is not right.');
    if (at > now + EARLY) throw new Say('The clock of your device is ahead. Set it right and sign in again.'); if (at <= now - WEEK) throw new Say('Your sign in is older than 7 days. Sign in again.', 401);
    if (!fits(w, holderWords(wallet, key, at), sig)) throw new Say('The signature of the wallet does not fit. Sign in again.'); if (!said(k, proofWords(wallet, at), proof)) throw new Say('The signature of this browser does not fit. Sign in again.');
    const b = await this.balance(wallet); if (!b.enough) { this.#forget(wallet); throw new Say(`You need at least ${this.min.toLocaleString('en-US')} $FORK. This wallet holds ${b.amount.toLocaleString('en-US')}. If you just bought some, try again in a minute.`, 403); }
    const p = { wallet, tag: this.tag(wallet), amount: b.amount, until: at + WEEK, seen: b.at }; if (this.passes.size >= MANY) this.#sweep(); this.passes.delete(key); this.passes.set(key, p);
    return { tag: p.tag, amount: p.amount, until: p.until };
  }
  pass(key) { const p = this.passes.get(key); if (!p) return null; if (Date.now() >= p.until) { this.passes.delete(key); return null; } return { wallet: p.wallet, tag: p.tag, amount: p.amount, until: p.until }; }
  /** still enough coins? When Solana does not answer, the last good answer counts for an hour */
  async recheck(key) {
    if (!this.pass(key)) return false; const p = this.passes.get(key);
    try { const b = await this.balance(p.wallet); if (!b.enough) { this.#forget(p.wallet); return false; } p.amount = b.amount; p.seen = b.at; }
    catch (e) { if (!(e instanceof Say)) throw e; if (Date.now() - p.seen >= HOUR && this.passes.get(key) === p) this.passes.delete(key); }
    return !!this.pass(key);
  }
  #forget(wallet) { for (const [k, p] of this.passes) if (p.wallet === wallet) this.passes.delete(k); }
  #sweep() { const now = Date.now(); for (const [k, p] of this.passes) if (now >= p.until) this.passes.delete(k); for (const k of this.passes.keys()) { if (this.passes.size < MANY) break; this.passes.delete(k); } }
  /** {enough, amount (whole coins), at}: kept for a minute, and the same question is asked only once at a time */
  balance(wallet) {
    const now = Date.now(), old = this.known.get(wallet); if (old && now - old.at < KEEP) return Promise.resolve(old);
    let q = this.asking.get(wallet); if (q) return q;
    q = this.#turn(() => this.#ask(wallet)).then((b) => { if (this.known.size >= MANY) this.known.clear(); this.known.set(wallet, b); return b; }).finally(() => this.asking.delete(wallet));
    this.asking.set(wallet, q); return q;
  }
  async #turn(work) {
    if (this.busy >= AT_ONCE) { if (this.line.length >= LINE) throw new Say('Too many people are signing in right now. Try again in a minute.', 503); await new Promise((go) => this.line.push(go)); } else this.busy++;
    try { return await work(); } finally { const next = this.line.shift(); if (next) next(); else this.busy--; }
  }
  async #ask(wallet) {
    const now = Date.now(), list = [...this.rpc.filter((r) => r.rest <= now), ...this.rpc.filter((r) => r.rest > now)];
    for (const r of list) {
      try {
        const res = await fetch(r.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [wallet, { mint: this.mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }] }), signal: AbortSignal.timeout(WAIT) });
        if (!res.ok) { await res.body?.cancel(); throw new Error(`status ${res.status}`); }
        const j = await res.json(), all = j?.result?.value; if (!Array.isArray(all)) throw new Error(`answer ${Number(j?.error?.code) || 'not right'}`);
        let sum = 0n, one = 1n;
        for (const a of all) { const i = a?.account?.data?.parsed?.info, t = i?.tokenAmount; if (i?.mint !== this.mint || i.owner !== wallet || !/^\d{1,20}$/.test(t?.amount) || !Number.isInteger(t.decimals) || t.decimals < 0 || t.decimals > 18) throw new Error('answer not right'); sum += BigInt(t.amount); one = 10n ** BigInt(t.decimals); }
        r.rest = 0; return { enough: sum >= BigInt(this.min) * one, amount: Number(sum / one), at: Date.now() };
      } catch (e) {
        // only the place in the list and the kind of error: an address can hold a key, and a wallet is private
        r.rest = Date.now() + REST; this.log('solana', this.rpc.indexOf(r) + 1, /^(status|answer) [\w ]+$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'too slow' : 'no answer');
      }
    }
    throw new Say('Solana does not answer right now, so we cannot check your coins. Try again in a minute.', 503);
  }
}
