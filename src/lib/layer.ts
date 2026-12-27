import { onCurve } from './launchlab'; import { sha256Bytes } from './sha256'; import { b58, unb58 } from './wire';
/** Layer 2: a coin moves onto its own chain and back. The programs are Hyperlane's official ones, the same files that run on Solana, and Solana's own token programs. Here is only how to talk to them. See docs/LAYER2.md */
export const MAILBOX = 'E588QtVUvresuXq2KoNEwAmoifCzYGpRBdHByN9KQMbi', ISM = 'CaLiNiZpuWz9ddBqthAdX22QMRELEiw2pm1UQnsRnC91', LOCK = 'C7a43nYF9atxgJhfqoP2vc95exJcEQhvJqYbtCNkDf8f', MINTER = '49UtqAFzuJ8bk2zgYjnGMaU3Z2xVs9n1eFY8Y4dKozyY', NOOP = 'noopb9bkMVfRPU8AsbpTUg8AQkHtKwMYZiFUjNRtMmV';
export const SYSTEM = '11111111111111111111111111111111', BUDGET = 'ComputeBudget111111111111111111111111111111', RENT = 'SysvarRent111111111111111111111111111111111', TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', TOKEN22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
/** the two sides of the test. The numbers are ours, not the ones of real networks, so no message of the test means anything anywhere else */
export const SOLANA_SIDE = 990000, CHAIN_SIDE = 990001, PLACES = 6, UNIT = 10n ** 6n;
export const programsOf = (side: number) => [MAILBOX, ISM, side === SOLANA_SIDE ? LOCK : MINTER, NOOP], routerOf = (side: number) => (side === SOLANA_SIDE ? LOCK : MINTER), other = (side: number) => (side === SOLANA_SIDE ? CHAIN_SIDE : SOLANA_SIDE);

// ---- bytes and addresses
const enc = new TextEncoder(), cat = (...p: (Uint8Array | string | number[])[]) => { const l = p.map((x) => (typeof x === 'string' ? enc.encode(x) : Uint8Array.from(x))), o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
export const key = (a: string): Uint8Array => { const b = unb58(a); if (b?.length !== 32) throw new Error('This is not an address.'); return b; };
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; }, u64 = (n: bigint | number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; }, vec = (b: Uint8Array) => cat(u32(b.length), b), ONE = new Uint8Array(8).fill(1);
const seen = new Map<string, string>();
/** an address that belongs to a program */
export function pda(program: string, ...seeds: (string | Uint8Array)[]): string { const s = cat(...seeds), k = program + b58(s) + seeds.length, old = seen.get(k); if (old) return old; for (let bump = 255; bump >= 0; bump--) { const a = sha256Bytes(s, Uint8Array.of(bump), key(program), enc.encode('ProgramDerivedAddress')); if (!onCurve(a)) { const t = b58(a); if (seen.size > 4000) seen.clear(); seen.set(k, t); return t; } } throw new Error('no address'); }
export const holding = (owner: string, mint: string, program: string) => pda(ATA, key(owner), key(program), key(mint));
/** the address of the i-th extra signer of a transaction. Only this person can use it, and only with this number */
export const once = (who: Uint8Array, number: bigint, i = 1) => b58(sha256Bytes(enc.encode('fork one-time key'), who, u64(number), Uint8Array.of(i)));
const inbox = pda(MAILBOX, 'hyperlane', '-', 'inbox'), outbox = pda(MAILBOX, 'hyperlane', '-', 'outbox'), access = pda(ISM, 'multisig_ism_message_id', '-', 'access_control'), domain = (d: number) => pda(ISM, 'multisig_ism_message_id', '-', u32(d), '-', 'domain_data');
export const OUTBOX = outbox, tokenOf = (p: string) => pda(p, 'hyperlane_message_recipient', '-', 'handle', '-', 'account_metas'), payerOf = (p: string) => pda(p, 'hyperlane_token', '-', 'ata_payer'); const teller = (p: string) => pda(p, 'hyperlane_dispatcher', '-', 'dispatch_authority');
/** where the real coins are locked, and the coin on its own chain */
export const VAULT = pda(LOCK, 'hyperlane_token', '-', 'escrow'), COIN = pda(MINTER, 'hyperlane_token', '-', 'mint');
export const sentOf = (one: string) => pda(MAILBOX, 'hyperlane', '-', 'dispatched_message', '-', key(one)), doneOf = (id: Uint8Array) => pda(MAILBOX, 'hyperlane', '-', 'processed_message', '-', id);

