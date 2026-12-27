import { sha256Bytes } from './sha256'; import { b58, message, readAct, toHex } from './wire';
/** The new signatures in the browser: ML-DSA-44 (FIPS 204), made with @noble/post-quantum. Not audited. The rules are in docs/QUANTUM.md, the engine checks every signature again with another program. */
export const KEY = 1312, SEAL = 2420, NONE = new Uint8Array(64);
const enc = new TextEncoder(), END = enc.encode('-pq');
type Dsa = typeof import('@noble/post-quantum/ml-dsa.js').ml_dsa44; let got: Promise<Dsa> | null = null;
/** 27 KB that only somebody who signs or checks needs */
export const dsa = (): Promise<Dsa> => (got ??= import('@noble/post-quantum/ml-dsa.js').then((m) => m.ml_dsa44).catch((e) => { got = null; throw e; }));
export const joined = (...parts: Uint8Array[]) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
/** the address of somebody who never had an old key. Its ending says that no old signature is ever good for it */
export const freshAddress = (pub: Uint8Array): Uint8Array => { const h = sha256Bytes(enc.encode('fork key'), pub).slice(); h.set(END, 29); return h; };
export const isFresh = (address: Uint8Array) => END.every((c, i) => address[29 + i] === c);
/** what the old key signs, once, so its address goes on with the new key */
export const certWords = (pub: Uint8Array) => enc.encode(`fork: my new key is ${toHex(sha256Bytes(pub))}`);
/** an action with a new signature. The place of the old one stays empty */
export const sealedTx = (m: Uint8Array, seal: Uint8Array) => joined(Uint8Array.of(1), NONE, m, seal);
/** the action that brings a new key to a chain */
export const keyTx = (cert: Uint8Array, m: Uint8Array, pub: Uint8Array, seal: Uint8Array) => joined(Uint8Array.of(1), cert, m, pub, seal);
export type Signer = { address: Uint8Array; cert: Uint8Array; pub: Uint8Array; seal: (m: Uint8Array) => Uint8Array };
export async function signerOf(address: Uint8Array, seed: Uint8Array, cert: Uint8Array): Promise<Signer> { const d = await dsa(), k = d.keygen(seed); return { address, cert, pub: k.publicKey, seal: (m) => d.sign(m, k.secretKey, { context: address }) }; }
export const linkOf = (s: Signer, chainId: Uint8Array, count: bigint) => { const m = message(chainId, s.address, count, 'keys', {}); return keyTx(s.cert, m, s.pub, s.seal(m)); };
/** a sentence, signed so that the server can check it without knowing the key: certificate, key, signature */
export const words = (s: Signer, text: string) => joined(s.cert, s.pub, s.seal(enc.encode(text)));
/** did the maker of this block sign it, for this chain? */
/** is the new signature of an action right? pub: the key that the chain knows for this address, or the one the action brings */
export async function rightAct(tx: Uint8Array, pub: Uint8Array): Promise<boolean> { const a = readAct(tx); if (!a?.safe) return false; /* what is signed ends with the message. Behind it can stand a new key, or a whole Solana transaction, and the message has its fingerprint */ const end = 203 + tx[202]; return (await dsa()).verify(tx.slice(-SEAL), tx.slice(65, end), a.pub ?? pub, { context: tx.slice(69, 101) }); }
export async function rightSeal(b: { raw: Uint8Array; hash: Uint8Array }, chainId: Uint8Array, maker: Uint8Array, pub: Uint8Array): Promise<boolean> { return (await dsa()).verify(b.raw.slice(-SEAL), joined(enc.encode('fork: I made this block '), chainId, b.hash), pub, { context: maker }); }

// ---- the code to save. Whoever has it can sign as this person
const HEAD = 'fork-', sumOf = (b: Uint8Array) => sha256Bytes(enc.encode('fork code'), b).subarray(0, 4);
export function codeOf(address: Uint8Array, seed: Uint8Array, cert: Uint8Array): string { const b = isFresh(address) ? joined(Uint8Array.of(1), seed) : joined(Uint8Array.of(2), seed, address, cert); return HEAD + b58(joined(b, sumOf(b))); }
export const BAD_CODE = 'This code is not complete, or a letter is wrong. Copy all of it, it begins with “fork-”.';
/** reads a saved code. Throws a plain sentence when it is not one */
export async function readCode(text: string, unb58: (t: string) => Uint8Array | null): Promise<{ address: Uint8Array; seed: Uint8Array; cert: Uint8Array }> {
  const t = text.replace(/\s+/g, ''), b = t.startsWith(HEAD) && t.length < 400 ? unb58(t.slice(HEAD.length)) : null; if (!b || (b.length !== 37 && b.length !== 133)) throw new Error(BAD_CODE); const body = b.subarray(0, -4); if (!sumOf(body).every((v, i) => v === b[b.length - 4 + i]) || body[0] !== (b.length === 37 ? 1 : 2)) throw new Error(BAD_CODE);
  const seed = body.slice(1, 33); if (body[0] === 1) return { seed, address: freshAddress((await dsa()).keygen(seed).publicKey), cert: NONE }; return { seed, address: body.slice(33, 65), cert: body.slice(65, 129) };
}
