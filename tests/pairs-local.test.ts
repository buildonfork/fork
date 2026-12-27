// Chain Pairs on a local copy of Solana with the real Raydium programs and play money.  node tests/holders/solana-copy.mjs   then: LOCAL_PAIRS=1 npx vitest run --silent=false tests/pairs-local.test.ts
import { describe, expect, test } from 'vitest'; import { FORK, coins, many, person, rpc, send, tower } from './pairs/local'; import { loadRoute, priceOf, quote, tradeSteps, wayOf, type Way } from '@/lib/pair-trade';
const CURVE_COIN = process.env.CURVE_COIN ?? '', pct = (a: bigint, b: bigint) => Math.abs(Number(a - b) / Number(b)) * 100;
describe.runIf(process.env.LOCAL_PAIRS).concurrent('one click through all levels', () => {
  for (const [what, root, depth] of [['$FORK, graduated', FORK, 4], ['a coin still on the curve', CURVE_COIN, 3]] as const) test.runIf(root)(what, async () => {
    const w = await person(100), { way } = await tower(w, root, depth), log: string[] = [];
    for (let d = 1; d <= depth; d++) {
      const part: Way = { root, levels: way.levels.slice(0, d) }, t = await person(20), r0 = await loadRoute(many, part, t.at), amount = 10n ** 9n, q = quote(r0, amount, true), p0 = priceOf(r0), b = await send(t.at, tradeSteps({ wallet: t.at, route: r0, amount, buy: true, slip: 3 }), [t], r0.tables);
      expect(b.err, b.logs.slice(-6).join('\n')).toBeNull(); const out = wayOf(r0).at(-1)!, got = (await coins(t.at, out))!, r1 = await loadRoute(many, part, t.at); log.push(`${d} level(s) buy: ${b.size} bytes, ${b.units} units, ${b.locks} addresses, ${b.steps} steps, fees ${q.fee.toFixed(2)}%, impact ${q.impact.toFixed(2)}%, off by ${pct(got, q.out).toFixed(4)}%, price +${((priceOf(r1) / p0 - 1) * 100).toFixed(1)}%`);
      if (root === FORK || d === 1) expect(pct(got, q.out)).toBeLessThan(root === FORK ? 0.001 : 2); expect(b.steps).toBeLessThanOrEqual(64); expect(b.locks).toBeLessThanOrEqual(64);
      const s0 = (await rpc('getBalance', [t.at])).value, qs = quote(r1, got, false), s = await send(t.at, tradeSteps({ wallet: t.at, route: r1, amount: got, buy: false, slip: 3 }), [t], r1.tables); expect(s.err, s.logs.slice(-6).join('\n')).toBeNull();
      const s1 = (await rpc('getBalance', [t.at])).value, r2 = await loadRoute(many, part, t.at); log.push(`${d} level(s) sell: ${s.size} bytes, ${s.units} units, ${s.steps} steps, quote ${Number(qs.out) / 1e9} SOL, wallet ${(s1 - s0) / 1e9} SOL, left accounts ${Object.entries(r2.has).filter(([, v]) => v).map(([m, v]) => m.slice(0, 4) + ':' + v).join(' ') || 'none'}`); expect(r2.has[out]).toBeUndefined();
    }
    console.log(what + '\n' + log.join('\n'));
  }, 100000);
});
