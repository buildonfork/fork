import { join, key32, short } from './burn'; import { b58 } from './wire';
/** Any Solana transaction, byte for byte. burn.ts and launchlab.ts write theirs by hand; this one puts the accounts in order by itself */
export type Meta = { key: string; w?: boolean; s?: boolean }; export type Ix = { program: string; accounts: Meta[]; data: Uint8Array };
export const w = (key: string): Meta => ({ key, w: true }), r = (key: string): Meta => ({ key }), sw = (key: string): Meta => ({ key, w: true, s: true });
export const u64 = (...l: bigint[]) => { const b = new Uint8Array(l.length * 8), v = new DataView(b.buffer); l.forEach((n, i) => v.setBigUint64(i * 8, n, true)); return b; };
export const SYSTEM = '11111111111111111111111111111111', BUDGET = 'ComputeBudget111111111111111111111111111111';
export const budget = (units: number, price = 150_000n): Ix[] => { const u = Uint8Array.of(2, 0, 0, 0, 0); new DataView(u.buffer).setUint32(1, units, true); return [{ program: BUDGET, accounts: [], data: u }, { program: BUDGET, accounts: [], data: join(Uint8Array.of(3), u64(price)) }]; };
export const transfer = (from: string, to: string, lamports: bigint): Ix => ({ program: SYSTEM, accounts: [sw(from), w(to)], data: join(Uint8Array.of(2, 0, 0, 0), u64(lamports)) });
/** the bytes everybody signs. The first signer pays. table: a lookup table that is already on Solana, for transactions with many accounts */
export function message(payer: string, list: Ix[], blockhash: string, table?: { key: string; addresses: string[] }): { message: Uint8Array; signers: string[] } {
  const all = new Map<string, { w: boolean; s: boolean; p: boolean }>(), put = (k: string, W = false, S = false, P = false) => { const o = all.get(k); all.set(k, { w: W || !!o?.w, s: S || !!o?.s, p: P || !!o?.p }); };
  put(payer, true, true); for (const i of list) { for (const a of i.accounts) put(a.key, a.w, a.s); put(i.program, false, false, true); }
  const far = (k: string) => { const o = all.get(k)!; return !!table && !o.s && !o.p && table.addresses.includes(k); }, rank = (k: string) => { const o = all.get(k)!; return (o.s ? 0 : 2) + (o.w ? 0 : 1); }, near = [...all.keys()].filter((k) => !far(k)).sort((a, b) => (a === payer ? -1 : b === payer ? 1 : rank(a) - rank(b)));
  const n = (f: (o: { w: boolean; s: boolean }) => boolean) => near.filter((k) => f(all.get(k)!)).length, looked = [...all.keys()].filter(far), lw = looked.filter((k) => all.get(k)!.w), lr = looked.filter((k) => !all.get(k)!.w), order = [...near, ...lw, ...lr], at = new Map(order.map((k, i) => [k, i])), bytes = (l: number[]) => Uint8Array.from(l), signers = near.slice(0, n((o) => o.s));
  const body = join(bytes([signers.length, n((o) => o.s && !o.w), n((o) => !o.s && !o.w)]), short(near.length), ...near.map(key32), key32(blockhash), short(list.length), ...list.flatMap((i) => [bytes([at.get(i.program)!]), short(i.accounts.length), bytes(i.accounts.map((a) => at.get(a.key)!)), short(i.data.length), i.data]));
  if (!table) return { message: body, signers }; const spot = (l: string[]) => join(short(l.length), bytes(l.map((k) => table.addresses.indexOf(k)))); return { message: join(bytes([128]), body, looked.length ? join(short(1), key32(table.key), spot(lw), spot(lr)) : short(0)), signers };
}
/** puts the signatures in front. Who has not signed yet gets empty bytes */
export const pack = (m: { message: Uint8Array; signers: string[] }, sigs: Record<string, Uint8Array> = {}) => join(short(m.signers.length), ...m.signers.map((k) => sigs[k] ?? new Uint8Array(64)), m.message);
export const addr = (b: Uint8Array) => b58(b);
