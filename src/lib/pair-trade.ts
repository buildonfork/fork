import { join, key32, TOKEN, MEMO } from './burn'; import { CURVE, LAB, PLATFORM, WSOL, poolOf } from './launchlab'; import { ATA, CLMM, CPMM, ROUTER, SPACING, SYSTEM, TOKEN22, arrayOf, arrayStart, ataOf, budget, closeAccount, liquidityFor, makeAta, num, pairPool, pdaOf, rootAt, sendSol, startAt, startPrice, syncSol, type Ix, type Table, SUPPLY, SHARES } from './pair-tx'; import { b58 } from './wire';
/** One buy or sell through all levels: SOL, the main coin, and every coin that is paired with the one before. See docs/PAIRS.md */
type Pot = { mint: string; pool: string; solVault: string; coinVault: string; /** what the price is made of */ sol: bigint; coin: bigint; /** parts of a million that go away: from the SOL side always, and `pool` from what comes in */ fee: { sol: number; in: number } };
/** the main coin trades against SOL: in a normal pool, or still on the curve it was launched on */
export type Root = (Pot & { kind: 'pool'; seenAt: string }) | (Pot & { kind: 'curve'; /** coins the curve still sells */ left: bigint; /** who launched it */ by: string });
export type Level = { mint: string; parent: string; pool: string; vault0: string; vault1: string; seenAt: string; liquidity: bigint; root: bigint; tick: number; bits: Uint8Array; open: boolean };
export type Route = { root: Root; levels: Level[]; tables: Table[]; /** coins the wallet has an account for, and how much is in it */ has: Record<string, bigint>; /** SOL of the wallet, in lamports */ sol: bigint };
/** the way to a coin: the main coin first, then every level. low = the step the price started from */
export type Way = { root: string; levels: { mint: string; low: number; table: string }[] };
/** more do not fit into one transaction. Measured, see docs/PAIRS.md */
export const MOST_LEVELS = 4;
/** the setting of the pools that coins of Fork graduate into, and their fees in parts of a million */
const NORMAL = '2LUhdN19zFJU7fUjWyRB5CfHmGSsA32NhL7qHmNj2rnB', M = 1_000_000n, LEVEL_FEE = 10_000;

