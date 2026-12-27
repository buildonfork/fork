import { describe, expect, test } from 'vitest'; import { altered, launchMessage, onCurve, poolOf, withSigs } from '@/lib/launchlab'; import { parse } from '@/lib/burn'; import { b58, unb58 } from '@/lib/wire';
const W = 'F21u2x39Sf6BhCSMptgy23RmwdGoGGgb9125NWK8c3HC', M = '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork', base = { wallet: W, mint: M, name: 'Fork', ticker: 'FORK', uri: 'https://chain.buildonfork.com/coin/x.json', blockhash: '11111111111111111111111111111112' };
describe('the launch of a coin', () => {
  test('finds the real pool of $FORK', () => { expect(poolOf(M)).toBe('CrbW6KLZaucXRyCNMRtUDypEbMCjCBidLru9nBqbxkh4'); expect(onCurve(unb58(W)!)).toBe(true); expect(onCurve(unb58('CrbW6KLZaucXRyCNMRtUDypEbMCjCBidLru9nBqbxkh4')!)).toBe(false); });
  test('fits into one transaction, also with the longest texts', () => { const t = withSigs(launchMessage({ ...base, name: 'ä'.repeat(16), ticker: 'ABCDEFGHIJ', uri: `https://chain.buildonfork.com/coin/${M}.json` }), null, null); expect(t.length).toBeLessThan(1232); expect(parse(t).sigs).toHaveLength(2); });
  test('the key of the coin signs only what was asked', () => {
    const a = withSigs(launchMessage(base), null, null); expect(altered(a, a)).toBe(''); expect(altered(a, withSigs(launchMessage({ ...base, blockhash: W }), null, null))).toBe(''); // a newer block hash is fine
    expect(altered(a, withSigs(launchMessage({ ...base, uri: 'https://x.example/coin/x.json/////////////' }), null, null))).toBe('another launch'); expect(altered(a, withSigs(launchMessage({ ...base, wallet: b58(new Uint8Array(32).fill(7)) }), null, null))).toBe('other signers');
    const system = a.slice(), at = a.length - (parse(a).message.length) + 3 + 1 + 17 * 32 + 32 + 1; expect(system[at]).toBe(16); system[at] = 12; expect(altered(a, system)).toBe('something added'); expect(altered(a, a.slice(0, 50))).toBe('not a transaction');
  });
});
