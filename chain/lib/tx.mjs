// The Solana transactions of a hard fork that the server signs, byte for byte like src/lib/solana-tx.ts and src/lib/split-tx.ts. tests/split-same.test.ts compares them.
import { sha, unb58 } from './bytes.mjs'; import { LAUNCHLAB as LAB, WSOL, pda, poolOf } from './coin.mjs'; import { TOKENS as TOKEN } from './burn.mjs';
export const SYSTEM = '11111111111111111111111111111111', BUDGET = 'ComputeBudget111111111111111111111111111111', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', CP = 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', CFG = '2LUhdN19zFJU7fUjWyRB5CfHmGSsA32NhL7qHmNj2rnB';
/** 20% of the new coin, and the seconds over which it is released */
export const LOCKED = 2n * 10n ** 14n, UNLOCK = 604800n;
const w = (key) => ({ key, w: true }), r = (key) => ({ key }), sw = (key) => ({ key, w: true, s: true }), at = (seeds, program = LAB) => pda(seeds.map((s) => (s.length > 31 && unb58(s)?.length === 32 ? unb58(s) : Buffer.from(s))), program);
const short = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Buffer.from(o); };
export const u64 = (...l) => { const b = Buffer.alloc(l.length * 8); l.forEach((n, i) => b.writeBigUInt64LE(n, i * 8)); return b; };
/** what the network takes for a transaction: 5000 for each signature and the price for the units */
export const PRICE = 150_000n, cost = (units, signatures = 1) => 5000n * BigInt(signatures) + (BigInt(units) * PRICE + 999_999n) / 1_000_000n;
export const budget = (units, price = PRICE) => { const u = Buffer.from([2, 0, 0, 0, 0]); u.writeUInt32LE(units, 1); return [{ program: BUDGET, accounts: [], data: u }, { program: BUDGET, accounts: [], data: Buffer.concat([Buffer.from([3]), u64(price)]) }]; };
export const transfer = (from, to, lamports) => ({ program: SYSTEM, accounts: [sw(from), w(to)], data: Buffer.concat([Buffer.from([2, 0, 0, 0]), u64(lamports)]) });
/** the bytes everybody signs. The first signer pays */
export function message(payer, list, blockhash) {
  const all = new Map(), put = (k, W = false, S = false) => { const o = all.get(k); all.set(k, { w: W || !!o?.w, s: S || !!o?.s }); }; put(payer, true, true); for (const i of list) { for (const a of i.accounts) put(a.key, a.w, a.s); put(i.program); }
  const rank = (k) => { const o = all.get(k); return (o.s ? 0 : 2) + (o.w ? 0 : 1); }, keys = [...all.keys()].sort((a, b) => (a === payer ? -1 : b === payer ? 1 : rank(a) - rank(b))), n = (f) => keys.filter((k) => f(all.get(k))).length, spot = new Map(keys.map((k, i) => [k, i])), signers = keys.slice(0, n((o) => o.s));
  return { signers, message: Buffer.concat([Buffer.from([signers.length, n((o) => o.s && !o.w), n((o) => !o.s && !o.w)]), short(keys.length), ...keys.map(unb58), unb58(blockhash), short(list.length), ...list.flatMap((i) => [Buffer.from([spot.get(i.program)]), short(i.accounts.length), Buffer.from(i.accounts.map((a) => spot.get(a.key))), short(i.data.length), i.data])]) };
}
/** puts the signatures in front. Who has not signed yet gets empty bytes */
export const pack = (m, sigs = {}) => Buffer.concat([short(m.signers.length), ...m.signers.map((k) => sigs[k] ?? Buffer.alloc(64)), m.message]);

export const recordOf = (pool, holder) => at(['pool_vesting', pool, holder]), bagOf = (owner, mint) => at([owner, TOKEN, mint], ATA), feeVaultOf = (creator) => at(['creator_fee_vault_seed', creator, WSOL]);
/** writes the share of one holder into Raydium's program. The creator pays and signs. record: its address, when it is known already */
export function shareIx({ holder, creator, mint, share, pool = poolOf(mint), record = recordOf(pool, holder) }) { return { program: LAB, accounts: [sw(creator), w(holder), w(pool), w(record), r(SYSTEM)], data: Buffer.concat([Buffer.from([129, 178, 2, 13, 217, 172, 230, 218]), u64(share)]) }; }
const close = (creator, to) => ({ program: TOKEN, accounts: [w(bagOf(creator, WSOL)), w(to), sw(creator)], data: Buffer.from([9]) });
/** the 1% of the trades before graduation, handed on to the starter as normal SOL */
export function feeIx({ creator, to }) { const bag = bagOf(creator, WSOL); return [{ program: ATA, accounts: [sw(to), w(bag), r(creator), r(WSOL), r(SYSTEM), r(TOKEN)], data: Buffer.from([1]) }, { program: LAB, accounts: [sw(creator), r(at(['creator_fee_vault_auth_seed'])), w(feeVaultOf(creator)), w(bag), r(WSOL), r(TOKEN), r(SYSTEM), r(ATA)], data: Buffer.from([26, 97, 138, 203, 132, 171, 141, 252]) }, close(creator, to)]; }
/** Raydium's normal pool, where the coin is traded after graduation */
export function cpOf(mint) { const mints = Buffer.compare(unb58(mint), unb58(WSOL)) < 0 ? [mint, WSOL] : [WSOL, mint]; return { pool: at(['pool', CFG, ...mints], CP), mints, solFirst: mints[0] === WSOL }; }
/** the creator's part of the trades after graduation, handed on in the same way */
export function poolFeeIx({ creator, mint, to }) { const { pool, mints: [a, b] } = cpOf(mint), v = (m) => at(['pool_vault', pool, m], CP); return [{ program: CP, accounts: [sw(to), r(creator), r(at(['vault_and_lp_mint_auth_seed'], CP)), w(pool), w(v(a)), w(v(b)), r(a), r(b), w(bagOf(creator, a)), w(bagOf(creator, b)), r(TOKEN), r(TOKEN), r(ATA), r(SYSTEM), r(CFG), r(at(['creator_fee_share', creator, CFG], CP))], data: sha('global:collect_creator_fee_permissionless').subarray(0, 8) }, close(creator, to)]; }
/** everything that brings the fees to the starter. early: something waits from before graduation, late: from after it */
export const feesIx = ({ creator, mint, to, early, late }) => [...budget(250_000), ...(early ? feeIx({ creator, to }) : []), ...(late ? poolFeeIx({ creator, mint, to }) : [])];
/** the bytes of an account as Solana answers them, null = it is not there */
export const bytesOf = (a) => (a ? Buffer.from(String(a.data?.[0] ?? ''), 'base64') : null);
