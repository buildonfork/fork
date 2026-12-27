import type { Tx } from '@/lib/chains'; import { SIDE, TILES, type Art } from '../art';
/** The Wall is the coin’s picture and a list of repainted tiles. Nothing else. Go through the list and you have the wall of any block. */
export type Paint = { /** the tile, y * 64 + x */ i: number; c: number; /** the color it had before */ was: number; n: number; who: string; from: string; /** the paint before this one on the same tile, or -1 */ prev: number };
/** all paints, oldest first. Whatever is not a tile or not a color of this picture is left out */
export function paints(art: Art, list: Tx[]): Paint[] {
  const last = new Int32Array(TILES).fill(-1), o: Paint[] = [];
  for (const t of list) { const x = Number(t.data.x), y = Number(t.data.y), c = Number(t.data.c); if (!(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(c) && x >= 0 && y >= 0 && c >= 0 && x < SIDE && y < SIDE && c < art.colors.length)) continue; const i = y * SIDE + x, prev = last[i]; o.push({ i, c, was: prev < 0 ? art.px[i] : o[prev].c, n: t.n, who: t.who, from: t.from, prev }); last[i] = o.length - 1; }
  return o;
}
/** how many paints there are up to and including block b */
export function upTo(ps: Paint[], b: number) { let a = 0, z = ps.length; while (a < z) { const m = (a + z) >> 1; if (ps[m].n <= b) a = m + 1; else z = m; } return a; }
/** the wall at one moment. Runs forward and back through the list, as fast as a finger on the slider */
export class Reel {
  px: Uint8Array; /** the paint you see on each tile, -1 is the original */ top = new Int32Array(TILES).fill(-1); k = 0;
  constructor(private art: Art, public ps: Paint[]) { this.px = art.px.slice(); }
  /** the same wall with more paints at the end */
  more(ps: Paint[]) { this.ps = ps; }
  to(k: number, seen?: (p: Paint, back: boolean) => void) { k = Math.max(0, Math.min(this.ps.length, k)); while (this.k < k) { const p = this.ps[this.k]; this.px[p.i] = p.c; this.top[p.i] = this.k++; seen?.(p, false); } while (this.k > k) { const p = this.ps[--this.k]; this.px[p.i] = p.was; this.top[p.i] = p.prev; seen?.(p, true); } return this; }
  /** tiles that don’t look like the original any more */
  get changed() { let c = 0; for (let i = 0; i < TILES; i++) if (this.px[i] !== this.art.px[i]) c++; return c; }
}
export const tilesAt = (art: Art, list: Tx[], b: number) => { const ps = paints(art, list); return new Reel(art, ps).to(upTo(ps, b)).px; };
export type Row = { who: string; from: string; /** tiles of this person you can see right now */ now: number; /** all tiles this person ever painted */ all: number };
/** whose tiles are on the wall, most first */
export function ladder(r: Reel): Row[] { const m = new Map<string, Row>(); for (let k = 0; k < r.k; k++) { const p = r.ps[k], q = m.get(p.from); if (q) q.all++; else m.set(p.from, { who: p.who, from: p.from, now: 0, all: 1 }); } for (const k of r.top) if (k >= 0) m.get(r.ps[k].from)!.now++; return [...m.values()].sort((a, b) => b.now - a.now || b.all - a.all || (a.who < b.who ? -1 : 1)); }
/** who painted in the last blocks up to b, newest first */
export function busy(ps: Paint[], b: number, span: number): Paint[] { const o: Paint[] = []; for (let k = upTo(ps, b) - 1; k >= 0 && ps[k].n > b - span; k--) if (!o.some((q) => q.from === ps[k].from)) o.push(ps[k]); return o; }
const WHERE = ['at the top left', 'at the top', 'at the top right', 'on the left', 'in the middle', 'on the right', 'at the bottom left', 'at the bottom', 'at the bottom right'];
export const placeOf = (i: number) => WHERE[Math.min(2, Math.floor((i >> 6) / 21.34)) * 3 + Math.min(2, Math.floor((i % SIDE) / 21.34))];
export type News = { people: number; tiles: number; /** blocks we looked at */ span: number; /** the busiest part, if more than half of it happened there */ where: string; /** the tile that was repainted most, ever */ hot: { x: number; y: number; times: number } | null };
/** what changed lately, counted from the list */
export function news(ps: Paint[], b: number, first: number, span = 100): News | null {
  const z = upTo(ps, b); if (!z) return null; const who = new Set<string>(), spot = new Map<string, number>(), times = new Uint16Array(TILES); let tiles = 0, hot = -1;
  for (let k = 0; k < z; k++) { const p = ps[k]; if (++times[p.i] > (hot < 0 ? 0 : times[hot])) hot = p.i; if (p.n > b - span) { tiles++; who.add(p.from); const w = placeOf(p.i); spot.set(w, (spot.get(w) ?? 0) + 1); } }
  return { people: who.size, tiles, span: Math.min(span, Math.max(1, b - first)), where: [...spot].find((q) => q[1] * 2 > tiles)?.[0] ?? '', hot: times[hot] > 2 ? { x: hot % SIDE, y: hot >> 6, times: times[hot] } : null };
}
/** what became of the tiles one person painted */
export function fate(r: Reel, from: string) { const mine = new Set<number>(); for (let k = 0; k < r.k; k++) if (r.ps[k].from === from) mine.add(r.ps[k].i); let still = 0, over: Paint | null = null; for (const i of mine) { const p = r.ps[r.top[i]]; if (p.from === from) still++; else if (!over || p.n > over.n) over = p; } return { tiles: mine.size, still, over }; }
/** the height a full column stands for: one busy moment may run over, it must not flatten all the others */
export function fullOf(cs: { sum: number }[]) { const v = cs.map((q) => q.sum).filter(Boolean).sort((a, b) => a - b); return v.length ? Math.max(1, Math.min(v[v.length - 1], Math.ceil(v[Math.floor((v.length - 1) * 0.95)] * 1.15))) : 1; }
/** the history as thin columns: how often each color was used in each piece of time */
export function columns(ps: Paint[], a: number, b: number, n: number, colors: number): { sum: number; by: Uint16Array }[] { const o = Array.from({ length: n }, () => ({ sum: 0, by: new Uint16Array(colors) })), w = Math.max(1, b - a + 1); for (const p of ps) { const k = Math.floor(((p.n - a) / w) * n); if (k < 0 || k >= n) continue; o[k].sum++; o[k].by[p.c]++; } return o; }
