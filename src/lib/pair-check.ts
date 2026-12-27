import { key32, TOKEN, MEMO } from './burn'; import { CLMM, KEEPER, LOCK, ONE_PERCENT, SHARES, SUPPLY, TOKEN22, arrayOf, arrayStart, ataOf, budget, isFirst, liquidityFor, makeAta, pairPool, pdaOf, startAt, startPrice, type Ix } from './pair-tx'; import { b58 } from './wire';
/** Is a coin with a pair really what it says? Everything is read from Solana, nothing is believed. The server asks this before a chain starts, and anybody can ask it again. See docs/PAIRS.md */
export type Claimed = { mint: string; parent: string; low: number; /** who gets 50, 25 and 25% of the fees */ owners: string[]; nfts: string[]; keys: string[] };
type Acc = { data: Uint8Array; owner?: string } | null; type Ask = (keys: string[]) => Promise<Acc[]>;
const at = (d: Uint8Array, i: number) => b58(d.subarray(i, i + 32)), n = (d: Uint8Array, i: number, bytes = 8) => { let v = 0n; for (let k = bytes - 1; k >= 0; k--) v = (v << 8n) | BigInt(d[i + k]); return v; }, i32 = (d: Uint8Array, i: number) => Number(BigInt.asIntN(32, n(d, i, 4)));
export const positionOf = (nft: string) => pdaOf(CLMM, 'position', key32(nft)), lockOf = (key: string) => pdaOf(LOCK, 'locked_position', key32(key));
/** '' = all right. Otherwise the reason, and wait = it may still come */
export async function checkLaunch(ask: Ask, c: Claimed): Promise<{ why: string; wait?: boolean }> {
  if (!isFirst(c.mint, c.parent)) return { why: 'The pool is not the one of this coin and its pair.' }; const p = pairPool(c.mint, c.parent), ids = c.nfts.length === 3 && c.keys.length === 3 && c.owners.length === 3; if (!ids) return { why: 'The three shares are missing.' };
  const got = await ask([c.mint, p.pool, ...c.nfts.map(positionOf), ...c.keys.map(lockOf), ...c.nfts.map((x) => ataOf(KEEPER, x, TOKEN22)), ...c.keys.map((x, i) => ataOf(c.owners[i], x))]), [mint, pool] = got, places = got.slice(2, 5), locks = got.slice(5, 8), kept = got.slice(8, 11), rights = got.slice(11, 14);
  if (!mint) return { why: 'Solana does not show the coin yet.', wait: true }; const m = mint.data;
  if (mint.owner !== TOKEN || m.length !== 82 || m[44] !== 6 || m[45] !== 1 || n(m, 36) !== SUPPLY) return { why: 'The coin does not have the supply it has to have.' }; if (n(m, 0, 4) || n(m, 46, 4)) return { why: 'Somebody could still make more of this coin or freeze it.' };
  if (!pool) return { why: 'The coin has no pool with its pair yet.', wait: true }; if (pool.owner !== CLMM || at(pool.data, 9) !== ONE_PERCENT || at(pool.data, 73) !== c.mint || at(pool.data, 105) !== c.parent) return { why: 'The pool is not the one of this coin and its pair.' };
  if (c.low % 120 || Math.abs(c.low) > 380_000) return { why: 'The starting price is not right.' }; const s = startAt(startPrice({ low: c.low })); if (s.low !== c.low) return { why: 'The starting price is not right.' };
  for (let i = 0; i < 3; i++) {
    const q = places[i], l = locks[i], k = kept[i], r = rights[i]; if (!q) return { why: 'The supply is not in the pool.' }; const d = q.data;
    if (q.owner !== CLMM || at(d, 9) !== c.nfts[i] || at(d, 41) !== p.pool || i32(d, 73) !== s.low || i32(d, 77) !== s.high || n(d, 81, 16) !== liquidityFor(s, (SUPPLY * SHARES[i]) / 100n)) return { why: 'The supply is not in the pool the way it has to be.' };
    if (!l || !k) return { why: 'The pool is not locked yet.', wait: true }; if (l.owner !== LOCK || at(l.data, 41) !== p.pool || at(l.data, 73) !== positionOf(c.nfts[i]) || at(l.data, 137) !== c.keys[i]) return { why: 'The pool is not locked.' }; if (at(k.data, 0) !== c.nfts[i] || at(k.data, 32) !== KEEPER || n(k.data, 64) !== 1n) return { why: 'The pool is not locked.' };
    if (!r || at(r.data, 0) !== c.keys[i] || n(r.data, 64) !== 1n) return { why: 'The fees do not go to the right people.' };
  } return { why: '' };
}
/** the owner of a share takes its fees: the coin and its pair, whatever came in */
export function collectSteps(c: Pick<Claimed, 'mint' | 'parent' | 'low'>, owner: string, nft: string, key: string): Ix[] {
  const p = pairPool(c.mint, c.parent), to = [ataOf(owner, c.mint), ataOf(owner, c.parent)];
  return [...budget(400_000), makeAta(owner, owner, c.mint), makeAta(owner, owner, c.parent), { program: LOCK, keys: [[KEEPER], [owner, 'ws'], [ataOf(owner, key)], [lockOf(key)], [CLMM], [ataOf(KEEPER, nft, TOKEN22), 'w'], [positionOf(nft), 'w'], [p.pool, 'w'], [CLMM, 'w'], [p.vault0, 'w'], [p.vault1, 'w'], [arrayOf(p.pool, arrayStart(c.low)), 'w'], [arrayOf(p.pool, arrayStart(443520)), 'w'], [to[0], 'w'], [to[1], 'w'], [TOKEN], [TOKEN22], [MEMO], [c.mint], [c.parent]], data: Uint8Array.of(16, 72, 250, 198, 14, 162, 212, 19) }];
}
