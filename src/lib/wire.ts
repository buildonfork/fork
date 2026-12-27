import { sha256Bytes } from './sha256'; import type { Post } from './this';
/** The bytes of the chain: blocks and signed Solana transactions, read and written by hand. No clock, no network, so the tests can run all of it. */
const enc = new TextEncoder(), dec = new TextDecoder();
export const toHex = (b: Uint8Array) => { let o = ''; for (const v of b) o += v.toString(16).padStart(2, '0'); return o; };
export const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (v) => parseInt(v, 16));
export const toB64 = (b: Uint8Array) => { let o = ''; for (const v of b) o += String.fromCharCode(v); return btoa(o); };
export const fromB64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const join = (...parts: Uint8Array[]) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };

const A58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** bytes in base58, the way Solana writes addresses and signatures */
export function b58(b: Uint8Array): string { const d: number[] = []; for (const v of b) { let c = v; for (let i = 0; i < d.length; i++) { c += d[i] * 256; d[i] = c % 58; c = (c / 58) | 0; } while (c) { d.push(c % 58); c = (c / 58) | 0; } } let o = ''; for (let i = 0; i < b.length && !b[i]; i++) o += '1'; for (let i = d.length - 1; i >= 0; i--) o += A58[d[i]]; return o; }
/** null if a character does not belong to base58 */
export function unb58(t: string): Uint8Array | null { const d: number[] = []; for (const ch of t) { let c = A58.indexOf(ch); if (c < 0) return null; for (let i = 0; i < d.length; i++) { c += d[i] * 58; d[i] = c & 255; c >>= 8; } while (c) { d.push(c & 255); c >>= 8; } } for (let i = 0; i < t.length && t[i] === '1'; i++) d.push(0); return Uint8Array.from(d.reverse()); }

