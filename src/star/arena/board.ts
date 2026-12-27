import type { Shot } from '@/gl/engine'; import type { Drawer } from '../types'; import { EDGE, HEIGHT, Q, TOP, arenaPiece, spot, type ArenaColors, type Kind, type Side } from './model'; import type { Men } from './men';
/** what the board shows besides the men. Both boards, 3D and flat, read this */
export type Look = { flip: boolean; /** whose men are yours: 1 white, -1 black, 0 nobody’s */ mine: number; last: [number, number] | null; sel: number; hints: number[]; check: number; /** the square under the pointer while you carry something */ over: number; hot: number; /** the name on the front of the block */ near: string; nearMine: boolean };
export const LOOK: Look = { flip: false, mine: 0, last: null, sel: -1, hints: [], check: -1, over: -1, hot: -1, near: '', nearMine: false };
export const S = Q * 1.14; const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as unknown as [number, number, number];
/** rows of the sheet with wide letters */ const ROW = 16, LINE = Q * 8, EACH = Array.from({ length: 8 }, (_, i) => (i + 0.5) * Q);
/** the letters and numbers on the rim, and the name on the front */
export const rows = (d: Pick<Drawer, 'name'>, l: Look) => { d.name(ROW, l.flip ? 'hgfedcba' : 'abcdefgh', 0.5, 1, { wide: LINE, em: 0.088, each: EACH }); d.name(ROW + 1, l.flip ? '12345678' : '87654321', 0.5, 1, { wide: LINE, em: 0.084, each: EACH }); d.name(ROW + 2, l.near, l.nearMine ? 1 : 0.5, 1, { wide: LINE + 0.3, em: 0.128, x0: 0.17 }); };
/** the whole board. soft: for the plain drawing, which can’t put shadows on top of things */
export function drawBoard(d: Drawer, men: Men, l: Look, c: ArenaColors, soft = false) {
  const E = EDGE, W = Q * 4, rail = (E - W) / 2, y = 0.262, r = 0.055, UP = -Math.PI / 2;
  // black lacquer on a foot of bare metal, with rounded corners like the Core
  d.push({ p: [0, 0.03, 0.03], h: [E - 0.02, 0.03, E], r, kind: 0, bevel: 0.008, layer: 0 }); d.push({ p: [0, 0.071, 0.02], h: [E - 0.05, 0.012, E - 0.04], r, kind: 1, bevel: 0.003, layer: 0.1 }); d.push({ p: [0, 0.173, 0], h: [E, 0.09, E], r, kind: 2, bevel: 0.012, layer: 0.2 });
  // the front leans back, so the name on it looks up at you
  d.push({ p: [0, 0.158, E + 0.028], h: [E - 0.055, 0.082, 0.014], tilt: -0.5, kind: 2, mode: 7, row: ROW + 2, rows: LINE + 0.3, x0: -(E - 0.055), cw: 0.128, bevel: 0.006, layer: 0.25 });
  // the rim with the letters and the numbers, lying flat
  d.push({ p: [0, y, W + rail * 0.94], h: [W, rail * 0.8, 0.006], tilt: UP, kind: 0, mode: 7, row: ROW, rows: LINE, x0: -W, cw: 0.088, bevel: 0, layer: 0.3 });
  for (let i = 0; i < 8; i++) d.push({ p: [-W - rail * 0.94, y, (i - 3.5) * Q], h: [rail * 0.8, Q * 0.5, 0.006], tilt: UP, kind: 0, mode: 7, row: ROW + 1, rows: LINE, x0: -EACH[i], cw: 0.084, bevel: 0, layer: 0.3 });
  // a thin line of metal around the squares
  d.push({ p: [0, y + 0.002, 0], h: [W + 0.014, 0.016, W + 0.014], kind: 1, bevel: 0.003, layer: 0.35 });
  for (let i = 0; i < 64; i++) { const [x, z] = spot(i, l.flip), dark = ((i & 7) + (i >> 3)) % 2 === 1, own = dark ? c.b : c.a, on = i === l.sel || (l.last !== null && l.last.includes(i)), tint = i === l.sel ? mix(own, c.last, 0.45) : on ? mix(own, c.last, 0.72) : own, plate = (h: number, k: number, t: readonly [number, number, number], lay: number) => d.push({ p: [x, TOP - 0.02 + k, z], h: [h, 0.02, h], tint: t, dull: 1, bevel: h > Q * 0.49 ? 0.004 : 0, layer: lay });
    const hint = l.hints.includes(i), full = !!men.b[i], hot = i === l.over && hint;
    if (i === l.check) { const [out, inn] = men.b[i] > 0 ? [c.light.body, c.dot] : [c.dot, c.light.body]; plate(Q / 2 - 0.002, 0, out, 1); plate(Q * 0.44, 0.003, inn, 1.1); } else if (hint && (full || hot)) { const ring = dark ? c.light.body : c.dot; plate(Q / 2 - 0.002, 0, ring, 1); plate(Q * (hot ? 0.38 : 0.43), 0.003, tint, 1.1); } else if (on) { plate(Q / 2 - 0.002, 0, mix(tint, c.dot, 0.62), 1); plate(Q * 0.462, 0.002, tint, 1.1); } else plate(Q / 2 - 0.002, 0, tint, 1);
    if (hint && !full && !hot) plate(Q * 0.105, 0.005, dark ? c.light.body : c.dot, 1.3); }
  const list = soft ? [...men.all].sort((a, b) => (l.flip ? b.y - a.y : a.y - b.y)) : men.all; list.forEach((m, k) => { const u = l.flip ? 7 - m.x : m.x, v = l.flip ? 7 - m.y : m.y, x = (u - 3.5) * Q, z = (v - 3.5) * Q, side: Side = m.p > 0 ? c.light : c.dark, kind = Math.abs(m.p) as Kind, lift = m.air * Q, down = m.sink * (HEIGHT[kind] * S + 0.02);
    if (m.sink < 0.98) arenaPiece(d, kind, { p: [x, TOP + lift - down, z], s: S, c: side, mine: l.mine !== 0 && Math.sign(m.p) === l.mine, layer: 3 + (k + 1) * 0.5 });
    if (!soft) { const q = (1 - m.sink) / (1 + m.air * 1.4), r = (kind === 1 ? 0.27 : 0.33) * S; d.shadow(x + 0.012 + lift * 0.4, z + 0.016 + lift * 0.45, r, r, 0, 0.03 + lift * 0.3, 0.6 * q, TOP + 0.003); d.shadow(x + 0.05 + lift * 0.5, z + 0.05 + lift * 0.5, r * 0.8, r * 0.9, 0, 0.085 + lift * 0.3, 0.34 * q, TOP + 0.003); } });
  d.shadow(0, 0, E, E, 0, 0.08, 0.6); d.shadow(0.16, 0.2, E, E, 0, 0.4, 0.4); d.shadow(0.5, 0.65, E + 0.08, E, 0, 1.2, 0.3);
}
/** where the camera stands. Close enough to touch, high enough to see every square */
export function shotOf(w: number, h: number, size: 'wide' | 'two' | 'tall'): Shot { const t: [number, number, number] = [0, 0.24, 0.06]; return size === 'wide' ? { t, az: 0, el: 0.97, ppu: Math.min(w * 0.157, h * 0.29), cx: 0.505, cy: 0.475 } : size === 'two' ? { t, az: 0, el: 1.06, ppu: Math.min(w * 0.2, h * 0.3), cx: 0.673, cy: 0.455 } : { t, az: 0, el: 0.97, ppu: w * 0.32, cx: 0.5, cy: 0.5 }; }
/** from the world to the screen and back, the same way the 3D engine does it */
export function eyeOf(shot: Shot, w: number, h: number) {
  const TAN = Math.tan((26 * Math.PI) / 360), dist = h / (2 * TAN * shot.ppu), ce = Math.cos(shot.el), se = Math.sin(shot.el), sa = Math.sin(shot.az), ca = Math.cos(shot.az), K = h / 2 / TAN, e = [shot.t[0] + sa * ce * dist, shot.t[1] + se * dist, shot.t[2] + ca * ce * dist], f = [-sa * ce, -se, -ca * ce], r = [ca, 0, -sa], u = [-sa * se, ce, -ca * se], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { to(x: number, y: number, z: number): [number, number] { const d = [x - e[0], y - e[1], z - e[2]], q = dot(d, f); return [shot.cx * w + (dot(d, r) / q) * K, shot.cy * h - (dot(d, u) / q) * K]; },
    /** where a point of the screen lies at height y */ from(px: number, py: number, y: number): [number, number] { const a = (px - shot.cx * w) / K, b = (shot.cy * h - py) / K, d = [0, 1, 2].map((i) => f[i] + r[i] * a + u[i] * b), t = (y - e[1]) / d[1]; return [e[0] + d[0] * t, e[2] + d[2] * t]; } };
}
