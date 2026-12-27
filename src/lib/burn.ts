import { SOLANA_URLS } from './config'; import { b58, fromB64, same, toB64, unb58, type Data } from './wire';
/** A burn of the coin on Solana, byte for byte: made here, read here, checked here. Nobody else's reading of it is trusted. See docs/FUEL.md. */
export type GasChain = { id: string; slug: string; gas?: { mint: string } | null };
export type Burn = { sig: string; /** who burned */ wallet: string; mint: string; /** base units */ amount: string; words: string };
export type Checked = { ok: true } | { ok: false; why: string } | { /** could not ask */ ok: null; why: string };
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', DECIMALS = 6;
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true }), OURS = 'buildonfork.com fuel ';
export const fuelWords = (x: { id: string; slug: string }, key: string) => `${OURS}${x.slug} ${x.id} ${key}`;
/** the words read back. null if they are not exactly the words of a burn */
export function readWords(words: string): { slug: string; id: string; key: string } | null { const m = /^buildonfork\.com fuel ([a-z0-9-]{1,40}) ([0-9a-f]{64}) ([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(words); return m && unb58(m[3])?.length === 32 ? { slug: m[1], id: m[2], key: m[3] } : null; }
export const solanaLink = (sig: string) => `https://explorer.solana.com/tx/${sig}`;

// ---- making
export const join = (...l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of l) { o.set(p, i); i += p.length; } return o; };
/** Solana's short way to write a length */
export const short = (n: number) => { const o: number[] = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Uint8Array.from(o); };
export const key32 = (t: string) => { const b = unb58(t); if (b?.length !== 32) throw new Error('This is not an address on Solana.'); return b; };
/** the transaction the wallet signs: 64 empty bytes where the signature goes, then the message */
export function buildBurn(b: { wallet: string; account: string; mint: string; amount: string | bigint; blockhash: string; words: string }): Uint8Array {
  const amount = BigInt(b.amount), data = new Uint8Array(10), memo = enc.encode(b.words); if (amount <= 0n || amount >= 1n << 64n) throw new Error('This amount cannot be burned.');
  data[0] = 15; new DataView(data.buffer).setBigUint64(1, amount, true); data[9] = DECIMALS;
  return join(Uint8Array.of(1), new Uint8Array(64), Uint8Array.of(1, 0, 2, 5), key32(b.wallet), key32(b.account), key32(b.mint), key32(TOKEN), key32(MEMO), key32(b.blockhash), Uint8Array.of(2, 3, 3, 1, 2, 0, data.length), data, Uint8Array.of(4, 1, 0), short(memo.length), memo);
}

// ---- reading
export type Parsed = { /** the accounts that come out of lookup tables, as "table:place", in the order the message counts them */ loaded: string[]; sigs: Uint8Array[]; keys: Uint8Array[]; message: Uint8Array; list: { program: number; accounts: Uint8Array; data: Uint8Array }[] };
/** legacy and version 0. Throws at anything that is not exactly one whole transaction */
export function parse(raw: Uint8Array): Parsed {
  let i = 0; const bad = () => new Error('not a transaction'), take = (n: number) => { if (i + n > raw.length) throw bad(); i += n; return raw.slice(i - n, i); }, byte = () => take(1)[0], length = () => { let n = 0; for (let k = 0; k < 3; k++) { const b = byte(); n |= (b & 127) << (7 * k); if (!(b & 128)) { if (k && !b) throw bad(); return n; } } throw bad(); };
  const many = <T,>(n: number, f: () => T): T[] => { if (n > raw.length) throw bad(); return Array.from({ length: n }, f); };
  const sigs = many(length(), () => take(64)), start = i; let first = byte(); const v0 = first === 128; if (first > 127 && !v0) throw bad(); if (v0) first = byte(); take(2);
  if (!sigs.length || sigs.length !== first) throw bad(); const keys = many(length(), () => take(32)); take(32); if (keys.length < first) throw bad();
  const list = many(length(), () => ({ program: byte(), accounts: take(length()), data: take(length()) })); const t = v0 ? many(length(), () => { const at = b58(take(32)), names = (n: number) => Array.from(take(n), (k) => `${at}:${k}`); return { w: names(length()), r: names(length()) }; }) : []; if (i !== raw.length) throw bad();
  return { sigs, keys, message: raw.slice(start), list, loaded: [...t.flatMap((x) => x.w), ...t.flatMap((x) => x.r)] };
}
function burnIn(p: Parsed): Burn | null {
  const token = key32(TOKEN), memo = key32(MEMO); let burned: Burn | null = null, words = '';
  for (const { program, accounts, data } of p.list) {
    const who = p.keys[program]; if (!who) return null;
    if (same(who, token) && (data[0] === 8 || data[0] === 15)) { const [, mint, wallet] = Array.from(accounts.subarray(0, 3), (a) => p.keys[a]); if (burned || !mint || !wallet || data.length !== (data[0] === 8 ? 9 : 10)) return null; const amount = new DataView(data.buffer, data.byteOffset).getBigUint64(1, true); if (!amount) return null; burned = { sig: b58(p.sigs[0]), wallet: b58(wallet), mint: b58(mint), amount: String(amount), words: '' }; }
    else if (same(who, memo)) { let t = ''; try { t = dec.decode(data); } catch { /* no text */ } if (t.startsWith(OURS)) { if (words) return null; words = t; } }
  }
  return burned && readWords(words) ? { ...burned, words } : null;
}
/** the burn in the bytes of a transaction. null if there is not exactly one burn with exactly one memo of ours. Survives any bytes */
export function readBurn(raw: Uint8Array): Burn | null { try { return burnIn(parse(raw)); } catch { return null; } }
/** the first signature fits the message. null: this browser cannot tell */
export async function signedRight(raw: Uint8Array): Promise<boolean | null> {
  let p: Parsed; try { p = parse(raw); } catch { return false; }
  try { const k = await crypto.subtle.importKey('raw', p.keys[0] as BufferSource, 'Ed25519', false, ['verify']); return await crypto.subtle.verify('Ed25519', k, p.sigs[0] as BufferSource, p.message as BufferSource); } catch { return null; }
}

// ---- asking Solana, from this browser
export class Refused extends Error { constructor(message: string, public code: number) { super(message); } }
async function one<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12000) }), a = (await r.json()) as { result?: T; error?: { code: number; message: string } };
  if (a.error) throw new Refused(String(a.error.message), Number(a.error.code)); if (!r.ok || a.result === undefined) throw new Error(`Solana answered ${r.status}.`); return a.result;
}
/** the first address that answers. Throws what the last one said */
export async function solana<T>(method: string, params: unknown[] = []): Promise<T> { let last: unknown; for (const u of SOLANA_URLS) try { return await one<T>(u, method, params); } catch (e) { last = e; /* it looked at the transaction and said no: another address says the same */ if (e instanceof Refused && e.code === -32002) throw e; } throw last ?? new Error('There is no address for Solana.'); }
export const sendRaw = (raw: Uint8Array) => solana<string>('sendTransaction', [toB64(raw), { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }]);
const whole = new Map<string, Promise<boolean>>();
/** true if this address still has every transaction there ever was. Only then does "not there" mean anything */
const keepsAll = (u: string) => { let p = whole.get(u); if (!p) whole.set(u, (p = one<number>(u, 'getFirstAvailableBlock', []).then((n) => n <= 1).catch(() => { whole.delete(u); return false; }))); return p; };
export type Found = { /** the bytes of the finalized transaction */ raw: Uint8Array; failed: boolean };
/** null: surely not on Solana. 'old': these addresses do not have it, but they do not keep everything. Throws if none answers */
export async function findOnSolana(sig: string): Promise<Found | null | 'old'> {
  let answered = false, last: unknown;
  for (const u of SOLANA_URLS) try {
    const r = await one<{ transaction: [string, string]; meta: { err: unknown } | null } | null>(u, 'getTransaction', [sig, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 1 }]);
    if (r) { if (!r.meta) throw new Error('no result'); return { raw: fromB64(r.transaction[0]), failed: r.meta.err !== null }; } answered = true; if (await keepsAll(u)) return null;
  } catch (e) { last = e; }
  if (answered) return 'old'; throw last ?? new Error('There is no address for Solana.');
}
/** what is wrong with this transaction as the burn behind a fuel action, '' = nothing. Everything but the signature */
export function misfit(x: GasChain, d: Data, raw: Uint8Array): string {
  const b = readBurn(raw), w = b && readWords(b.words); if (!b || !w) return 'The transaction on Solana is not a burn for fuel.';
  return b.sig !== d.burn ? 'Solana shows a different transaction than the block names.' : !x.gas || b.mint !== x.gas.mint ? 'A different coin was burned.' : w.id !== x.id || w.slug !== x.slug ? 'This burn was meant for another chain.' : w.key !== d.key ? 'This burn was meant for another key.' : b.amount !== String(d.amount) ? 'The block says a different amount than Solana.' : '';
}
/** looks a fuel action up on Solana. act: as Tx (chains.ts) or Act (wire.ts) */
export async function checkBurn(x: GasChain, act: { data: Data }): Promise<Checked> {
  let f: Found | null | 'old'; const sig = String(act.data.burn);
  // a node can be a moment behind the one our server asked
  try { f = await findOnSolana(sig); if (f === null) { await new Promise((ok) => setTimeout(ok, 2500)); f = await findOnSolana(sig); } } catch { return { ok: null, why: 'Solana can’t be reached from this browser right now.' }; }
  if (f === 'old') return { ok: null, why: 'The Solana addresses this page asks don’t have it. They only keep the newest transactions.' }; if (!f) return { ok: false, why: 'Solana does not know this burn.' }; if (f.failed) return { ok: false, why: 'This transaction failed on Solana, so nothing was burned.' };
  const why = misfit(x, act.data, f.raw); if (why) return { ok: false, why }; const s = await signedRight(f.raw); return s ? { ok: true } : s === null ? { ok: null, why: 'This browser can’t check the signature of a Solana transaction.' } : { ok: false, why: 'The signature of the wallet does not fit the burn.' };
}
