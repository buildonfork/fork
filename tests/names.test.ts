import { expect, test } from 'vitest'; import { type Chain, type Tx } from '@/lib/chains';
import { bookOf, openBadges } from '@/star/badges';
const who = (w: string, _: string) => 'key-' + w, x = { slug: 'moss', name: 'moss', by: 'key-starter', blockTime: 1, parent: { slug: 'fork', block: 812, hash: '' }, apps: ['crown-moss', 'names-moss'], height: 5000 } as unknown as Chain;
const t = (n: number, w: string, app: string, data: Tx['data'], say = '') => ({ id: '', n, i: 0, from: who(w, 'moss'), who: w, app: app + '-moss', kind: app, say, data }) as Tx;
const book = (app: string, list: Tx[], h = 5000) => bookOf(x, [{ app: app + '-moss', list }], h), ids = (b: ReturnType<typeof bookOf>, w: string) => (b.get(who(w, 'moss')) ?? []).map((q) => q.id);
test('the crown: 60 seconds in one go, ten minutes together, and one record', () => {
  const b = book('crown', [t(1000, 'mia', 'crown', { take: 1 }), t(1059, 'otto', 'crown', { take: 1 }), t(1119, 'mia', 'crown', { take: 1 }), t(1718, 'otto', 'crown', { take: 1 })], 1720);
  expect(ids(b, 'mia')).toEqual(expect.arrayContaining(['crown', 'reign', 'longest'])); expect(ids(b, 'otto')).toContain('crown'); expect(ids(b, 'otto')).not.toContain('longest'); const at = (w: string, id: string) => b.get(who(w, 'moss'))!.find((q) => q.id === id)!.n; expect(at('otto', 'crown')).toBe(1119); expect(at('mia', 'reign')).toBe(1119 + 541); expect(at('mia', 'longest')).toBe(1119 + 61);
  expect(ids(book('crown', [t(1000, 'mia', 'crown', { take: 1 })], 1059), 'mia')).not.toContain('crown'); expect(ids(book('crown', [t(1000, 'mia', 'crown', { take: 1 })], 1060), 'mia')).toContain('crown');
});
test('tiles', () => {
  const w = book('wall', [...Array.from({ length: 100 }, (_, i) => t(1000 + i, 'mia', 'wall', { x: 1, y: 1, c: 1 })), t(1200, 'bo', 'wall', { x: 1, y: 1, c: 1 })]); expect(ids(w, 'mia')).toEqual(expect.arrayContaining(['tile', 'tiles', 'mosttiles'])); expect(ids(w, 'bo')).toEqual(['tile', 'early']);
});
test('a record needs somebody to beat', () => { expect(ids(book('wall', [t(1000, 'mia', 'wall', {}), t(1001, 'mia', 'wall', {})]), 'mia')).not.toContain('mosttiles'); });
test('here before: the next round thousand', () => { const b = book('wall', [t(3999, 'ana', 'wall', {}), t(4000, 'bo', 'wall', {})]), n = (w: string) => b.get(who(w, 'moss'))!.find((q) => q.id === 'early')!.name; expect(n('ana')).toContain('4,000'); expect(n('bo')).toContain('5,000'); });

test('only badges this chain can give are offered', () => { const o = openBadges(x, 'key-you').map((b) => b.id); expect(o).toContain('crown'); expect(o).not.toContain('tile'); expect(o).not.toContain('start'); });
