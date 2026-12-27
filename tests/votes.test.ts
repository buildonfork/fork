import { expect, test } from 'vitest'; import * as C from '@/lib/chains'; import { count, polls } from '@/lib/votes'; import { message, signed, type Data } from '@/lib/wire'; import type { Tx } from '@/lib/chains'; import { Fake, serve, until } from './fake';
const t = (n: number, data: Data, from = 'fork') => ({ id: String(n), n, i: 0, from, who: '', app: 'vote-fork', kind: 'vote', say: '', data }) as Tx, open = (text: string, choices = 2) => ({ open: 1, ends: 2000, choices, text }), tag = (n: number) => String(n).padStart(32, '0'), v = (choice: number, n: number) => ({ choice, tag: tag(n) });
test('one vote per tag, a second one moves it, a new vote starts at zero', () => {
  const l = count([t(1, open('Q|A|B')), t(2, v(0, 1)), t(3, v(0, 2)), t(4, v(1, 1)), t(5, v(1, 1)), t(6, v(2, 3)), t(7, open('X|C|D|E', 3), 'other'), t(8, v(1, 4)), t(9, open('Next|C|D|E', 3)), t(10, v(2, 1))]);
  expect(l.map((p) => [p.n, p.question, p.counts, p.voters, p.opened, p.ends, p.votes.length])).toEqual([[1, 'Q', [1, 2], 3, 1, 2e6, 4], [2, 'Next', [0, 0, 1], 1, 9, 2e6, 1]]); expect(count([t(1, v(0, 1))])).toEqual([]); expect(count([])).toEqual([]);
});
test('on a chain: the words, the maker of a block, and Fork as the one who opened the vote', async () => {
  const s = new Fake('fork'), key = (n: number) => new Uint8Array(32).fill(n), tx = (n: number, d: Data) => signed(new Uint8Array(64).fill(n), message(key(9), key(n), 5n, 'vote', d)); s.extra = { holders: true, madeBy: { holders: 0, fork: 0 } };
  s.make(tx(1, open('Which app?|The Island|Chess'))); s.make(tx(2, v(0, 1)), tx(3, v(1, 2))); s.maker = key(2); s.make(); serve(s); C.begin(); await until(() => C.net() === 'on'); const x = C.chain('fork')!; await until(() => C.lastBlocks(x, 9).length === 3 && C.loaded(x));
  expect(C.allTxs(x).map((q) => q.say.replace(/^\S+ /, ''))).toEqual(['opened a vote: Which app?', 'voted for The Island', 'voted for Chess']); expect(C.allTxs(x)[0].who).toBe('Fork'); expect(polls(x)).toMatchObject([{ question: 'Which app?', counts: [1, 1], voters: 2, mine: -1 }]);
  expect(C.makerName(x, C.block(x, 1)!)).toBe('Fork'); expect(C.makerName(x, C.block(x, 3)!)).toMatch(/…/); await until(() => s.streams.length); s.make(tx(3, v(0, 2))); await until(() => C.height(x) === 4); expect(polls(x)[0].counts).toEqual([2, 0]); expect(x.madeBy).toEqual({ holders: 1, fork: 0 });
});
