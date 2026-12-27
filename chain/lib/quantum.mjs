// The new signatures on the server: ML-DSA-44 (FIPS 204), made and checked by Node's own OpenSSL. The engine checks every one again with another program. See docs/QUANTUM.md
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { KEY, SEAL, b58, sha, signed } from './bytes.mjs';
export const NONE = Buffer.alloc(64), /** certificate, public key, signature: what a browser hands in under a sentence */ PACK = 64 + KEY + SEAL;
const END = Buffer.from('-pq'), PRIVATE = Buffer.from('3034020100300b060960864801650304031104228020', 'hex'), PUBLIC = Buffer.from('30820532300b0609608648016503040311038205 2100'.replace(' ', ''), 'hex');
/** the address of somebody who never had an old key. Its ending says that no old signature is ever good for it */
export const freshAddress = (pub) => { const h = sha('fork key', pub); END.copy(h, 29); return h; };
/** address -> fingerprint of the new key it has on any chain here. One address, one key, everywhere */
export const known = new Map();
export const isFresh = (address) => Buffer.from(address).subarray(29).equals(END);
export const certWords = (pub) => Buffer.from(`fork: my new key is ${sha(pub).toString('hex')}`);
export const proves = (pub, seal, address, message) => { try { return seal.length === SEAL && pub.length === KEY && verify(null, message, { key: createPublicKey({ key: Buffer.concat([PUBLIC, pub]), format: 'der', type: 'spki' }), context: address }, seal); } catch { return false; } };
/** does this key belong to the address? */
export const belongs = (address, cert, pub) => (isFresh(address) ? cert.equals(NONE) && freshAddress(pub).equals(address) : signed({ message: certWords(pub), signer: address, sig: cert }));
/** Did this address sign the sentence? sig: base64 of an old signature, or of a certificate, a new key and its signature. Once an address has a new key on any chain, only that key is good */
export function said(address, words, sig) {
  const print = known.get(b58(address));
  if (typeof sig !== 'string' || sig.length > 5200 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(sig)) return false; const b = Buffer.from(sig, 'base64'), message = Buffer.from(words);
  if (b.length === 64) return !print && !isFresh(address) && signed({ message, signer: address, sig: b }); if (b.length !== PACK) return false;
  const pub = b.subarray(64, 64 + KEY); return (!print || print === sha(pub).toString('hex')) && proves(pub, b.subarray(64 + KEY), address, message) && belongs(address, b.subarray(0, 64), pub);
}
/** the key of Fork's server. h: the old key, which goes on being its address */
export class ForkKey {
  #private;
  constructor(seed, h) {
    this.#private = createPrivateKey({ key: Buffer.concat([PRIVATE, seed]), format: 'der', type: 'pkcs8' }); this.pub = createPublicKey(this.#private).export({ type: 'spki', format: 'der' }).subarray(PUBLIC.length); if (this.pub.length !== KEY) throw new Error('This Node cannot make the new signatures.');
    this.print = sha(this.pub).toString('hex'); this.address = h ? Buffer.from(h.key) : freshAddress(this.pub); this.name = b58(this.address); this.cert = h ? h.sign(certWords(this.pub)) : NONE;
    // before the first block: is it a key that others can check?
    const t = Buffer.from('fork: test'); if (!proves(this.pub, this.sign(t), this.address, t) || !belongs(this.address, this.cert, this.pub)) throw new Error('The new signatures do not work on this machine.');
  }
  sign(message, address = this.address) { return sign(null, message, { key: this.#private, context: address }); }
  /** an action Fork signed the old way, signed the new way */
  again(tx) { const message = tx.subarray(65); return Buffer.concat([tx.subarray(0, 1), NONE, message, this.sign(message)]); }
  /** the action that brings Fork's key to a chain. switch_: an old chain changes over with it */
  link(chainId, number, switch_ = false) { const m = linkMessage(this.address, chainId, number, switch_); return Buffer.concat([Buffer.from([1]), this.cert, m, this.pub, this.sign(m)]); }
  /** a whole transaction of Solana. open: the list of Solana's programs for this chain instead */
  solana(chainId, number, more, open = false) { const m = solanaMessage(this.address, chainId, number, more, open); return Buffer.concat([Buffer.from([1]), NONE, m, more, this.sign(m)]); }
  /** puts the signature in the empty place at the end of a block that Fork's server made */
  seal(block, chainId, address) { this.sign(Buffer.concat([Buffer.from('fork: I made this block '), chainId, block.subarray(112, 144)]), address).copy(block, block.length - SEAL); return block; }
}
export function solanaMessage(address, chainId, number, more, open = false) { const stamp = Buffer.alloc(32); Buffer.from(chainId).copy(stamp, 0, 0, 24); stamp.writeBigUInt64LE(BigInt(number), 24); return Buffer.concat([Buffer.from([1, 0, 1, 3]), address, sha('fork state solana'), sha('fork app solana'), stamp, Buffer.from([1, 2, 2, 0, 1, 33, open ? 21 : 20]), sha(more)]); }
export function linkMessage(address, chainId, number, switch_ = false) { const stamp = Buffer.alloc(32); Buffer.from(chainId).copy(stamp, 0, 0, 24); stamp.writeBigUInt64LE(BigInt(number), 24); return Buffer.concat([Buffer.from([1, 0, 1, 3]), address, sha('fork state keys'), sha('fork app keys'), stamp, Buffer.from([1, 2, 2, 0, 1, 1, switch_ ? 11 : 10])]); }
