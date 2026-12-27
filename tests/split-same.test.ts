// The server makes the same bytes for Solana as the site.
import { expect, test } from 'vitest'; import { randomBytes } from 'node:crypto'; import { b58 } from '@/lib/wire'; import * as A from '@/lib/solana-tx'; import * as B from '@/lib/split-tx'; import { WSOL, poolOf } from '@/lib/launchlab'; import * as S from '../chain/lib/tx.mjs';
const key = () => b58(new Uint8Array(randomBytes(32))), hex = (b: Uint8Array) => Buffer.from(b).toString('hex'), both = (payer: string, site: A.Ix[], server: A.Ix[]) => { const hash = key(), a = A.message(payer, site, hash), b = S.message(payer, server, hash), sig = new Uint8Array(64).fill(7), who = a.signers.at(-1)!; expect(b.signers).toEqual(a.signers); expect(hex(S.pack(b, { [who]: Buffer.from(sig) }))).toBe(hex(A.pack(a, { [who]: sig }))); return A.pack(a).length; };
test('shares, paid by the creator', () => { const creator = key(), mint = key(), pool = poolOf(mint), l = Array.from({ length: 10 }, (_, i) => ({ holder: key(), creator, mint, share: 5n + BigInt(i) })); expect(both(creator, [...A.budget(400_000), ...l.map((x) => B.shareIx({ ...x, rent: 1n })[1])], [...S.budget(400_000), ...l.map((x) => S.shareIx(x))])).toBeLessThanOrEqual(1232); expect(S.recordOf(pool, l[0].holder)).toBe(B.recordOf(pool, l[0].holder)); });
test('the rest of the SOL goes back', () => { const a = key(), b = key(); both(a, [...A.budget(1000), A.transfer(a, b, 12345n)], [...S.budget(1000), S.transfer(a, b, 12345n)]); });
test('fees before and after graduation', () => {
  const seen = new Set<boolean>(); for (let i = 0; i < 40 && (i < 4 || seen.size < 2); i++) {
    const creator = key(), to = key(), mint = i % 2 ? b58(Uint8Array.from([255, ...randomBytes(31)])) : b58(Uint8Array.from([1, ...randomBytes(31)])), t = { creator, mint, to }; expect(S.cpOf(mint)).toEqual(B.cpOf(mint)); seen.add(B.cpOf(mint).solFirst); expect(S.bagOf(creator, WSOL)).toBe(B.bagOf(creator, WSOL));
    for (const [early, late] of [[true, false], [false, true], [true, true]]) expect(both(to, [...A.budget(250_000), ...(early ? B.feeIx(t) : []), ...(late ? B.poolFeeIx(t) : [])], S.feesIx({ ...t, early, late }))).toBeLessThanOrEqual(1232);
  } expect(seen.size).toBe(2);
});
test('the same numbers', () => { expect([S.LOCKED, S.UNLOCK]).toEqual([B.SPLIT.locked, B.SPLIT.unlock]); });
