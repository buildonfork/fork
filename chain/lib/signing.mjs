// What the signers of Layer 2 sign: exactly what Hyperlane's official security program (multisig, by message id) checks on the other side.
import { keccak_256 as keccak, secp256k1 as K } from './noble.mjs';
const be = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }, cat = (...p) => Buffer.concat(p.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x)))), hash = (...p) => Buffer.from(keccak(cat(...p)));
/** the address of a signer: the last 20 bytes, as on Ethereum */
export const signerOf = (secret) => new Uint8Array(hash(K.getPublicKey(secret, false).subarray(1)).subarray(12));
/** root and index: where the message stands in the tree of its mailbox. The security program only hashes them, so all signers have to name the same ones */
export function digestOf(message, { hook = Buffer.alloc(32), root = Buffer.alloc(32), index = 0 } = {}) {
  const m = Buffer.from(message), domain = hash(be(m.readUInt32BE(5)), hook, 'HYPERLANE'), print = hash('\x19Ethereum Signed Message:\n32', hash(domain, root, be(index), hash(m)));
  return { print, hook, root, index, sign: (secret) => { const s = K.sign(print, secret, { prehash: false, format: 'recovered' }); return cat(s.subarray(1), [27 + s[0]]); }, /** who made this signature? '' = it is none */ who: (s) => { try { const b = cat([s[64] - 27], s.subarray(0, 64)); return hash(K.Signature.fromBytes(b, 'recovered').recoverPublicKey(print).toBytes(false).subarray(1)).subarray(12).toString('hex'); } catch { return ''; } } };
}
/** the proof that goes with a message */
export const metaOf = (d, signatures) => new Uint8Array(cat(d.hook, d.root, be(d.index), ...signatures));
/** The tree of a mailbox, counted again from its messages, the way Hyperlane counts it. Its root says: this message, and all before it */
export class Tree {
  static zero = (() => { const z = [Buffer.alloc(32)]; for (let i = 1; i < 32; i++) z.push(hash(z[i - 1], z[i - 1])); return z; })();
  branch = Array.from({ length: 32 }, () => Buffer.alloc(32)); count = 0;
  add(id) { let node = Buffer.from(id), size = ++this.count; for (let i = 0; i < 32; i++, size >>= 1) { if (size & 1) { this.branch[i] = node; return this; } node = hash(this.branch[i], node); } return this; }
  root() { let at = Buffer.alloc(32); for (let i = 0; i < 32; i++) at = (this.count >>> i) & 1 ? hash(this.branch[i], at) : hash(at, Tree.zero[i]); return at; }
}
export const idOf = (message) => hash(message);
