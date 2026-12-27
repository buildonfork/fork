import type { Drawer, RGB } from '../types'; import { blend, contrast, fromHsl, hsl, quiet, rgb, type Pal } from '../art'; import { crownColors } from '../crown/model';
/** The Arena: a turned chess set on a board of stone. One square is one unit, s makes everything smaller. */
export type Kind = 1 | 2 | 3 | 4 | 5 | 6;
export type Side = { body: RGB; trim: RGB };
export type ArenaColors = { light: Side; dark: Side; a: RGB; b: RGB; last: RGB; dot: RGB };
const memo = new WeakMap<Pal, ArenaColors>();
/** light pieces are almost white, dark pieces almost black, the color of the coin is in the squares between them. So the sides are never mixed up */
export function arenaColors(p: Pal): ArenaColors { let c = memo.get(p); if (c) return c; if (quiet(p)) { memo.set(p, (c = { light: { body: rgb('#F3EEE0'), trim: crownColors(p).metal }, dark: { body: rgb('#131312'), trim: crownColors(p).metal }, a: rgb('#A8A294'), b: rgb('#4E4B45'), last: rgb('#CFC8B8'), dot: rgb('#121211') })); return c; } const [h, q, l] = hsl(p.main), low = fromHsl(h, Math.min(0.6, q), Math.max(0.27, Math.min(0.4, l * 0.62)));
  // light pieces must stand out on light squares, and the two kinds of squares from each other
  const white = blend(p.light, '#ffffff', 0.45); let a = blend(p.main, p.light, 0.42), b = blend(low, p.deep, 0.12); for (let i = 0; i < 14 && contrast(white, a) < 1.75; i++) a = blend(a, low, 0.06); for (let i = 0; i < 14 && contrast(a, b) < 2.7; i++) b = blend(b, p.deep, 0.08); for (let i = 0; i < 14 && contrast(b, p.deep) < 2.2 && contrast(a, b) > 2.9; i++) b = blend(b, p.main, 0.05);
  memo.set(p, (c = { light: { body: rgb(white), trim: crownColors(p).metal }, dark: { body: rgb(blend(blend(p.deep, '#000000', 0.45), p.light, 0.02)), trim: crownColors(p).metal },
    a: rgb(a), b: rgb(b), last: rgb(p.accent), dot: rgb(blend(p.deep, '#000000', 0.2)) })); return c; }
export const HEIGHT = [0, 0.74, 1.02, 1.1, 0.88, 1.24, 1.42];
export type PieceOpt = { p: [number, number, number]; c: Side; /** size of a square */ s?: number; yaw?: number; /** yours: a bright line on the foot */ mine?: boolean; layer?: number };
export const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const;
/** one man of the set that was turned in Blender */
export function arenaPiece(d: Drawer, kind: Kind, o: PieceOpt) { d.part(NAMES[kind], { p: o.p, yaw: o.yaw ?? 0, s: o.s ?? 1, a: o.c.body, b: o.c.trim, mint: o.mine ? 1 : 0, layer: o.layer }); }
/** the board: 64 plates on a black block. Square 0 is a8, the far left corner as white sees it */
export const Q = 0.3, TOP = 0.3, EDGE = Q * 4 + 0.15;
/** where the middle of a square is. flip: seen by black */
export const spot = (i: number, flip = false): [number, number] => { const x = ((i & 7) - 3.5) * Q, z = ((i >> 3) - 3.5) * Q; return flip ? [-x, -z] : [x, z]; };
/** the small crown next to the name of whoever leads the ladder. Drawn on a grid of 16 by 16, after The Crown: a band, three points, three stones */
export const CROWN = 'M2.1 11.5h11.8v2.6H2.1zM2.1 10.5 1.3 5.7l3.5 2.5L8 3.7l3.2 4.5 3.5-2.5-.8 4.8zM8 .5l1.35 1.35L8 3.2 6.65 1.85zM1.3 2.9l1.05 1.05L1.3 5 .25 3.95zM14.7 2.9l1.05 1.05L14.7 5l-1.05-1.05z';
export function crownIcon(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) { g.save(); g.translate(x, y); g.scale(size / 16, size / 16); g.fillStyle = color; g.fill(new Path2D(CROWN)); g.restore(); }
