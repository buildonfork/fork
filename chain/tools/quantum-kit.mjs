// For tests only: people with an old and a new key, and actions signed the new way. A person keeps the old address, and the old key signs once for the new one.
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { KEY, SEAL, b58, readBlock, sha } from '../lib/bytes.mjs'; import { NONE, certWords, freshAddress, linkMessage } from '../lib/quantum.mjs';
const PRIVATE = Buffer.from('3034020100300b060960864801650304031104228020', 'hex');
/** fresh: somebody who never had an old key */
export function person(fresh = false) {
  const priv = createPrivateKey({ key: Buffer.concat([PRIVATE, randomBytes(32)]), format: 'der', type: 'pkcs8' }), pub = createPublicKey(priv).export({ type: 'spki', format: 'der' }).subarray(-KEY), o = fresh ? null : generateKeyPairSync('ed25519'), a = fresh ? freshAddress(pub) : o.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  return { k: o?.privateKey, a, s: b58(a), at: b58(a), pub, cert: fresh ? NONE : sign(null, certWords(pub), o.privateKey), seal: (m) => sign(null, m, { key: priv, context: a }) };
}
/** a sentence signed the new way, as the server wants it */
export const words = (t, p, as = 'base64') => Buffer.concat([p.cert, p.pub, p.seal(Buffer.from(t))]).toString(as);
let count = 0; export const number = () => BigInt(Date.now()) * 1000n + BigInt(count++ % 1000);
export const link = (p, chainId, n = number()) => { const m = linkMessage(p.a, Buffer.from(chainId, 'hex'), n); return Buffer.concat([Buffer.from([1]), p.cert, m, p.pub, p.seal(m)]); };
export function message(p, chainId, at, data) { const n = Buffer.alloc(8); n.writeBigUInt64LE(number()); return Buffer.concat([Buffer.from([1, 0, 1, 3]), p.a, at.state, at.program, Buffer.from(chainId, 'hex').subarray(0, 24), n, Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]); }
export const place = (app) => ({ state: sha('fork state ' + app), program: sha('fork app ' + app) });
export const newTx = (p, chainId, at, data) => { const m = message(p, chainId, at, data); return Buffer.concat([Buffer.from([1]), NONE, m, p.seal(m)]); };
export const oldTx = (p, chainId, at, data) => { const m = message(p, chainId, at, data); return Buffer.concat([Buffer.from([1]), sign(null, m, p.k), m]); };
const links = new Map();
/** an action as base64. `withLink` adds the new key to it, the way the page does */
export function tx(p, chainId, at, data) { const n = /* the key goes first, so its number has to be lower */ number(), t = newTx(p, chainId, at, data).toString('base64'); links.set(t, () => link(p, chainId, n).toString('base64')); if (links.size > 5000) links.delete(links.keys().next().value); return t; }
export const withLink = (body) => (body && typeof body === 'object' && typeof body.tx === 'string' && body.link === undefined && links.has(body.tx) ? { ...body, link: links.get(body.tx)() } : body);
/** the block a browser made, signed by it */
export function sealBlock(block, p, id) { block = Buffer.from(block); const e = block.length - 32 - SEAL; p.a.copy(block, e); const h = sha(block.subarray(0, 48), sha(block.subarray(148, e)), block.subarray(48, 112), p.a); h.copy(block, 112); p.seal(Buffer.concat([Buffer.from('fork: I made this block '), Buffer.from(id, 'hex'), h])).copy(block, e + 32); return block; }
export { readBlock };
