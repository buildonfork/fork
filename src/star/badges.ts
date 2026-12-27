import { SLUG } from '@/lib/brand'; import { doAct, firstOwn, height, me, num, type Chain, type Star, type Tx } from '@/lib/chains';
import { reigns, secs } from './crown/logic'; import { history } from './history'; import type { Badge } from './types';
/** Names and badges. Everything here is read out of the blocks: the same blocks always give the same names and badges. No React, no clock. */

// ---- names: one per person and chain
export const NAME_MIN = 2, NAME_MAX = 16, namesApp = (x: Chain) => 'names-' + x.slug;
/** your name on this chain and the block it was taken in. The first one counts, there is no second */
export function nameOn(x: Chain): { name: string; n: number } | null { const m = me(), a = m ? history(x, namesApp(x)).find((q) => q.from === m) : undefined; return a ? { name: String(a.data.name), n: a.n } : null; }
/** names somebody else has here: everything taken in the Names app */
export function takenOn(x: Chain): Set<string> { const m = me(), s = new Set<string>([SLUG]); for (const t of history(x, namesApp(x))) if (t.from !== m) s.add(String(t.data.name)); return s; }
/** why this name can’t be taken, in plain words. null: it is free */
export function whyNot(x: Chain, v: string): string | null {
  const have = nameOn(x); if (have) return `You are ${have.name} on ${x.name}. Everybody has one name here.`;
  if (/[^a-z0-9-]/.test(v)) return 'Only small letters a to z, digits and the minus sign. No spaces.';
  if (v.length < NAME_MIN) return 'At least two letters or digits.'; if (v.length > NAME_MAX) return 'Sixteen letters or digits at most.';
  if (v === 'you') return 'Everybody is “you” to themselves. Pick another one.'; if (v === SLUG) return `${v} is kept free, so nobody can pose as this site.`;
  return takenOn(x).has(v) ? `${v} is taken on ${x.name}.` : null;
}
/** the same name with a digit, if that one is free */
export function nearby(x: Chain, v: string): string | null { const t = takenOn(x); if (!t.has(v)) return null; for (let i = 2; i < 100; i++) { const q = v.slice(0, NAME_MAX - String(i).length) + i; if (!t.has(q)) return q; } return null; }
/** writes the name into the next block. Answers with that block, or throws a plain sentence */
export async function claimName(x: Chain, name: string): Promise<number> { const no = whyNot(x, name); if (no) throw new Error(no); return doAct(x, { app: namesApp(x), data: { name } }); }

