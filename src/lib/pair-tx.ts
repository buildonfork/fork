import { join, key32, short, TOKEN } from './burn'; import { onCurve } from './launchlab'; import { sha256Bytes } from './sha256'; import { b58 } from './wire';
/** Chain Pairs on Solana, byte for byte: a coin whose pool holds another coin instead of SOL. Written from what Raydium publishes: the descriptions (IDL) of its pool programs and of its lock, its open source pool program and docs.raydium.io, 27 December 2026. None of the code of their SDK is in here. See docs/PAIRS.md */
export const CLMM = 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', CPMM = 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', LOCK = 'LockrWmn6K5twhz3y9w1dQERbmgSaRkfnTeTKbpofwE', ROUTER = 'routeUGWgWzqBWFcrCfv8tritsqukccJPu3q5GPP3xS';
export const TOKEN22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', SYSTEM = '11111111111111111111111111111111', RENT = 'SysvarRent111111111111111111111111111111111', META = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s', BUDGET = 'ComputeBudget111111111111111111111111111111', TABLES = 'AddressLookupTab1e1111111111111111111111111';
/** the pools with a fee of 1%. Of that fee 84% goes to the locked shares, 16% to Raydium */
export const ONE_PERCENT = 'A1BBtTYJd4i3xU8D6Tc2FzU6ZN4oXZWXKZnCxwbHXr8x', SPACING = 120, ARRAY = 60 * SPACING, TOP = 443520, SUPPLY = 10n ** 15n;