// ---- reading pools
const at = (d: Uint8Array, i: number) => b58(d.subarray(i, i + 32)), n = (d: Uint8Array, i: number, bytes = 8) => { let v = 0n; for (let k = bytes - 1; k >= 0; k--) v = (v << 8n) | BigInt(d[i + k]); return v; }, begins = (d: Uint8Array | null, size: number): d is Uint8Array => !!d && d.length >= size && [247, 237, 227, 245, 215, 195, 222, 70].every((v, i) => d[i] === v);
export function readLevel(pool: string, d: Uint8Array | null, mint: string, low: number): Level {
  if (!begins(d, 1544) || at(d, 73) !== mint) throw new Error('This coin has no pool.');
  const l = { mint, parent: at(d, 105), pool, vault0: at(d, 137), vault1: at(d, 169), seenAt: at(d, 201), liquidity: n(d, 237, 16), root: n(d, 253, 16), tick: Number(BigInt.asIntN(32, n(d, 269, 4))), bits: d.slice(904, 1032), open: !(d[389] & 16) };
  // everything was sold back, and the price fell below the start, where nothing is for sale: the next buy starts at the start
  if (!l.liquidity && l.tick < low) { const s = startAt(startPrice({ low })); l.root = rootAt(low); l.liquidity = SHARES.reduce((a, p) => a + liquidityFor(s, (SUPPLY * p) / 100n), 0n); } return l;
}
/** the arrays of price steps a trade can touch: from where the price stands, the next ones that hold liquidity in this direction */
export function arraysFor(l: Level, down: boolean, most = 3): string[] {
  const size = 60 * SPACING, has = (start: number) => { const i = start / size + 512; return i >= 0 && i < 1024 && !!(l.bits[i >> 3] & (1 << (i & 7))); }, out: string[] = []; let s = arrayStart(l.tick);
  for (let k = 0; k < 1024 && out.length < most; k++, s += down ? -size : size) if (has(s)) out.push(arrayOf(l.pool, s)); return out;
}
const normalPool = (mint: string) => pdaOf(CPMM, 'pool', key32(NORMAL), key32(WSOL), key32(mint)), normalVault = (pool: string, mint: string) => pdaOf(CPMM, 'pool_vault', key32(pool), key32(mint));
/** everything a trade needs, in one question to Solana. ask: many addresses in, their bytes out */
export async function loadRoute(ask: (keys: string[]) => Promise<({ data: Uint8Array; lamports: bigint } | null)[]>, way: Way, wallet?: string): Promise<Route> {
  const { root: main, levels } = way, curve = poolOf(main), pool = normalPool(main), sv = normalVault(pool, WSOL), cv = normalVault(pool, main), mints = [main, ...levels.map((l) => l.mint)], pools = levels.map((l, i) => pairPool(l.mint, mints[i]).pool), keys = [curve, pool, sv, cv, NORMAL, PLATFORM, CURVE, ...pools, ...levels.map((l) => l.table), ...(wallet ? [wallet, ataOf(wallet, WSOL), ...mints.map((m) => ataOf(wallet, m))] : [])];
  if (levels.length > MOST_LEVELS) throw new Error('This coin is too many levels deep.'); const got = await ask(keys), d = (k: string) => got[keys.indexOf(k)]?.data ?? null, p = d(pool), c = d(curve), rate = (k: string, i: number) => { const b = d(k); if (!b) throw new Error('Solana does not show the fees.'); return Number(n(b, i)); }; let root: Root;
  if (begins(p, 637) && d(sv) && d(cv)) {
    const own = (v: string, i: number) => n(d(v)!, 64) - n(p, 341 + i) - n(p, 357 + i) - n(p, 397 + i), side = p[389], on = p[390] === 1; if (on && side !== 1) throw new Error('The fees of this pool work in another way.'); /* SOL is always the first coin there, and the fee of the launcher is taken in SOL only */ if (p[329] & 4) throw new Error('This pool is closed right now.');
    root = { kind: 'pool', mint: main, pool, solVault: sv, coinVault: cv, seenAt: at(p, 296), sol: own(sv, 0), coin: own(cv, 8), fee: { sol: on ? rate(NORMAL, 108) : 0, in: rate(NORMAL, 12) } };
  } else {
    if (!begins(c, 429) || c[17] !== 0) throw new Error('This coin cannot be traded right now.'); if (at(c, 173) !== PLATFORM || at(c, 141) !== CURVE) throw new Error('This coin was launched somewhere else.');
    root = { kind: 'curve', mint: main, pool: curve, solVault: at(c, 301), coinVault: at(c, 269), sol: n(c, 45) + n(c, 61), coin: n(c, 37) - n(c, 53), left: n(c, 29) - n(c, 53), by: at(c, 333), fee: { sol: rate(CURVE, 27) + rate(PLATFORM, 104) + rate(PLATFORM, 720), in: 0 } };
  }
  const has: Record<string, bigint> = {}; if (wallet) for (const m of [WSOL, ...mints]) { const b = d(ataOf(wallet, m)); if (b && b.length >= 165) has[m] = n(b, 64); }
  return { root, levels: levels.map((l, i) => { const r = readLevel(pools[i], d(pools[i]), l.mint, l.low); if (!r.open) throw new Error('This pool is closed right now.'); return r; }), tables: levels.flatMap((l) => { const b = d(l.table); return b && b.length > 56 && b[0] === 1 ? [{ at: l.table, list: Array.from({ length: (b.length - 56) >> 5 }, (_, i) => at(b, 56 + i * 32)) }] : []; }), has, sol: wallet ? (got[keys.indexOf(wallet)]?.lamports ?? 0n) : 0n };
}