// ---- a transaction of Solana, written by hand
export type Meta = { key: string; signer?: boolean; write?: boolean }; export type Ix = { program: string; keys: Meta[]; data: Uint8Array };
const r = (k: string): Meta => ({ key: k }), w = (k: string): Meta => ({ key: k, write: true }), s = (k: string): Meta => ({ key: k, signer: true, write: true }), short = (n: number) => { const o: number[] = []; for (; n > 127; n >>= 7) o.push((n & 127) | 128); o.push(n); return Uint8Array.from(o); };
/** the whole transaction. The places of the old signatures stay empty: the quantum-safe one around it covers everything */
export function write(payer: string, list: Ix[], stamp: Uint8Array): Uint8Array {
  const all = new Map<string, Meta>([[payer, s(payer)]]); for (const i of list) for (const m of [...i.keys, r(i.program)]) { const a = all.get(m.key) ?? { key: m.key }; all.set(m.key, { key: m.key, signer: a.signer || m.signer, write: a.write || m.write }); }
  const rank = (m: Meta) => (m.key === payer ? -1 : (m.signer ? 0 : 2) + (m.write ? 0 : 1)), keys = [...all.values()].sort((a, b) => rank(a) - rank(b)), at = new Map(keys.map((m, i) => [m.key, i])), signers = keys.filter((m) => m.signer).length;
  const body = cat([signers, keys.filter((m) => m.signer && !m.write).length, keys.filter((m) => !m.signer && !m.write).length], short(keys.length), ...keys.map((m) => key(m.key)), stamp, short(list.length), ...list.map((i) => cat([at.get(i.program)!], short(i.keys.length), i.keys.map((m) => at.get(m.key)!), short(i.data.length), i.data)));
  const t = cat(short(signers), new Uint8Array(64 * signers), body); if (t.length > 1232) throw new Error('This transaction is too big.'); return t;
}
export type Read = { signers: string[]; keys: Meta[]; ixs: { program: string; keys: string[]; data: Uint8Array }[]; stamp: string };
/** null = not a transaction in the old or the "0" format without a table */
export function read(t: Uint8Array): Read | null {
  try {
    let i = 0; const num = () => { let n = 0, k = 0, b; do { b = t[i++]; if (b === undefined) throw 0; n |= (b & 127) << k; k += 7; } while (b & 128); return n; }, take = (n: number) => { if (i + n > t.length) throw 0; return t.subarray(i, (i += n)); };
    const n = num(); take(64 * n); let v0 = false; if (t[i] & 128) { if (t[i] !== 128) return null; v0 = true; i++; } const [a, b, c] = take(3), keys = Array.from({ length: num() }, () => b58(take(32))), stamp = b58(take(32));
    const ixs = Array.from({ length: num() }, () => { const p = take(1)[0], l = [...take(num())], data = take(num()).slice(); return { program: keys[p], keys: l.map((x) => keys[x]), data }; }); if (v0 && num()) return null; if (i !== t.length || a !== n || ixs.some((x) => !x.program || x.keys.includes(undefined as never))) return null;
    return { signers: keys.slice(0, a), stamp, ixs, keys: keys.map((k, x) => ({ key: k, signer: x < a, write: x < a - b || (x >= a && x < keys.length - c) })) };
  } catch { return null; }
}