// ---- addresses
const enc = new TextEncoder(), seen = new Map<string, string>(), cat = (s: Uint8Array | string) => (typeof s === 'string' ? enc.encode(s) : s);
/** an address that belongs to a program. Remembered, because finding one takes a moment */
export function pdaOf(program: string, ...seeds: (Uint8Array | string)[]): string { const l = seeds.map(cat), k = program + l.map((s) => ':' + b58(s)).join(''), old = seen.get(k); if (old) return old; for (let bump = 255; bump >= 0; bump--) { const a = sha256Bytes(...l, Uint8Array.of(bump), key32(program), enc.encode('ProgramDerivedAddress')); if (!onCurve(a)) { const t = b58(a); if (seen.size > 4000) seen.clear(); seen.set(k, t); return t; } } throw new Error('no address'); }
export const ataOf = (owner: string, mint: string, program = TOKEN) => pdaOf(ATA, key32(owner), key32(program), key32(mint));
const i32be = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n); return b; };
/** which of two coins Raydium puts first */
export const isFirst = (a: string, b: string) => { const x = key32(a), y = key32(b); for (let i = 0; i < 32; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
/** the pool of a coin and its pair. The new coin is always the first of the two, its pair the second: the key of the coin is made that way, so there is only one way to count */
export type PairPool = { pool: string; vault0: string; vault1: string; seenAt: string; bitmap: string };
export function pairPool(child: string, parent: string, config = ONE_PERCENT): PairPool {
  if (!isFirst(child, parent)) throw new Error('The address of the new coin has to come before the one of its pair.'); const pool = pdaOf(CLMM, 'pool', key32(config), key32(child), key32(parent)), k = key32(pool);
  return { pool, vault0: pdaOf(CLMM, 'pool_vault', k, key32(child)), vault1: pdaOf(CLMM, 'pool_vault', k, key32(parent)), seenAt: pdaOf(CLMM, 'observation', k), bitmap: pdaOf(CLMM, 'pool_tick_array_bitmap_extension', k) };
}
export const arrayStart = (tick: number) => Math.floor(tick / ARRAY) * ARRAY, arrayOf = (pool: string, start: number) => pdaOf(CLMM, 'tick_array', key32(pool), i32be(start));
const position = (nft: string) => pdaOf(CLMM, 'position', key32(nft));
/** holds every locked share. The program says so itself */
export const KEEPER = 'kN1kEznaF5Xbd8LYuqtEFcxzWSBk5Fv6ygX6SqEGJVy';

// ---- numbers of the pool
const Q64 = 1n << 64n, STEPS = [0xfffcb933bd6fb800n, 0xfff97272373d4000n, 0xfff2e50f5f657000n, 0xffe5caca7e10f000n, 0xffcb9843d60f7000n, 0xff973b41fa98e800n, 0xff2ea16466c9b000n, 0xfe5dee046a9a3800n, 0xfcbe86c7900bb000n, 0xf987a7253ac65800n, 0xf3392b0822bb6000n, 0xe7159475a2caf000n, 0xd097f3bdfd2f2000n, 0xa9f746462d9f8000n, 0x70d869a156f31c00n, 0x31be135f97ed3200n, 0x9aa508b5b85a500n, 0x5d6af8dedc582cn, 0x2216e584f5fan];
/** the root of the price at a step, times 2^64: exactly the number the program uses */
export function rootAt(tick: number): bigint { const a = Math.abs(tick); let r = Q64; STEPS.forEach((s, i) => { if (a & (1 << i)) r = (r * s) >> 64n; }); return tick > 0 ? ((1n << 128n) - 1n) / r : r; }
export type Start = { low: number; high: number; /** the price before the first buy */ root: bigint };
/** where the whole supply goes: from the starting price upwards, without an end. price = how much of the pair one coin costs at the start (both have 6 decimals) */
export function startAt(price: number): Start { const low = Math.round(Math.log(price) / Math.log(1.0001) / SPACING) * SPACING; if (!(Math.abs(low) < TOP - 60_000)) throw new Error('This starting price does not work.'); return { low, high: TOP, root: rootAt(low) }; }
export const startPrice = (s: { low: number }) => 1.0001 ** s.low;
/** how much liquidity an amount of the coin gives in this range, never needing more than the amount */
export function liquidityFor(s: Start, amount: bigint): bigint { const a = rootAt(s.low), b = rootAt(s.high), l = (((amount - 2n) * a) / Q64) * b / (b - a); return l - l / 1_000_000_000n - 1n; }
/** half of the fees to the person who launches, a quarter to the one who launched the parent, a quarter to Fork */
export const SHARES = [50n, 25n, 25n];

// ---- transactions of the new kind, with tables of addresses
export type Ix = { program: string; keys: readonly (readonly [string, ('' | 'w' | 's' | 'ws')?])[]; data: Uint8Array };
export type Table = { at: string; list: string[] };
/** the message the wallet signs. The first signer pays */
export function compile(payer: string, list: Ix[], blockhash: string, tables: Table[] = []): { message: Uint8Array; signers: string[]; /** every address in it, the ones from tables too */ keys: string[] } {
  const flags = new Map<string, { s: boolean; w: boolean; p: boolean }>([[payer, { s: true, w: true, p: false }]]), add = (k: string, s: boolean, w: boolean, p: boolean) => { const o = flags.get(k); if (o) { o.s ||= s; o.w ||= w; o.p ||= p; } else flags.set(k, { s, w, p }); };
  for (const x of list) { for (const [k, f = ''] of x.keys) add(k, f.includes('s'), f.includes('w'), false); add(x.program, false, false, true); }
  const all = [...flags], fixed = all.filter(([, f]) => f.s || f.p), rest = all.filter(([, f]) => !f.s && !f.p), used = tables.map((t) => ({ t, w: [] as number[], r: [] as number[], wk: [] as string[], rk: [] as string[] }));
  for (const [k, f] of rest) { const u = used.find((x) => x.t.list.includes(k)); if (!u) { fixed.push([k, f]); continue; } const i = u.t.list.indexOf(k); if (f.w) { u.w.push(i); u.wk.push(k); } else { u.r.push(i); u.rk.push(k); } }
  const pick = (s: boolean, w: boolean) => fixed.filter(([, f]) => f.s === s && f.w === w).map(([k]) => k), sw = pick(true, true), sr = pick(true, false), w = pick(false, true), r = pick(false, false), live = used.filter((u) => u.w.length + u.r.length), here = [...sw, ...sr, ...w, ...r], keys = [...here, ...live.flatMap((u) => u.wk), ...live.flatMap((u) => u.rk)], at = new Map(keys.map((k, i) => [k, i]));
  if (keys.length > 256) throw new Error('Too many addresses.');
  const message = join(Uint8Array.of(128, sw.length + sr.length, sr.length, r.length), short(here.length), ...here.map(key32), key32(blockhash), short(list.length), ...list.flatMap((x) => [Uint8Array.of(at.get(x.program)!), short(x.keys.length), Uint8Array.from(x.keys, ([k]) => at.get(k)!), short(x.data.length), x.data]), short(live.length), ...live.flatMap((u) => [key32(u.t.at), short(u.w.length), Uint8Array.from(u.w), short(u.r.length), Uint8Array.from(u.r)]));
  return { message, signers: [...sw, ...sr], keys };
}
/** a transaction: the signatures in the order of the signers, empty where one is missing */
export const withAll = (message: Uint8Array, signers: string[], sigs: Record<string, Uint8Array> = {}) => join(short(signers.length), ...signers.map((s) => sigs[s] ?? new Uint8Array(64)), message);
/** what Solana takes at most */
export const MOST = 1232;

// ---- single steps
export const num = (bytes: number, ...l: (bigint | number)[]) => { const b = new Uint8Array(l.length * bytes); l.forEach((n, i) => { let v = BigInt.asUintN(bytes * 8, BigInt(n)); for (let k = 0; k < bytes; k++) { b[i * bytes + k] = Number(v & 255n); v >>= 8n; } }); return b; };
const u64 = (...l: bigint[]) => num(8, ...l), text = (t: string) => { const b = enc.encode(t); return join(num(4, b.length), b); };
/** most of the work Solana may do for it, and a small extra fee so it does not wait. price in millionths of a lamport */
export const budget = (units: number, price = 150_000n): Ix[] => [{ program: BUDGET, keys: [], data: join(Uint8Array.of(2), num(4, units)) }, { program: BUDGET, keys: [], data: join(Uint8Array.of(3), u64(price)) }];
/** makes the account that holds a coin, if it is not there yet */
export const makeAta = (payer: string, owner: string, mint: string, program = TOKEN): Ix => ({ program: ATA, keys: [[payer, 'ws'], [ataOf(owner, mint, program), 'w'], [owner], [mint], [SYSTEM], [program]], data: Uint8Array.of(1) });
export const sendSol = (from: string, to: string, lamports: bigint): Ix => ({ program: SYSTEM, keys: [[from, 'ws'], [to, 'w']], data: join(num(4, 2), u64(lamports)) });
export const syncSol = (account: string): Ix => ({ program: TOKEN, keys: [[account, 'w']], data: Uint8Array.of(17) });
export const closeAccount = (account: string, owner: string): Ix => ({ program: TOKEN, keys: [[account, 'w'], [owner, 'w'], [owner, 's']], data: Uint8Array.of(9) });

// ---- the launch
export type PairLaunch = { wallet: string; mint: string; parent: string; name: string; ticker: string; uri: string; /** the three locked shares: who gets the fees of each */ owners: [string, string, string]; /** keys made for this launch */ nfts: [string, string, string]; keys: [string, string, string]; start: Start; /** slot the table of addresses is made from */ slot: number };
export const tableAt = (wallet: string, slot: number) => pdaOf(TABLES, key32(wallet), num(8, slot));
type Share = { nft: string; key: string; owner: string; held: string; place: string; kept: string; lock: string; right: string; meta: string };
const sharesOf = (l: PairLaunch): Share[] => l.nfts.map((nft, i) => ({ nft, key: l.keys[i], owner: l.owners[i], held: ataOf(l.wallet, nft, TOKEN22), place: position(nft), kept: ataOf(KEEPER, nft, TOKEN22), lock: pdaOf(LOCK, 'locked_position', key32(l.keys[i])), right: ataOf(l.owners[i], l.keys[i]), meta: pdaOf(META, 'metadata', key32(META), key32(l.keys[i])) }));
/** the addresses in the table of a coin. The first ten are what every later trade needs */
export function tableOf(l: PairLaunch): Table {
  const p = pairPool(l.mint, l.parent), s = sharesOf(l), list = [p.pool, p.vault0, p.vault1, p.seenAt, l.mint, l.parent, arrayOf(p.pool, arrayStart(l.start.low)), arrayOf(p.pool, arrayStart(l.start.high)), ONE_PERCENT, CLMM, TOKEN, TOKEN22, SYSTEM, RENT, ATA, p.bitmap, ataOf(l.wallet, l.mint), ataOf(l.wallet, l.parent), ...s.flatMap((x) => [x.held, x.place]), META, KEEPER];
  return { at: tableAt(l.wallet, l.slot), list: [...new Set(list)] };
}
const grow = (l: PairLaunch, table: string, list: string[]): Ix => ({ program: TABLES, keys: [[table, 'w'], [l.wallet, 's'], [l.wallet, 'ws'], [SYSTEM]], data: join(num(4, 2), num(8, list.length), ...list.map(key32)) });
/** the four transactions of a launch, in their order. 1 makes the coin and 2 the table of addresses, both at the same time. 3 makes the pool with the whole supply in one go, so nobody gets in between, 4 locks it forever */
export function launchSteps(l: PairLaunch): { ixs: Ix[]; tables: Table[]; what: 'coin' | 'table' | 'pool' | 'lock' }[] {
  const p = pairPool(l.mint, l.parent), t = tableOf(l), own = ataOf(l.wallet, l.mint), other = ataOf(l.wallet, l.parent), meta = pdaOf(META, 'metadata', key32(META), key32(l.mint)), lo = arrayStart(l.start.low), hi = arrayStart(l.start.high), s = sharesOf(l);
  const coin: Ix[] = [
    { program: SYSTEM, keys: [[l.wallet, 'ws'], [l.mint, 'ws']], data: join(num(4, 0), u64(1461600n, 82n), key32(TOKEN)) }, { program: TOKEN, keys: [[l.mint, 'w']], data: join(Uint8Array.of(20, 6), key32(l.wallet), Uint8Array.of(0)) },
    { program: META, keys: [[meta, 'w'], [l.mint], [l.wallet, 's'], [l.wallet, 'ws'], [l.wallet, 's'], [SYSTEM]], data: join(Uint8Array.of(33), text(l.name), text(l.ticker), text(l.uri), Uint8Array.of(0, 0, 0, 0, 0, 0, 0)) },
    makeAta(l.wallet, l.wallet, l.mint), { program: TOKEN, keys: [[l.mint, 'w'], [own, 'w'], [l.wallet, 's']], data: join(Uint8Array.of(7), u64(SUPPLY)) }, { program: TOKEN, keys: [[l.mint, 'w'], [l.wallet, 's']], data: Uint8Array.of(6, 0, 0) },
  ];
  const table: Ix[] = [{ program: TABLES, keys: [[t.at, 'w'], [l.wallet, 's'], [l.wallet, 'ws'], [SYSTEM]], data: join(num(4, 0), num(8, l.slot), Uint8Array.of(bumpOf(t.at, l.wallet, l.slot))) }, grow(l, t.at, t.list)];
  const pool: Ix[] = [makeAta(l.wallet, l.wallet, l.parent), { program: CLMM, keys: [[l.wallet, 'ws'], [ONE_PERCENT], [p.pool, 'w'], [l.mint], [l.parent], [p.vault0, 'w'], [p.vault1, 'w'], [p.seenAt, 'w'], [p.bitmap, 'w'], [TOKEN], [TOKEN], [SYSTEM], [RENT]], data: join(Uint8Array.of(233, 146, 209, 142, 207, 104, 64, 188), num(16, l.start.root), u64(0n)) }];
  s.forEach((x, i) => { const amount = (SUPPLY * SHARES[i]) / 100n; pool.push({ program: CLMM, keys: [[l.wallet, 'ws'], [l.wallet], [x.nft, 'ws'], [x.held, 'w'], [p.pool, 'w'], [CLMM], [arrayOf(p.pool, lo), 'w'], [arrayOf(p.pool, hi), 'w'], [x.place, 'w'], [own, 'w'], [other, 'w'], [p.vault0, 'w'], [p.vault1, 'w'], [RENT], [SYSTEM], [TOKEN], [ATA], [TOKEN22], [l.mint], [l.parent]], data: join(Uint8Array.of(77, 255, 174, 82, 125, 29, 201, 46), num(4, l.start.low, l.start.high, lo, hi), num(16, liquidityFor(l.start, amount)), u64(amount, 0n), Uint8Array.of(0, 0)) }); });
  return [{ what: 'coin', ixs: [...budget(200_000), ...coin], tables: [] }, { what: 'table', ixs: table, tables: [] }, { what: 'pool', ixs: [...budget(700_000), ...pool], tables: [t] }, { what: 'lock', ixs: [...budget(500_000), ...lockSteps(l)], tables: [t] }];
}
/** locks the three shares forever. The right to their fees goes to the three owners */
export const lockSteps = (l: PairLaunch): Ix[] => sharesOf(l).map((x) => ({ program: LOCK, keys: [[KEEPER], [l.wallet, 'ws'], [l.wallet, 's'], [x.owner], [x.held, 'w'], [x.place], [x.nft], [x.kept, 'w'], [x.lock, 'w'], [x.key, 'ws'], [x.right, 'w'], [x.meta, 'w'], [META], [ATA], [RENT], [TOKEN], [TOKEN22], [SYSTEM]], data: Uint8Array.of(188, 37, 179, 131, 82, 150, 84, 73, 0) }));
function bumpOf(at: string, wallet: string, slot: number): number { for (let b = 255; b >= 0; b--) if (b58(sha256Bytes(key32(wallet), num(8, slot), Uint8Array.of(b), key32(TABLES), enc.encode('ProgramDerivedAddress'))) === at) return b; throw new Error('no table'); }
