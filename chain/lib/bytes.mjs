import { createHash, createPublicKey, verify } from 'node:crypto';
export const sha = (...p) => { const h = createHash('sha256'); for (const q of p) h.update(q); return h.digest(); };
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58(bytes) { let n = BigInt('0x' + (Buffer.from(bytes).toString('hex') || '0')), s = ''; while (n) { s = A[Number(n % 58n)] + s; n /= 58n; } for (const b of bytes) { if (b) break; s = '1' + s; } return s; }
export function unb58(s) { let n = 0n; for (const c of s) { const i = A.indexOf(c); if (i < 0) return null; n = n * 58n + BigInt(i); } let h = n ? n.toString(16) : ''; if (h.length % 2) h = '0' + h; let z = 0; while (s[z] === '1') z++; return Buffer.concat([Buffer.alloc(z), Buffer.from(h, 'hex')]); }
export const APPS = ['crown', 'wall', 'names', 'vote', 'fuel', 'apps', 'keys', 'solana'];
/** the new signatures: bytes of a public key and of a signature. docs/QUANTUM.md */
export const KEY = 1312, SEAL = 2420;
const PROGRAM = new Map(APPS.map((a) => [sha('fork app ' + a).toString('hex'), a])), STATE = Object.fromEntries(APPS.map((a) => [a, sha('fork state ' + a).toString('hex')]));
const DER = Buffer.from('302a300506032b6570032100', 'hex');
/** a whole transaction of Solana behind an action is at most this long */
export const MOST_TX = 1232;
/** one signature, one signer, one instruction: every action has exactly this shape. Behind it nothing, or a new signature (seal), or a new public key (pub) and its signature. null = something else.
 *  added: the new apps of this chain, program (hex) -> {id, state (hex)}. An action in one of them has app 'new' and its id */
export function readTx(b, added) {
  if (b.length < 204 || b[0] !== 1 || b[65] !== 1 || b[66] !== 0 || b[67] !== 1 || b[68] !== 3) return null;
  const key = (i) => b.subarray(69 + i * 32, 101 + i * 32), ix = 197; if (b[ix] !== 1 || b[ix + 1] !== 2 || b[ix + 2] !== 2 || b[ix + 3] !== 0 || b[ix + 4] !== 1) return null;
  const len = b[ix + 5], end = ix + 6 + len, rest = b.length - end, program = key(2).toString('hex'), own = added?.get(program), app = own ? 'new' : PROGRAM.get(program), big = app === 'solana';
  // behind an action of `solana` stands the transaction, and its fingerprint is what the signature covers
  if (len > 127 || (big ? len !== 33 || rest <= SEAL || rest > SEAL + MOST_TX || !sha(b.subarray(end, b.length - SEAL)).equals(b.subarray(ix + 7, end)) : rest && rest !== SEAL && rest !== KEY + SEAL)) return null;
  if (!app || key(1).toString('hex') !== (own ? own.state : STATE[app])) return null;
  return { sig: b.subarray(1, 65), signer: key(0), app, ...(own && { id: own.id }), stamp: b.subarray(165, 197), data: b.subarray(ix + 6, end), message: b.subarray(65, end), ...(big ? { more: b.subarray(end, b.length - SEAL) } : rest > SEAL && { pub: b.subarray(end, end + KEY) }), ...(rest && { seal: b.subarray(b.length - SEAL) }) };
}
export const signed = (t) => { try { return verify(null, t.message, createPublicKey({ key: Buffer.concat([DER, t.signer]), format: 'der', type: 'spki' }), t.sig); } catch { return false; } };
/** what is in a finished block, without the engine */
export function readBlock(b) {
  const txs = [], count = b.readUInt32LE(144); let at = 148; for (let i = 0; i < count; i++) { const l = b.readUInt32LE(at); txs.push(b.subarray(at + 4, at + 4 + l)); at += 4 + l; }
  return { n: Number(b.readBigUInt64LE(0)), time: Number(b.readBigInt64LE(8)), hash: b.subarray(112, 144).toString('hex'), txs, /** the browser that made it, '' = Fork's server */ maker: [32, 96, 32 + SEAL].includes(b.length - at) ? b58(b.subarray(at, at + 32)) : '', /** 'new', 'old', or '' = no signature in this block */ seal: b.length - at >= SEAL ? 'new' : b.length - at === 96 ? 'old' : '' };
}
/** an empty block without its new signature */
export const bare = (b) => b.subarray(0, b.length - SEAL);
/** a block from a stranger, which can be anything. fresh: with a new signature. null = not in the right shape */
export function readHanded(b, fresh = false, most = 200) {
  const size = fresh ? 32 + SEAL : 96; if (b.length < 148 + size) return null; const txs = [], count = b.readUInt32LE(144), end = b.length - size; if (count > most) return null; let at = 148;
  for (let i = 0; i < count; i++) { if (at + 4 > end) return null; const l = b.readUInt32LE(at); at += 4; if (l > 330 + KEY + SEAL || at + l > end) return null; txs.push(b.subarray(at, at + l)); at += l; }
  return at !== end ? null : { n: Number(b.readBigUInt64LE(0)), time: Number(b.readBigInt64LE(8)), parent: b.subarray(16, 48), hash: b.subarray(112, 144), txs, maker: b.subarray(end, end + 32), seal: b.subarray(end + 32), end };
}
/** does the hash of a block with a maker fit what is in it? */
export const sameHash = (b, raw) => sha(raw.subarray(0, 48), sha(raw.subarray(148, b.end)), raw.subarray(48, 112), b.maker).equals(b.hash);
/** what the maker of a block signs */
export const makerWords = (b, chainId) => Buffer.concat([Buffer.from('fork: I made this block '), chainId, b.hash]);
/** did the maker sign it the old way, for this chain? */
export const sealed = (b, chainId) => signed({ signer: b.maker, sig: b.seal, message: makerWords(b, chainId) });
/** signer of an action that is already in a block */
export const signerOf = (tx) => b58(tx.subarray(69, 101));