// ---- badges
/** a badge somebody has. n is the block it was reached in, 0 when it isn’t tied to one */
export type Got = Badge & { n: number };
type Kind = { id: string; name: string; why: string; app?: Star };
/** the strongest first. A record belongs to one person until somebody passes them */
export const KINDS: Kind[] = [
  { id: 'start', name: 'Started this chain', why: 'Launch a chain of your own.' },
  { id: 'longest', name: 'Longest time with the crown', why: 'Keep The Crown longer in one go than anybody else here.', app: 'crown' },
  { id: 'mosttiles', name: 'Most tiles', why: 'Paint more tiles on The Wall than anybody else here.', app: 'wall' },
  { id: 'reign', name: 'Ten minutes with the crown', why: 'Keep The Crown for ten minutes, all your times together.', app: 'crown' },
  { id: 'tiles', name: 'A hundred tiles', why: 'Paint 100 tiles on The Wall.', app: 'wall' },
  { id: 'crown', name: '60 seconds with the crown', why: 'Keep The Crown for 60 seconds in one go.', app: 'crown' },
  { id: 'checker', name: 'Checker', why: 'Check one block of this chain in your browser.' },
  { id: 'tile', name: 'First tile', why: 'Paint a tile on The Wall.', app: 'wall' },
  { id: 'early', name: '', why: '' },
];
const RANK = new Map(KINDS.map((k, i) => [k.id, i])), step = (n: number) => (Math.floor(n / 1000) + 1) * 1000;
const early = (n: number): Badge => ({ id: 'early', name: `Here before block ${num(step(n))}`, why: `Do one thing on this chain before block ${num(step(n))}.` });
/** the small marks, on a field of 16 by 16. Only filled shapes, so a page and a canvas draw exactly the same */
const box = (x: number, y: number, s: number) => `M${x} ${y}h${s}v${s}h${-s}z`, ring = (x: number, y: number, s: number, t = 1.3) => box(x, y, s) + box(x + t, y + t, s - 2 * t);
const CROWN = 'M2.5 4.6L5.2 7.6 8 3 10.8 7.6 13.5 4.6V12.6H2.5z', ROOK = 'M3.6 2.6H5.8V4.2H7.1V2.6H8.9V4.2H10.2V2.6H12.4V6.4L10.9 7.6V10.8H12.8V13.2H3.2V10.8H5.1V7.6L3.6 6.4z', CROWN2 = 'M2.5 2.6L5.2 5.4 8 1.4 10.8 5.4 13.5 2.6V9.4H2.5z', ROOK2 = 'M3.6 1.6H5.8V3H7.1V1.6H8.9V3H10.2V1.6H12.4V4.4L10.9 5.4V7.6H12.8V9.6H3.2V7.6H5.1V5.4L3.6 4.4z', BAR = 'M2.5 11.2H13.5V12.6H2.5z', BARS = BAR + 'M2.5 13.6H13.5V15H2.5z', nine = [2.2, 6.4, 10.6].flatMap((y) => [2.2, 6.4, 10.6].map((x) => box(x, y, 3.2))).join('');
export const MARKS: Record<string, string> = {
  start: 'M3.8 1.5H5.4V14.5H3.8zM5.4 9.2L10.6 5V1.5H12.2V5.8L5.4 11.3z', longest: CROWN2 + BARS, mostwins: ROOK2 + BARS, mosttiles: nine.replace(box(6.4, 6.4, 3.2), '') + 'M8 5.8L10.2 8 8 10.2 5.8 8z', reign: CROWN2.replace(/9\.4/g, '9.6') + BAR, wins: ROOK2 + BAR,
  neighbor: ring(1.4, 4.4, 5.8) + ring(8.8, 4.4, 5.8) + 'M7.2 6.3H8.8V8.3H7.2z', tiles: nine, crown: CROWN, win: ROOK, checker: 'M2.2 8.6L3.7 7.1 6.5 9.9 12.3 4.1 13.8 5.6 6.5 12.9z', field: 'M8 2.6L14.6 8 8 13.4 1.4 8zM8 4.9L4.2 8 8 11.1 11.8 8z', tile: ring(2.2, 2.2, 5.2) + ring(2.2, 8.6, 5.2) + ring(8.6, 8.6, 5.2) + box(8.6, 2.2, 5.2), early: 'M11.2 1.5H12.8V14.5H11.2z' + box(3.2, 5.4, 5.2),
};
/** all badges on a chain up to block h, by address. The lists hold the actions of each app, oldest first */
export function bookOf(x: Chain, lists: { app: string; list: Tx[] }[], h: number, checked: { address: string }[] = []): Map<string, Got[]> {
  const by = new Map<string, Map<string, number>>(), put = (from: string, id: string, n: number) => { let m = by.get(from); if (!m) by.set(from, (m = new Map())); if (!m.has(id)) m.set(id, n); };
  /** counts one more for somebody. Whoever is ahead of all the others holds the record */
  const race = () => { const c = new Map<string, number>(); let top = '', at = 0; return { add(p: string) { const v = (c.get(p) ?? 0) + 1; c.set(p, v); return v; }, lead(p: string, n: number) { if (p !== top && c.get(p)! > (c.get(top) ?? 0)) { top = p; at = n; } }, end(id: string) { if (top && c.size > 1) put(top, id, at); } }; };
  const seen = new Map<string, number>(); put(x.by, 'start', firstOwn(x)); seen.set(x.by, firstOwn(x));
  for (const { app, list } of lists) { for (const t of list) if ((seen.get(t.from) ?? 1e12) > t.n) seen.set(t.from, t.n); const kind = app.split('-')[0];
    if (kind === 'wall') { const r = race(); for (const t of list) { put(t.from, 'tile', t.n); if (r.add(t.from) === 100) put(t.from, 'tiles', t.n); r.lead(t.from, t.n); } r.end('mosttiles'); }
    if (kind === 'crown') { const rs = reigns(list), bt = x.blockTime, sum = new Map<string, number>(); let best = 0, top = '', at = 0; for (const r of rs) { const s = secs(r, h, bt), was = sum.get(r.from) ?? 0; if (s >= 60) put(r.from, 'crown', r.n + Math.ceil(60 / bt)); if (was < 600 && was + s >= 600) put(r.from, 'reign', r.n + Math.ceil((600 - was) / bt)); sum.set(r.from, was + s); if (s > best) { if (r.from !== top) { top = r.from; at = r.n + Math.floor(best / bt) + 1; } best = s; } } if (top && sum.size > 1) put(top, 'longest', at); }
  }
  for (const c of checked) put(c.address, 'checker', 0); for (const [from, n] of seen) put(from, 'early', n);
  // the rarest first: the fewer people have it here, the more it says. "Here before" always comes last
  const many = new Map<string, number>(); for (const m of by.values()) for (const id of m.keys()) many.set(id, (many.get(id) ?? 0) + 1); many.set('early', 1e9);
  return new Map([...by].map(([a, m]) => [a, [...m].map(([id, n]): Got => ({ ...(id === 'early' ? early(n) : KINDS[RANK.get(id)!]), n })).sort((p, q) => many.get(p.id)! - many.get(q.id)! || RANK.get(p.id)! - RANK.get(q.id)!)]));
}
/** blocks of this chain the visitor checked in this browser */
export const checkedOn = (x: Chain): number => { if (typeof window === 'undefined') return 0; try { return Number(JSON.parse(localStorage.getItem('fork.check.' + x.slug) ?? '{}').total) || 0; } catch { return 0; } };
const books = new Map<string, { x: Chain; k: string; b: Map<string, Got[]> }>(), NONE: Got[] = [];
/** the badges of one address on one chain, the rarest first */
export function badgesOf(x: Chain, address: string): Got[] {
  const h = height(x), mine = checkedOn(x) > 0, k = h + (mine ? 'c' : '') + me(); let q = books.get(x.slug);
  if (!q || q.x !== x || q.k !== k) { const ids = [...new Set([...x.apps, namesApp(x)])]; books.set(x.slug, (q = { x, k, b: bookOf(x, ids.map((app) => ({ app, list: history(x, app) })), h, mine && me() ? [{ address: me() }] : []) })); }
  return q.b.get(address) ?? NONE;
}
/** the mark that goes next to a name */
export const bestOf = (x: Chain, address: string): Got | undefined => badgesOf(x, address)[0];
/** badges you can still get here. Only for apps this chain has */
export function openBadges(x: Chain, address: string): Badge[] { const have = new Set(badgesOf(x, address).map((b) => b.id)), apps = new Set(x.apps.map((a) => a.split('-')[0])); return KINDS.filter((k) => !have.has(k.id) && k.id !== 'start' && (!k.app || apps.has(k.app))).map((k) => (k.id === 'early' ? early(height(x) + 1) : { id: k.id, name: k.name, why: k.why })).reverse(); }
