import type { Tx } from '@/lib/chains'; import { replay, type End } from '@/lib/chess';
/** Chess with a ladder. The chain only gets finished games, with every move in them. Here each game is played again, and a game that breaks a rule does not count. */
export const START_POINTS = 1200, STEP = 32, COMPUTER = 'computer'; export type Result = '1-0' | '0-1' | '1/2-1/2';
export type Played = { n: number; white: string; black: string; /** null in a draw */ won: string | null; lost: string | null; end: End | 'gave up'; moves: string; /** half moves */ plies: number; /** how many points went from one to the other */ plus: number };
export type Row = { who: string; p: number; won: number; lost: number; drew: number };
type Check = { end: End | null; whiteToMove: boolean; plies: number } | null; const seen = new Map<string, Check>();
/** plays the list once and remembers the answer. The same text always gives the same game */
function look(moves: string): Check { let c = seen.get(moves); if (c === undefined) { const r = moves ? replay(moves) : null; c = r && { end: r.end, whiteToMove: r.g.w, plies: r.moves.length }; if (seen.size > 600) seen.clear(); seen.set(moves, c); } return c; }
/** one action of the chain as a game, or null if something about it is wrong */
export function read(t: Pick<Tx, 'n' | 'who' | 'data'>): Played | null {
  const { white, black, result, moves } = t.data as Record<string, string>; if (typeof white !== 'string' || typeof black !== 'string' || typeof moves !== 'string' || white === black || ![white, black].every((q) => /^[a-z0-9]{1,16}$/.test(q)) || (t.who !== white && t.who !== black) || (t.who !== 'you' && (white === 'you' || black === 'you'))) return null;
  const c = look(moves); if (!c) return null; const mate = c.end === 'mate', gave = c.end === null, won = mate ? (c.whiteToMove ? black : white) : gave ? (t.who === white ? black : white) : null, lost = won === null ? null : won === white ? black : white;
  return result !== (won === null ? '1/2-1/2' : won === white ? '1-0' : '0-1') ? null : { n: t.n, white, black, won, lost, end: c.end ?? 'gave up', moves, plies: c.plies, plus: 0 };
}
/** what a win is worth: 16 between equals, more against somebody above you, less against somebody below you */
export const worth = (me: number, other: number, score = 1) => Math.round(STEP * (score - 1 / (1 + 10 ** ((other - me) / 400))));
const sort = (m: Map<string, Row>) => [...m.values()].sort((a, b) => b.p - a.p || b.won - a.won || (a.who < b.who ? -1 : 1));
export type Ladder = { games: Played[]; rows: Row[]; /** the ladder right after the last game of this player */ after: (who: string) => Row[] | null };
export function ladder(list: Pick<Tx, 'n' | 'who' | 'data'>[]): Ladder {
  const count = (gs: Played[]) => { const m = new Map<string, Row>(), at = (who: string) => { let r = m.get(who); if (!r) { r = { who, p: START_POINTS, won: 0, lost: 0, drew: 0 }; if (who !== COMPUTER) m.set(who, r); } return r; };
    for (const g of gs) { const w = at(g.white), b = at(g.black), d = worth(w.p, b.p, g.won === null ? 0.5 : g.won === g.white ? 1 : 0); w.p += d; b.p -= d; g.plus = Math.abs(d); if (g.won === null) { w.drew++; b.drew++; } else { at(g.won).won++; at(g.lost!).lost++; } } return sort(m); };
  const games = list.map(read).filter((g): g is Played => g !== null); return { games, rows: count(games), after: (who) => { for (let i = games.length - 1; i >= 0; i--) if (games[i].white === who || games[i].black === who) return count(games.slice(0, i + 1)); return null; } };
}
/** your place if you beat this player now */
export function placeIf(rows: Row[], me: string, other: string): number { const a = rows.find((r) => r.who === me)?.p ?? START_POINTS, b = rows.find((r) => r.who === other)?.p ?? START_POINTS, d = worth(a, b); return 1 + rows.filter((r) => r.who !== me && (r.who === other ? r.p - d : r.p) > a + d).length; }
/** who stood below you after your last game and stands above you now */
export function passedBy(l: Ladder, me: string): string[] { const then = l.after(me); if (!then) return []; const now = l.rows.findIndex((r) => r.who === me), was = then.findIndex((r) => r.who === me), up = new Set(then.slice(0, was).map((r) => r.who)); return l.rows.slice(0, now).filter((r) => !up.has(r.who)).map((r) => r.who); }
/** how strong the computer plays for somebody: the top third is strong, the last third is easy */
export const levelOf = (rows: Row[], who: string): 0 | 1 | 2 => { const i = rows.findIndex((r) => r.who === who); return i < 0 ? 0 : i < rows.length / 3 ? 2 : i < (rows.length * 2) / 3 ? 1 : 0; };
/** three people you can play now, one of each strength, always the ones nearest to you */
export function rivals(rows: Row[], me: string): (Row & { level: 0 | 1 | 2 })[] { const p = rows.find((r) => r.who === me)?.p ?? START_POINTS, all = rows.map((r) => ({ ...r, level: levelOf(rows, r.who) })).filter((r) => r.who !== me); return ([0, 1, 2] as const).flatMap((l) => all.filter((r) => r.level === l).sort((a, b) => Math.abs(a.p - p) - Math.abs(b.p - p) || a.p - b.p)[0] ?? []); }
const TH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const nth = (n: number) => TH[n] ?? n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'), short = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
export const names = (l: string[]) => (l.length < 2 ? (l[0] ?? '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
/** why a game ended, in plain words */
export const WHY: Record<End | 'gave up', string> = { mate: 'Mate', stalemate: 'No move left, so it’s a draw', repetition: 'The same position three times, so it’s a draw', fifty: 'Fifty moves without a capture or a pawn move, so it’s a draw', material: 'Nobody has enough pieces left to mate, so it’s a draw', 'gave up': 'Gave up' };