// ---- actions
/** the apps a chain really has. The names are fixed: the addresses are made from them */
export const KINDS = ['crown', 'wall', 'names', 'vote', 'fuel', 'apps', 'keys', 'solana'] as const; export type Kind = (typeof KINDS)[number];
/** new: an action in an app that came in through a block. Its addresses are made from the app id */
export type AnyKind = Kind | 'new';
export type Data = Record<string, string | number>;
const programs = new Map<Kind, Uint8Array>(), KEYS = new Map<string, Kind>();
/** the address of an app's program */
export const programOf = (k: Kind) => { let p = programs.get(k); if (!p) programs.set(k, (p = sha256Bytes(enc.encode('fork app ' + k)))); return p; };
export const stateOf = (k: Kind) => sha256Bytes(enc.encode('fork state ' + k));
/** a new app: its id is made from the fingerprints of its program and its card, and its two addresses are made from the id. All hex */
export const appId = (program: string, card: string) => toHex(sha256Bytes(fromHex(program), fromHex(card)));
export const appProgram = (id: string) => toHex(sha256Bytes(enc.encode('fork app '), fromHex(id))), appState = (id: string) => toHex(sha256Bytes(enc.encode('fork state '), fromHex(id)));
const isHex = (h: unknown, n: number) => typeof h === 'string' && h.length === n * 2 && /^[0-9a-f]*$/.test(h), whole = (h: unknown) => { if (!isHex(h, 32)) throw new Error('This is not a fingerprint.'); return fromHex(String(h)); };
const kindOf = (p: Uint8Array) => { if (!KEYS.size) for (const k of KINDS) KEYS.set(toHex(programOf(k)), k); return KEYS.get(toHex(p)); };
const u64 = (v: string | number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); return b; }, sized = (t: string | number, n: number) => { const b = unb58(String(t)); if (b?.length !== n) throw new Error('This is not the right length.'); return b; };
/** what an app is told */
export function instruction(k: AnyKind, d: Data): Uint8Array {
  if (k === 'keys') return Uint8Array.of(d.switch ? 11 : 10);
  // a whole transaction of Solana stands behind the action, here is only its fingerprint. {tx: hex}, open: Fork opens Solana's programs on this chain
  if (k === 'solana') return join(Uint8Array.of(d.open ? 21 : 20), sha256Bytes(fromHex(String(d.tx))));
  if (k === 'new') { const h = String(d.hex), q = fromHex(h); if (!isHex(h, q.length) || q.length < 1 || q.length > 127) throw new Error('An action has 1 to 127 bytes.'); return q; }
  if (k === 'apps') {
    if (!d.add) return join(Uint8Array.of(9), whole(d.id), Uint8Array.of(Number(d.pause)));
    const n = enc.encode(String(d.name)), by = enc.encode(String(d.by)), m = new Uint8Array(7), v = new DataView(m.buffer); v.setUint32(0, Number(d.size), true); v.setUint16(4, Number(d.vote), true); m[6] = n.length; return join(Uint8Array.of(8), whole(d.program), whole(d.card), m, n, by);
  }
  if (k === 'fuel') return d.gas ? join(Uint8Array.of(6), sized(d.mint, 32), u64(d.price)) : join(Uint8Array.of(7), sized(d.key, 32), u64(d.amount), sized(d.burn, 64));
  if (k === 'vote') { if (!d.open) return join(Uint8Array.of(5, Number(d.choice)), fromHex(String(d.tag))); const ends = new Uint8Array(8); new DataView(ends.buffer).setBigInt64(0, BigInt(d.ends), true); return join(Uint8Array.of(4, 0), ends, Uint8Array.of(Number(d.choices)), enc.encode(String(d.text))); }
  return k === 'crown' ? Uint8Array.of(1) : k === 'wall' ? Uint8Array.of(2, Number(d.x), Number(d.y), Number(d.c)) : join(Uint8Array.of(3), enc.encode(String(d.name)));
}
/** what a vote action says: {open: 1, ends (unix seconds), choices (how many), text} or {choice, tag (hex)}. null if chain/apps/vote.rs would not take these bytes */
function readVote(q: Uint8Array): Data | null {
  if (q[0] === 5) return q.length === 18 ? { choice: q[1], tag: toHex(q.subarray(2)) } : null; if (q[0] !== 4 || q[1] !== 0 || q.length < 12 || q.length > 123 || q[10] < 2 || q[10] > 8) return null;
  // a strange end is moved to the last moment a Date can hold, so no page falls over it
  const ends = Number(new DataView(q.buffer, q.byteOffset, q.length).getBigInt64(2, true)); return { open: 1, ends: Math.min(Math.max(ends, 0), 8.64e12), choices: q[10], text: dec.decode(q.subarray(11)) };
}
/** what a fuel action says: {gas: 1, mint, price} (which coin is the gas) or {key, amount, burn} (a burn, counted for a key). price and amount are base units, as text */
function readFuel(q: Uint8Array): Data | null {
  const n = (at: number) => String(new DataView(q.buffer, q.byteOffset, q.length).getBigUint64(at, true));
  return q[0] === 6 && q.length === 41 ? { gas: 1, mint: b58(q.subarray(1, 33)), price: n(33) } : q[0] === 7 && q.length === 105 ? { key: b58(q.subarray(1, 33)), amount: n(33), burn: b58(q.subarray(41)) } : null;
}
/** what Fork does with new apps: {add: 1, program, card, size, vote, name, by} or {pause: 0 | 1, id}. null if the engine would not take these bytes */
function readApps(q: Uint8Array): Data | null {
  if (q[0] === 9) return q.length === 34 && q[33] < 2 ? { pause: q[33], id: toHex(q.subarray(1, 33)) } : null; if (q[0] !== 8 || q.length < 74) return null;
  const v = new DataView(q.buffer, q.byteOffset, q.length), n = q[71], name = dec.decode(q.subarray(72, 72 + n)), by = dec.decode(q.subarray(72 + n)), fine = (t: string, most: number) => t.length <= most && /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(t);
  return fine(name, 24) && fine(by, 30) ? { add: 1, program: toHex(q.subarray(1, 33)), card: toHex(q.subarray(33, 65)), size: v.getUint32(65, true), vote: v.getUint16(69, true), name, by } : null;
}
/** the question and the choices of an opened vote. There is a word for every choice, whatever the text says */
export function pollText(d: Data): { question: string; choices: string[] } { const [question, ...l] = String(d.text).split('|'); return { question: question || 'A vote', choices: Array.from({ length: Number(d.choices) }, (_, i) => l[i]?.trim() || `Choice ${i + 1}`) }; }
/** the message that gets signed: one signer, one app, one instruction. The place of the recent block hash says which chain, and counts up. An action in a new app: {id, hex} */
export function message(chainId: Uint8Array, from: Uint8Array, count: bigint, k: AnyKind, d: Data): Uint8Array {
  const data = instruction(k, d), once = new Uint8Array(32); once.set(chainId.subarray(0, 24)); new DataView(once.buffer).setBigUint64(24, count, true);
  return join(Uint8Array.of(1, 0, 1, 3), from, k === 'new' ? fromHex(appState(toHex(whole(d.id)))) : stateOf(k), k === 'new' ? fromHex(appProgram(String(d.id))) : programOf(k), once, Uint8Array.of(1, 2, 2, 0, 1, data.length), data);
}
export const signed = (sig: Uint8Array, msg: Uint8Array) => join(Uint8Array.of(1), sig, msg);
export type Act = { /** the signature. With a quantum-safe one this is a fingerprint of what was signed: the signature itself is too long for a name */ sig: Uint8Array; from: Uint8Array; kind: AnyKind; data: Data; /** it has a quantum-safe signature */ safe: boolean; /** the new key this action brings to the chain */ pub?: Uint8Array };
const KEY = 1312, SEAL = 2420;
/** a signed transaction, read back. null if it is not one of ours. An address we do not know is a new app: {program (its address), hex} */
export function readAct(t: Uint8Array): Act | null {
  if (t[0] !== 1 || t[65] !== 1 || t[68] !== 3 || t.length < 203) return null; const kind: AnyKind = kindOf(t.subarray(133, 165)) ?? 'new';
  let i = 197; if (t[i++] !== 1) return null; i++; i += t[i] + 1; const n = t[i++], q = t.subarray(i, i + n), end = i + n, rest = t.length - end, big = kind === 'solana'; if (q.length !== n || (big ? n !== 33 || rest <= SEAL || rest > SEAL + 1232 || !same(sha256Bytes(t.subarray(end, t.length - SEAL)), q.subarray(1)) : rest && rest !== SEAL && rest !== KEY + SEAL)) return null;
  const data: Data | null = big ? (q[0] === 20 || q[0] === 21 ? { tx: toHex(t.subarray(end, t.length - SEAL)), open: q[0] === 21 ? 1 : 0 } : null) : kind === 'new' ? (n > 0 && n < 128 ? { program: toHex(t.subarray(133, 165)), hex: toHex(q) } : null) : kind === 'keys' ? (n === 1 && rest === KEY + SEAL && (q[0] === 10 || q[0] === 11) ? { key: toHex(sha256Bytes(t.subarray(end, end + KEY))), switch: q[0] === 11 ? 1 : 0 } : null) : kind === 'apps' ? readApps(q) : kind === 'vote' ? readVote(q) : kind === 'fuel' ? readFuel(q) : kind === 'crown' ? { take: 1 } : kind === 'wall' ? { x: q[1], y: q[2], c: q[3] } : { name: dec.decode(q.subarray(1)) }; if (!data) return null;
  return { sig: rest ? sha256Bytes(t.subarray(65, end)) : t.slice(1, 65), from: t.slice(69, 101), kind, data, safe: rest > 0, ...(!big && rest > SEAL && { pub: t.slice(end, end + KEY) }) };
}