// ---- what comes out
const up = (a: bigint, b: bigint) => (a + b - 1n) / b, part = (v: bigint, f: number) => up(v * BigInt(f), M), Q = 1n << 64n;
function rootOut(r: Root, v: bigint, buy: boolean): bigint {
  if (buy) { const x = v - part(v, r.fee.sol + r.fee.in), out = x > 0n ? (r.coin * x) / (r.sol + x) : 0n; if (r.kind === 'curve' && out > r.left) throw new Error('This is more than the launch curve still sells. Try less.'); return out; }
  const x = v - part(v, r.fee.in), out = x > 0n ? (r.sol * x) / (r.coin + x) : 0n; return out - part(out, r.fee.sol);
}
function levelOut(l: Level, v: bigint, buy: boolean): bigint {
  const x = v - part(v, LEVEL_FEE), L = l.liquidity, p = l.root; if (x <= 0n || !L) return 0n; if (buy) { const q = p + (x * Q) / L; return (L * Q * (q - p)) / q / p; } const q = up(L * Q * p, L * Q + x * p); return (L * (p - q)) / Q;
}
/** SOL for one whole coin of the last level, without any fee */
export const priceOf = (r: Pick<Route, 'root' | 'levels'>) => r.levels.reduce((p, l) => p * (Number(l.root) / 2 ** 64) ** 2, Number(r.root.sol) / Number(r.root.coin) / 1000);
export type Quote = { out: bigint; /** what comes out of each pool, in the order of the trade */ steps: bigint[]; /** percent, all levels together */ fee: number; fees: { mint: string; percent: number }[]; /** percent the price gets worse because of this trade */ impact: number };
export function quote(r: Route, amount: bigint, buy: boolean): Quote {
  const steps: bigint[] = [], go = (v: bigint) => { steps.push(v); return v; }; let v = amount; if (buy) { v = go(rootOut(r.root, v, true)); for (const l of r.levels) v = go(levelOut(l, v, true)); } else { for (const l of [...r.levels].reverse()) v = go(levelOut(l, v, false)); v = go(rootOut(r.root, v, false)); }
  const rf = (r.root.fee.sol + r.root.fee.in) / 1e4, fees = [{ mint: r.root.mint, percent: rf }, ...r.levels.map((l) => ({ mint: l.mint, percent: LEVEL_FEE / 1e4 }))], keep = fees.reduce((k, f) => k * (1 - f.percent / 100), 1), p = priceOf(r), sol = Number(buy ? amount : v) / 1e9, coin = Number(buy ? v : amount) / 1e6, best = buy ? (sol * keep) / p : coin * p * keep;
  return { out: v, steps, fee: (1 - keep) * 100, fees, impact: best > 0 ? Math.max(0, (1 - (buy ? coin : sol) / best) * 100) : 0 };
}
/** the least that has to come out. slip in percent */
export const least = (v: bigint, slip: number) => (v * BigInt(Math.round((100 - slip) * 1000))) / 100_000n;