// ---- what can be done
const ix = (program: string, keys: Meta[], data: Uint8Array): Ix => ({ program, keys, data });
export const units = (n: number) => ix(BUDGET, [], cat([2], u32(n))), pay = (from: string, to: string, lamports: bigint | number) => ix(SYSTEM, [s(from), w(to)], cat(u32(2), u64(lamports)));
/** makes the place where somebody holds a coin, if it is not there yet */
export const openHolding = (payer: string, owner: string, mint: string, program: string) => ix(ATA, [s(payer), w(holding(owner, mint, program)), r(owner), r(mint), r(SYSTEM), r(program)], Uint8Array.of(1));
export const newMint = (payer: string, mint: string) => [ix(SYSTEM, [s(payer), s(mint)], cat(u32(0), u64(1461600), u64(82), key(TOKEN))), ix(TOKEN, [w(mint)], cat([20, PLACES], key(payer), [0]))];
export const mintTo = (mint: string, owner: string, by: string, amount: bigint) => ix(TOKEN, [w(mint), w(holding(owner, mint, TOKEN)), { key: by, signer: true }], cat([7], u64(amount)));
/** from one person to another, on one side */
export const give = (from: string, to: string, mint: string, program: string, amount: bigint) => [openHolding(from, to, mint, program), ix(program, [w(holding(from, mint, program)), r(mint), w(holding(to, mint, program)), { key: from, signer: true }], cat([12], u64(amount), [PLACES]))];
const router = (side: number, mint: string) => (side === SOLANA_SIDE ? { p: LOCK, program: TOKEN, mint } : { p: MINTER, program: TOKEN22, mint: COIN });
/** onto the other side: here the coins are locked (or taken away), and a message says so. one: a one-time address, it names the message */
export function move(side: number, mint: string, who: string, to: string, amount: bigint, one: string): Ix {
  const { p, program, mint: m } = router(side, mint), mine = holding(who, m, program), much = new Uint8Array(32); much.set(u64(amount)); // a U256, the small end first
  return ix(p, [r(SYSTEM), r(NOOP), r(tokenOf(p)), r(MAILBOX), w(outbox), r(teller(p)), s(who), { key: one, signer: true }, w(sentOf(one)), r(program), w(m), w(mine), ...(side === SOLANA_SIDE ? [w(VAULT)] : [])], cat(ONE, [1], u32(other(side)), key(to), much));
}
/** a message arrives. meta: the signatures of the signers. Anybody may bring it, they decide */
export function arrive(side: number, mint: string, by: string, m: Uint8Array, meta: Uint8Array, id: Uint8Array): Ix[] {
  const { p, program, mint: coin } = router(side, mint), to = b58(m.subarray(77, 109)), from = new DataView(m.buffer, m.byteOffset).getUint32(5);
  return [units(500000), pay(by, payerOf(p), 5_000_000), ix(MAILBOX, [s(by), r(SYSTEM), w(inbox), r(pda(MAILBOX, 'hyperlane', '-', 'process_authority', '-', key(p))), w(doneOf(id)), r(tokenOf(p)), r(NOOP), r(ISM), r(domain(from)), r(p), r(SYSTEM), r(tokenOf(p)), r(to), r(program), r(ATA), w(coin), w(holding(to, coin, program)), w(payerOf(p)), ...(side === SOLANA_SIDE ? [w(VAULT)] : [])], cat([1], vec(meta), vec(m)))];
}
/** What Fork does once on each side, one transaction after the other. The last one gives every right away: after it nobody can change the signers, the lock or the coin any more, Fork included */
export function setUp(side: number, by: string, mint: string, signers: Uint8Array[], need: number): Ix[][] {
  const { p, program, mint: coin } = router(side, mint), me = { key: by, signer: true };
  return [
    [units(500000), ix(MAILBOX, [r(SYSTEM), s(by), w(inbox), w(outbox)], cat([0], u32(side), key(ISM), u64(0), u64(0), key(by))), ix(ISM, [s(by), w(access), r(SYSTEM)], cat(ONE, [0])), ix(ISM, [s(by), r(access), w(domain(other(side))), r(SYSTEM)], cat(ONE, [1], u32(other(side)), u32(signers.length), ...signers, [need]))],
    [units(500000), ix(p, [r(SYSTEM), w(tokenOf(p)), w(teller(p)), s(by), ...(side === SOLANA_SIDE ? [r(TOKEN), w(mint), r(RENT), w(VAULT), w(payerOf(p))] : [w(COIN), w(payerOf(p))])], cat(ONE, [0], key(MAILBOX), [0], [0], [PLACES, PLACES])),
      ...(side === SOLANA_SIDE ? [] : [ix(program, [w(coin)], cat([39, 0], new Uint8Array(32), key(coin))), ix(program, [w(coin)], cat([20, PLACES], key(coin), [0]))]), ix(p, [r(SYSTEM), w(tokenOf(p)), s(by)], cat(ONE, [2], u32(other(side)), [1], key(routerOf(other(side)))))],
    [ix(MAILBOX, [w(outbox), me], Uint8Array.of(9, 0)), ix(ISM, [me, w(access)], cat(ONE, [3, 0])), ix(p, [w(tokenOf(p)), me], cat(ONE, [7, 0]))],
  ];
}

