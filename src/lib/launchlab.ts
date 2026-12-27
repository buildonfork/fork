import { join, key32, parse, short, TOKEN } from './burn'; import { sha256Bytes } from './sha256'; import { b58, same, unb58 } from './wire';
/** The launch of a coin on Raydium LaunchLab, byte for byte, written from Raydium's public description of the program (docs.raydium.io). None of their code is in here. */
export const LAB = 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj', CURVE = '6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX', PLATFORM = process.env.NEXT_PUBLIC_COIN_PLATFORM || 'CS26bjsXG9GhrPs3q8cStjjRuix849wbTo3moMpuJidZ', WSOL = 'So11111111111111111111111111111111111111112';
const META = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s', SYSTEM = '11111111111111111111111111111111', RENT = 'SysvarRent111111111111111111111111111111111', BUDGET = 'ComputeBudget111111111111111111111111111111', /** what some wallets add to protect the person: it can only stop a transaction */ GUARD = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95';
const enc = new TextEncoder(), P = (1n << 255n) - 19n, D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const pow = (b: bigint, e: bigint) => { let r = 1n; for (b %= P; e; e >>= 1n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; } return r; };
/** is this a point on the curve of the keys? An address made by a program never is */
export function onCurve(k: Uint8Array): boolean { let y = 0n; for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? k[i] & 127 : k[i]); if (y >= P) return false; const y2 = (y * y) % P, u = (y2 - 1n + P) % P, v = (D * y2 + 1n) % P, x2 = (u * pow(v, P - 2n)) % P; return x2 === 0n ? !(k[31] & 128) : pow(x2, (P - 1n) / 2n) === 1n; }
/** an address that belongs to a program */
export function pda(seeds: Uint8Array[], program: Uint8Array): Uint8Array { for (let bump = 255; bump >= 0; bump--) { const a = sha256Bytes(...seeds, Uint8Array.of(bump), program, enc.encode('ProgramDerivedAddress')); if (!onCurve(a)) return a; } throw new Error('no address'); }
export const poolOf = (mint: string, quote = WSOL) => b58(pda([enc.encode('pool'), key32(mint), key32(quote)], key32(LAB)));
/** Raydium's setting for a curve that is paid in this coin. It is only on Solana when Raydium has added the coin as a pair. The second way of Chain Pairs, see docs/PAIRS.md */
export const curveOf = (quote: string, index = 0) => b58(pda([enc.encode('global_config'), key32(quote), Uint8Array.of(0), Uint8Array.of(index & 255, index >> 8)], key32(LAB)));
const u64 = (...l: bigint[]) => { const b = new Uint8Array(l.length * 8), v = new DataView(b.buffer); l.forEach((n, i) => v.setBigUint64(i * 8, n, true)); return b; }, text = (t: string) => { const b = enc.encode(t), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, b.length, true); return join(n, b); };
export type LaunchTx = { wallet: string; mint: string; name: string; ticker: string; uri: string; blockhash: string; /** paid in this coin instead of SOL. target: how much of it (base units) lets the coin graduate. Nothing on the site uses this yet */ pair?: { mint: string; target: bigint } };
/** 1,000,000,000 coins with 6 decimals, 79.31% for the curve, 85 SOL to graduate into a normal pool (1). Then no locked coins, and the creator fee in SOL only (0) */
const data = (t: LaunchTx) => join(Uint8Array.of(67, 153, 175, 39, 218, 16, 38, 32, 6), text(t.name), text(t.ticker), text(t.uri), Uint8Array.of(0), u64(10n ** 15n, 793_100_000_000_000n, t.pair?.target ?? 85_000_000_000n), Uint8Array.of(1), u64(0n, 0n, 0n), Uint8Array.of(0));
/** the message both sign: first the wallet, which pays, then the key of the coin */
export function launchMessage(t: LaunchTx): Uint8Array {
  const lab = key32(LAB), mint = key32(t.mint), quote = key32(t.pair?.mint ?? WSOL), meta = key32(META), pool = pda([enc.encode('pool'), mint, quote], lab), vault = (m: Uint8Array) => pda([enc.encode('pool_vault'), pool, m], lab);
  if (t.wallet === t.mint) throw new Error('A coin needs a key of its own.');
  const keys = [key32(t.wallet), mint, pool, vault(mint), vault(quote), pda([enc.encode('metadata'), meta, mint], meta), /* only read from here */ key32(t.pair ? curveOf(t.pair.mint) : CURVE), key32(PLATFORM), pda([enc.encode('vault_auth_seed')], lab), quote, key32(TOKEN), meta, key32(SYSTEM), key32(RENT), pda([enc.encode('__event_authority')], lab), lab, key32(BUDGET)];
  const d = data(t), units = Uint8Array.of(2, 0, 0, 0, 0), price = join(Uint8Array.of(3), u64(150_000n)); new DataView(units.buffer).setUint32(1, 400_000, true);
  const accounts = Uint8Array.of(0, 0, 6, 7, 8, 2, 1, 9, 3, 4, 5, 10, 10, 11, 12, 13, 14, 15);
  return join(Uint8Array.of(2, 0, 11), short(keys.length), ...keys, key32(t.blockhash), Uint8Array.of(3, 16, 0, units.length), units, Uint8Array.of(16, 0, price.length), price, Uint8Array.of(15), short(accounts.length), accounts, short(d.length), d);
}
export const withSigs = (message: Uint8Array, wallet: Uint8Array | null, coin: Uint8Array | null) => join(Uint8Array.of(2), wallet ?? new Uint8Array(64), coin ?? new Uint8Array(64), message);
/** the wallet gave it back signed. '' = it still makes exactly this coin and nothing else, so the key of the coin may sign it */
export function altered(asked: Uint8Array, raw: Uint8Array): string {
  try {
    const a = parse(asked), b = parse(raw), lab = key32(LAB), at = (p: typeof a, l: Uint8Array) => Array.from(l, (i) => (p.keys[i] ? b58(p.keys[i]) : '?')).join(), one = (p: typeof a) => p.list.filter((q) => p.keys[q.program] && same(p.keys[q.program], lab)); const [x] = one(a), y = one(b);
    if (b.sigs.length !== 2 || !same(a.keys[0], b.keys[0]) || !same(a.keys[1], b.keys[1])) return 'other signers'; if (y.length !== 1 || !same(x.data, y[0].data) || at(a, x.accounts) !== at(b, y[0].accounts)) return 'another launch';
    const fine = [LAB, BUDGET, GUARD]; return b.list.every((q) => b.keys[q.program] && fine.includes(b58(b.keys[q.program]))) ? '' : 'something added';
  } catch { return 'not a transaction'; }
}
export const messageOf = (raw: Uint8Array) => parse(raw).message, sigOf = (raw: Uint8Array) => b58(parse(raw).sigs[0]), walletSig = (raw: Uint8Array) => parse(raw).sigs[0];
export const isKey = (t: string) => unb58(t)?.length === 32;