// ---- the steps in one transaction
export type Trade = { wallet: string; route: Route; /** base units: lamports for a buy, the coin for a sell */ amount: bigint; buy: boolean; slip: number; units?: number };
/** the coins on the way, SOL first */
export const wayOf = (r: Route) => [WSOL, r.root.mint, ...r.levels.map((l) => l.mint)];
function hopKeys(l: Level, w: string, buy: boolean): Ix['keys'] { const [from, to] = buy ? [l.parent, l.mint] : [l.mint, l.parent]; return [[CLMM], [ataOf(w, to), 'w'], [from], [to], ['A1BBtTYJd4i3xU8D6Tc2FzU6ZN4oXZWXKZnCxwbHXr8x'], [l.pool, 'w'], [buy ? l.vault1 : l.vault0, 'w'], [buy ? l.vault0 : l.vault1, 'w'], [l.seenAt, 'w'], [MEMO], ...arraysFor(l, !buy).map((a) => [a, 'w'] as const)]; }
/** Raydium's router: everything that comes out of one pool goes into the next */
const routed = (w: string, from: string, to: string, hops: Ix['keys'][], amount: bigint, min: bigint): Ix => ({ program: ROUTER, keys: [[TOKEN], [TOKEN22], [ATA], [SYSTEM], [w, 'ws'], [ataOf(w, from), 'w'], [ataOf(w, to), 'w'], ...hops.flat()], data: join(Uint8Array.of(0), num(8, amount, min)) });
function rootKeys(r: Root & { kind: 'pool' }, w: string, buy: boolean): Ix['keys'] { const [from, to] = buy ? [WSOL, r.mint] : [r.mint, WSOL], v = buy ? [r.solVault, r.coinVault] : [r.coinVault, r.solVault]; return [[CPMM], [ataOf(w, to), 'w'], [from], [to], [pdaOf(CPMM, 'vault_and_lp_mint_auth_seed')], [NORMAL], [r.pool, 'w'], [v[0], 'w'], [v[1], 'w'], [r.seenAt, 'w']]; }
/** the launch curve takes an exact number of coins only: a = coins, b = the most or the least SOL */
const curveStep = (r: Root & { kind: 'curve' }, w: string, buy: boolean, a: bigint, b: bigint): Ix => ({ program: LAB, keys: [[w, 'ws'], [pdaOf(LAB, 'vault_auth_seed')], [CURVE], [PLATFORM], [r.pool, 'w'], [ataOf(w, r.mint), 'w'], [ataOf(w, WSOL), 'w'], [r.coinVault, 'w'], [r.solVault, 'w'], [r.mint], [WSOL], [TOKEN], [TOKEN], [pdaOf(LAB, '__event_authority')], [LAB], [SYSTEM], [pdaOf(LAB, 'platform_fee_vault_seed', key32(PLATFORM), key32(WSOL)), 'w'], [pdaOf(LAB, 'creator_fee_vault_seed', key32(r.by), key32(WSOL)), 'w']], data: join(Uint8Array.from(buy ? [24, 211, 116, 40, 105, 3, 153, 56] : [149, 39, 222, 155, 211, 124, 152, 26]), num(8, a, b, 0n)) });
export function tradeSteps(t: Trade, q = quote(t.route, t.amount, t.buy)): Ix[] {
  const { wallet: w, route, amount, buy } = t, { root, levels } = route, way = wayOf(route), out = way[way.length - 1], min = least(q.out, t.slip), fresh = (m: string) => !(m in route.has), sol = ataOf(w, WSOL), hops = levels.map((l) => hopKeys(l, w, buy)), between = way.slice(1, -1).filter(fresh); let ixs: Ix[];
  if (min <= 0n) throw new Error('This amount is too small.');
  if (root.kind === 'pool') ixs = buy ? [routed(w, WSOL, out, [rootKeys(root, w, true), ...hops], amount, min)] : [routed(w, out, WSOL, [...hops.reverse(), rootKeys(root, w, false)], amount, min)];
  else { const coins = least(q.steps[buy ? 0 : levels.length - 1] ?? amount, levels.length ? t.slip / 2 : 0); if (buy) ixs = [curveStep(root, w, true, levels.length ? coins : least(q.out, t.slip), amount), ...(levels.length ? [routed(w, root.mint, out, hops, coins, min)] : [])]; else ixs = [...(levels.length ? [routed(w, out, root.mint, hops.reverse(), amount, coins)] : []), curveStep(root, w, false, levels.length ? coins : amount, min)]; }
  // on a sell from the curve a little of the main coin stays, so its account stays open
  const shut = between.filter((m) => buy || root.kind === 'pool' || m !== root.mint), all = !buy && amount === route.has[out] ? [out] : [];
  return [...budget(t.units ?? 150_000 + 130_000 * way.length), makeAta(w, w, WSOL), ...(buy ? [sendSol(w, sol, amount), syncSol(sol)] : []), ...way.slice(1).filter(fresh).map((m) => makeAta(w, w, m)), ...ixs, ...[...shut, ...all].map((m) => closeAccount(ataOf(w, m), w)), /* turns wrapped SOL back into SOL */ closeAccount(sol, w)];
}