// ---- what accounts say
export type Account = { lamports: bigint; runs: boolean; owner: string; data: Uint8Array };
/** the answer of the engine: lamports u64, executable u8, owner 32, data */
export const account = (b: Uint8Array): Account => ({ lamports: new DataView(b.buffer, b.byteOffset).getBigUint64(0, true), runs: b[8] === 1, owner: b58(b.subarray(9, 41)), data: b.subarray(41) });
const big = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getBigUint64(at, true);
export const amountOf = (a: Account | null) => (a && (a.owner === TOKEN || a.owner === TOKEN22) && a.data.length >= 165 ? big(a.data, 64) : 0n), supplyOf = (a: Account | null) => (a && a.data.length >= 82 ? big(a.data, 36) : 0n);
export type Message = { nonce: number; from: number; sender: string; dest: number; router: string; to: string; amount: bigint; bytes: Uint8Array };
/** a message that a mailbox really took: 1, "DISPATCH", nonce, slot, its one-time address, the message */
export function messageOf(a: Account | null): Message | null {
  if (!a || a.owner !== MAILBOX || a.data.length < 53 + 77 || a.data[0] !== 1 || new TextDecoder().decode(a.data.subarray(1, 9)) !== 'DISPATCH') return null; return parse(a.data.subarray(53));
}
export function parse(b: Uint8Array): Message | null {
  if (b.length < 77 + 64 || b[0] !== 3) return null; const v = new DataView(b.buffer, b.byteOffset), m = b.subarray(77); if (m.subarray(32, 56).some((x) => x)) return null;
  return { nonce: v.getUint32(1), from: v.getUint32(5), sender: b58(b.subarray(9, 41)), dest: v.getUint32(41), router: b58(b.subarray(45, 77)), to: b58(m.subarray(0, 32)), amount: v.getBigUint64(77 + 56), bytes: b };
}
/** does it say what a message of this lock and this coin has to say? */
export const right = (m: Message, side: number) => m.from === side && m.dest === other(side) && m.sender === routerOf(side) && m.router === routerOf(other(side)) && m.amount > 0n;
/** what a transaction of the test does, for the page that shows it. null: something else, like a step of the set-up */
export function told(t: Uint8Array): { does: 'move' | 'give' | 'arrive' | 'coins'; amount: bigint; to: string } | null {
  for (const i of read(t)?.ixs ?? []) {
    const v = new DataView(i.data.buffer, i.data.byteOffset, i.data.length); if ((i.program === LOCK || i.program === MINTER) && i.data.length === 77 && i.data[8] === 1) return { does: 'move', amount: v.getBigUint64(45, true), to: b58(i.data.subarray(13, 45)) };
    if (i.program === MAILBOX && i.data[0] === 1 && i.data.length > 9) { const m = parse(i.data.subarray(9 + v.getUint32(1, true))); if (m) return { does: 'arrive', amount: m.amount, to: m.to }; }
    if ((i.program === TOKEN || i.program === TOKEN22) && i.data[0] === 12 && i.data.length === 10) return { does: 'give', amount: v.getBigUint64(1, true), to: i.keys[2] }; if (i.program === TOKEN && i.data[0] === 7 && i.data.length === 9) return { does: 'coins', amount: v.getBigUint64(1, true), to: i.keys[1] };
  } return null;
}
