// Fuel: somebody burned the coin on Solana with their own wallet. This reads the raw transaction and says if the burn is right. See docs/FUEL.md
import { b58, sha, signed, unb58 } from './bytes.mjs'; import { Say } from './rules.mjs'; import { RPC } from './holders.mjs';
export const TOKENS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', /** decimals of the coin */ PLACES = 6;
/** answers for single transactions without a key. The last one belongs to somebody else than the first two. SOLANA_RPC replaces them */
export const NODES = [...RPC, 'https://solana-rpc.publicnode.com'];
export const fuelWords = (slug, id, key) => `buildonfork.com fuel ${slug} ${id} ${key}`;
/** any bytes of a Solana transaction, old and new shape. null = unreadable */
export function readSolana(raw) {
  let at = 0; const take = (n) => { if (at + n > raw.length) throw 0; return raw.subarray(at, (at += n)); }, byte = () => take(1)[0], many = () => { let v = 0; for (let i = 0; i < 3; i++) { const b = byte(); v |= (b & 127) << (7 * i); if (b < 128) return v; } throw 0; };
  try {
    const sigs = Array.from({ length: many() }, () => take(64)), message = raw.subarray(at); let need = byte(), fresh = false; if (need & 128) { if (need !== 128) return null; fresh = true; need = byte(); } take(2);
    const keys = Array.from({ length: many() }, () => b58(take(32))); take(32);
    const steps = Array.from({ length: many() }, () => { const program = keys[byte()] ?? '', accounts = [...take(many())].map((i) => keys[i] ?? ''), data = take(many()); return { program, accounts, data }; });
    if (fresh) for (let n = many(); n; n--) { take(32); take(many()); take(many()); }
    return at !== raw.length || !sigs.length || sigs.length !== need || need > keys.length ? null : { sigs, message, keys, steps };
  } catch { return null; }
}
/** Is this the finished burn we were told about? Answers who gets how much, or throws the reason */
export function rightBurn({ raw, err, sig, mint, slug, id }) {
  const t = readSolana(raw); if (!t) throw new Say('This is not a transaction we can read.'); if (b58(t.sigs[0]) !== sig) throw new Say('Solana answered with another transaction.', 502);
  if (err) throw new Say('This transaction failed on Solana, so nothing was burned.'); if (!signed({ signer: unb58(t.keys[0]), sig: t.sigs[0], message: t.message })) throw new Say('The signature of the wallet does not fit.');
  const burns = t.steps.filter((s) => s.program === TOKENS && (s.data[0] === 8 || s.data[0] === 15)); if (!burns.length) throw new Say('Nothing was burned in this transaction.'); if (burns.length > 1) throw new Say('There is more than one burn in this transaction.');
  const { data, accounts } = burns[0]; if (data.length !== (data[0] === 8 ? 9 : 10) || accounts.length < 3) throw new Say('This is not a burn we can read.');
  if (accounts[1] !== mint) throw new Say('This transaction burned another coin.'); const amount = data.readBigUInt64LE(1); if (!amount) throw new Say('Nothing was burned in this transaction.');
  const words = t.steps.filter((s) => s.program === MEMO).map((s) => s.data.toString('utf8')).filter((w) => w.startsWith('buildonfork.com fuel ')); if (words.length !== 1) throw new Say('This burn does not say who gets the fuel, so it cannot be counted.');
  const [, , place, chain, key, ...more] = words[0].split(' '); if (place !== slug || chain !== id) throw new Say('This burn is for another chain.'); if (more.length || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key ?? '') || unb58(key)?.length !== 32) throw new Say('This burn does not say who gets the fuel, so it cannot be counted.');
  return { key, amount, wallet: accounts[2] };
}
/** asks Solana, one address after the other */
export class Solana {
  constructor(urls, log = () => {}) { this.list = urls.map((url) => ({ url, rest: 0 })); this.log = log; this.busy = 0; }
  async ask(method, params, ms = 7000) {
    if (this.busy >= 24) throw new Say('Too many people are asking Solana right now. Try again in a minute.', 503); this.busy++;
    try {
      const now = Date.now(); for (const r of [...this.list.filter((r) => r.rest <= now), ...this.list.filter((r) => r.rest > now)]) try {
        const a = await fetch(r.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(ms) }); if (!a.ok) { await a.body?.cancel(); throw new Error(`status ${a.status}`); }
        const j = await a.json(); if (!j || !('result' in j)) throw new Error(`answer ${Number(j?.error?.code) || 'not right'}`); r.rest = 0; return j.result;
      } catch (e) { r.rest = Date.now() + 10000; this.log('solana', method, this.list.indexOf(r) + 1, /^(status|answer) [-\w ]+$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'too slow' : 'no answer'); }
    } finally { this.busy--; }
    throw new Say('Solana does not answer right now. Try again in a minute.', 503);
  }
  /** a finished transaction, or null */
  async done(sig) { const r = await this.ask('getTransaction', [sig, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 1 }]); if (!r) return null; if (typeof r.transaction?.[0] !== 'string' || !r.meta) throw new Say('Solana does not answer right now. Try again in a minute.', 503); return { raw: Buffer.from(r.transaction[0], 'base64'), err: r.meta.err }; }
  /** the token accounts of a wallet for one coin: [{address, amount}], the biggest first */
  async accounts(wallet, mint) { const r = await this.ask('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }]); return (Array.isArray(r?.value) ? r.value : []).flatMap((a) => { const i = a?.account?.data?.parsed?.info, n = i?.tokenAmount?.amount; return i?.mint === mint && a.account.owner === TOKENS && /^\d{1,20}$/.test(n) ? [{ address: String(a.pubkey), amount: BigInt(n) }] : []; }).sort((a, b) => (b.amount > a.amount ? 1 : -1)); }
}
/** an action of Fork's server for the app fuel. number makes it unique and must grow */
function fuelTx(chainId, h, number, data) {
  const stamp = Buffer.alloc(32); Buffer.from(chainId).copy(stamp, 0, 0, 24); stamp.writeBigUInt64LE(BigInt(number), 24); const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), h.key, sha('fork state fuel'), sha('fork app fuel'), stamp, Buffer.from([1, 2, 2, 0, 1, data.length]), data]); return Buffer.concat([Buffer.from([1]), h.sign(m), m]);
}
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
export const gasTx = (chainId, h, number, mint, price) => fuelTx(chainId, h, number, Buffer.concat([Buffer.from([6]), unb58(mint), u64(price)]));
export const addTx = (chainId, h, number, { key, amount, sig }) => fuelTx(chainId, h, number, Buffer.concat([Buffer.from([7]), unb58(key), u64(amount), unb58(sig)]));
/** what a fuel action in a block says. null = something else */
export function readFuel(d) { if (d[0] === 6 && d.length === 41) return { mint: b58(d.subarray(1, 33)), price: d.readBigUInt64LE(33) }; if (d[0] === 7 && d.length === 105) return { key: b58(d.subarray(1, 33)), amount: d.readBigUInt64LE(33), sig: b58(d.subarray(41, 105)) }; return null; }