// ---- the card of a new app
export type Card = { v: 1; slug: string; name: string; by: string; idea: string; about: string; rules: string[]; /** bytes of its state */ size: number; /** fingerprint of the page. null: the site draws this app itself */ page: string | null; /** fingerprint */ source: string; /** first byte of an action -> what people read after a name */ says: Record<string, string>; /** the number an app fails with -> a plain sentence */ no: Record<string, string>; height: { phone: number; wide: number }; keeper: string | null; try: { day: number; data: string }[]; /** the app wears other names and colors on this chain, #rrggbb */ sides?: [string, string]; colors?: [string, string]; /** the post on X the chain was made of */ tweet?: Post };
/** at most 14 letters, and none that turn the text around */
export const isSides = (v: unknown): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every((t) => typeof t === 'string' && t.trim().length > 0 && [...t].length <= 14 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(t));
export const isColors = (v: unknown): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every((t) => typeof t === 'string' && /^#[0-9a-f]{6}$/i.test(t));
const isPost = (p: unknown): p is Post => { const o = p as Post | null; return !!o && typeof o === 'object' && [o.id, o.url, o.author, o.handle, o.text].every((t) => typeof t === 'string') && Number.isFinite(o.time) && typeof o.cut === 'boolean' && Array.isArray(o.pics) && o.pics.length <= 2 && o.pics.every((t) => typeof t === 'string'); };
const MOST_CARD = 16384;
/** reads card.json. Its words come from strangers: they are only ever shown as text. null if something in it does not fit */
export function readCard(b: Uint8Array): Card | null {
  const text = (t: unknown, most: number): t is string => typeof t === 'string' && t.length > 0 && t.length <= most, words = (o: unknown, most: number) => !!o && typeof o === 'object' && Object.entries(o).every(([k, v]) => /^\d{1,10}$/.test(k) && text(v, most));
  try {
    const c = JSON.parse(dec.decode(b)) as Card, tall = (n: unknown) => Number.isInteger(n) && Number(n) >= 240 && Number(n) <= 1000;
    return b.length <= MOST_CARD && c?.v === 1 && /^[a-z][a-z0-9-]{1,23}$/.test(c.slug) && text(c.name, 24) && text(c.by, 30) && (c.tweet ? c.idea === '' || text(c.idea, 280) : text(c.idea, 280)) && (c.tweet ? c.about === '' || text(c.about, 140) : text(c.about, 140)) && Array.isArray(c.rules) && c.rules.length <= 6 && c.rules.every((r) => text(r, 160)) && Number.isInteger(c.size) && c.size > 0 && (c.page === null || isHex(c.page, 32)) && isHex(c.source, 32)
      && words(c.says, 40) && words(c.no, 120) && !!c.height && tall(c.height.phone) && tall(c.height.wide) && (c.keeper === null || typeof c.keeper === 'string') && Array.isArray(c.try) && c.try.every((t) => Number.isInteger(t?.day) && /^([0-9a-f]{2}){1,127}$/.test(t.data)) && (c.sides === undefined || isSides(c.sides)) && (c.colors === undefined || isColors(c.colors)) && (c.tweet === undefined || isPost(c.tweet)) ? c : null;
  } catch { return null; }
}

// ---- blocks
export type Raw = { n: number; time: number; parent: string; receipts: string; state: string; hash: string; txs: Uint8Array[]; raw: Uint8Array; /** the address of the browser that made it, '' = Fork's server */ maker: string; /** its signature: 'new' = quantum-safe, 'old', or '' = none in this block. On a quantum-safe chain a later block of the same maker signs for it */ seal: 'new' | 'old' | ''; /** the hash in the block is really the hash of what is in it */ ok: boolean };
export function readBlock(raw: Uint8Array): Raw {
  if (raw.length < 148) throw new Error('This block is too short.'); const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), txs: Uint8Array[] = [], many = v.getUint32(144, true); let i = 148;
  for (let k = 0; k < many; k++) { if (i + 4 > raw.length) throw new Error('This block is cut off.'); const len = v.getUint32(i, true); if (i + 4 + len > raw.length) throw new Error('This block is cut off.'); txs.push(raw.subarray(i + 4, i + 4 + len)); i += 4 + len; }
  // what is left: the address of the browser that made it, and a signature, 64 bytes or 2,420. The address is part of the hash
  const left = raw.length - i, by = left === 32 || left === 96 || left === 32 + SEAL ? raw.slice(i, i + 32) : new Uint8Array(0), own = sha256Bytes(raw.subarray(0, 48), sha256Bytes(raw.subarray(148, i)), raw.subarray(48, 112), by), hash = raw.subarray(112, 144);
  return { n: Number(v.getBigUint64(0, true)), time: Number(v.getBigInt64(8, true)), parent: toHex(raw.subarray(16, 48)), receipts: toHex(raw.subarray(48, 80)), state: toHex(raw.subarray(80, 112)), hash: toHex(hash), txs, raw, maker: by.length ? b58(by) : '', seal: left >= SEAL ? 'new' : left === 96 ? 'old' : '', ok: (left === 0 || left === SEAL || by.length === 32) && same(own, hash) };
}
/** many blocks in one answer: each with its length in front */
export function* readBlocks(all: Uint8Array): Generator<Raw> { const v = new DataView(all.buffer, all.byteOffset, all.byteLength); for (let i = 0; i + 4 <= all.length; ) { const len = v.getUint32(i, true); yield readBlock(all.slice(i + 4, i + 4 + len)); i += 4 + len; } }
