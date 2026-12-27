import type { Chain } from '@/lib/chains'; import { SLUG } from '@/lib/brand'; import { rng } from '@/gl/ease'; import type { RGB } from './types';
/** Coin pictures: 64 by 64, so exactly 4,096 tiles. Every app of a chain takes its colors from this picture. */
export const SIDE = 64, TILES = SIDE * SIDE;
export type Art = { /** one number per tile, a place in colors */ px: Uint8Array; colors: string[] };
/** the roles of the colors inside an app window */
export type Pal = { /** the window itself */ deep: string; /** a step lighter than deep, for rows and fields */ base: string; main: string; accent: string; light: string; /** text on deep and base */ on: string; /** quieter text on deep */ on2: string; /** text on main */ onMain: string; /** text on accent */ onAccent: string; /** all colors of the picture, dark to light */ tiles: string[] };

// ---- color helpers
export const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const hex = (c: readonly number[]) => '#' + c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
export const blend = (a: string, b: string, t: number) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
export const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const hsl = (h: string): [number, number, number] => { const [r, g, b] = rgb(h), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; if (!d) return [0, 0, l]; return [((M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60), d / (1 - Math.abs(2 * l - 1)), l]; };
export const fromHsl = (h: number, s: number, l: number) => { const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex([f(0), f(8), f(4)]); };
/** the old mint, turned into another green or blue */
export const noMint = (c: string) => { const [h, s, l] = hsl(c); return h > 138 && h < 172 && s > 0.45 && l > 0.42 ? fromHsl(h < 155 ? 128 : 184, s * 0.8, l * 0.94) : c; };
/** how much color there is, 0 to 1. Cream is almost none, although hsl calls it half full */
export const chroma = (h: string) => { const c = rgb(h); return Math.max(...c) - Math.min(...c); };
/** a window without real color: charcoal and cream */
export const quiet = (p: Pal) => chroma(p.main) < 0.14 && chroma(p.accent) < 0.14;
const cache = new WeakMap<Art, Pal>();
export function palOfArt(a: Art): Pal {
  let p = cache.get(a); if (p) return p; const n = new Array(a.colors.length).fill(0); for (const v of a.px) n[v]++;
  const all = a.colors.map((c, i) => ({ c, n: n[i], l: lum(c), h: hsl(c) })).filter((q) => q.n > 0), by = [...all].sort((x, y) => x.l - y.l), dark = by[0];
  // a picture without color: a charcoal window, cream on it, and the button is cream too
  if (all.every((q) => chroma(q.c) < 0.12)) { const [h, s0, l0] = hsl(dark.c), s = Math.min(0.06, s0), l = Math.max(0.075, Math.min(0.1, l0)), top = by[by.length - 1].c, light = lum(top) > 0.6 ? top : '#F6F1E3', deep = fromHsl(h, s, l), base = fromHsl(h, s, l + 0.055), on = blend(light, '#DAD8D0', 0.35); p = { deep, base, main: light, accent: blend(light, deep, 0.32), light, on, on2: blend(on, deep, 0.32), onMain: deep, onAccent: deep, tiles: by.map((q) => q.c) }; cache.set(a, p); return p; }
  const vivid = (q: (typeof all)[0]) => q.h[1] * (1 - Math.abs(q.h[2] - 0.56) * 1.3) * Math.sqrt(q.n / TILES + 0.01), mids = all.filter((q) => q.l > 0.06 && q.l < 0.72), pool = mids.length ? mids : all, main = [...pool].sort((x, y) => vivid(y) - vivid(x))[0];
  const far = (q: (typeof all)[0]) => { const d = Math.abs(q.h[0] - main.h[0]); return Math.min(d, 360 - d); }, accent = [...pool].filter((q) => q !== main).sort((x, y) => far(y) * y.h[1] * (0.4 + y.l) - far(x) * x.h[1] * (0.4 + x.l))[0] ?? main;
  const [dh0, ds0, dl0] = hsl(dark.c), gray = ds0 < 0.12, dh = gray ? main.h[0] : dh0, ds = Math.min(0.72, Math.max(0.36, gray ? main.h[1] * 0.6 : ds0)), dl = Math.max(0.115, Math.min(0.15, dl0)), deep = fromHsl(dh, ds, dl);
  const lite = by[by.length - 1].c, light = lum(lite) > 0.6 ? lite : blend(lite, '#ffffff', 0.6), on = contrast(light, deep) > 9 ? light : '#F7F4EF', ink = (c: string) => (contrast(on, c) >= contrast(deep, c) ? on : deep), fix = (c: string) => { let q = c; for (let i = 0; i < 12 && contrast(ink(q), q) < 4.6; i++) q = blend(q, ink(q) === on ? '#000000' : '#ffffff', 0.08); return q; };
  const mainC = fix(main.c), accentC = fix(accent.c); let base = fromHsl(dh, ds * 0.82, dl + 0.075); while (contrast(on, base) < 7) base = blend(base, deep, 0.3); let on2 = blend(on, base, 0.34); while (contrast(on2, base) < 4.6) on2 = blend(on2, on, 0.25);
  p = { deep, base, main: mainC, accent: accentC, light, on, on2, onMain: ink(mainC), onAccent: ink(accentC), tiles: by.map((q) => q.c) }; cache.set(a, p); return p;
}

// ---- a tiny painter
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
type C = number | ((x: number, y: number) => number);
class Paint {
  px = new Uint8Array(TILES); constructor(public colors: string[], bg: C) { this.on(() => true, bg); }
  on(test: (x: number, y: number) => boolean, c: C) { for (let i = 0; i < TILES; i++) { const x = (i & 63) + 0.5, y = (i >> 6) + 0.5; if (test(x, y)) { const v = typeof c === 'number' ? c : c(x, y); if (v >= 0) this.px[i] = v; } } return this; }
  disc(cx: number, cy: number, r: number, c: C, ry = r) { return this.on((x, y) => ((x - cx) / r) ** 2 + ((y - cy) / ry) ** 2 < 1, c); }
  rect(x0: number, y0: number, x1: number, y1: number, c: C) { return this.on((x, y) => x > x0 && x < x1 && y > y0 && y < y1, c); }
  poly(p: number[][], c: C) { return this.on((x, y) => { let q = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [d, e] = p[j]; if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) q = !q; } return q; }, c); }
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: C) { const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy; return this.on((x, y) => { const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l)); return Math.hypot(x - x0 - dx * t, y - y0 - dy * t) < w / 2; }, c); }
  get art(): Art { return { px: this.px, colors: this.colors }; }
}
/** a soft step between two colors, made of tiles */
const mixT = (x: number, y: number, t: number, a: number, b: number) => (t * 16 > B[((y | 0) & 3) * 4 + ((x | 0) & 3)] + 0.5 ? b : a);
/** a soft run through a row of colors */
const run = (x: number, y: number, t: number, cs: number[]) => { const k = Math.max(0, Math.min(0.9999, t)) * (cs.length - 1), i = Math.floor(k); return mixT(x, y, k - i, cs[i], cs[i + 1]); };

/** the eight inks of the house, charcoal to cream, out of the banner */
const INKS = ['#161615', '#272724', '#3D3B37', '#5F5B53', '#8C8678', '#B9B2A2', '#DDD6C6', '#F6F1E3'];
/** thin contour lines: where the height f passes a whole number */
const contour = (f: (x: number, y: number) => number, c: number, under: number) => (x: number, y: number) => (Math.floor(f(x, y)) !== Math.floor(f(x, y - 1)) ? c : under);
const DRAW: Record<string, () => Art> = {
  // the banner: a moon, a small tree on its hill, and the road that splits in two in front of it
  [SLUG]: () => {
    const p = new Paint(INKS, (x, y) => run(x, y, (y - 4) / 30, [0, 0, 1, 2, 3, 4]));
    // mist and far hills, one behind the other
    const ridge = (y0: number, a: number, k: number, s: number) => (x: number) => y0 - Math.abs(Math.sin(x * k + s)) * a - Math.sin(x * k * 2.7 + s * 2) * a * 0.22;
    p.disc(33, 18, 14.6, 7);
    for (const [y0, a, k, s, d] of [[31, 7, 0.07, 1.9, 1], [34, 5, 0.1, 0.4, 1], [38, 5, 0.085, 2.6, 0]]) { const r = ridge(y0, a, k, s); p.on((x, y) => y > r(x) && !(y0 < 32 && Math.abs(x - 33) < 11), (x, y) => (y < r(x) + 1 ? d + 2 : run(x, y, (y - r(x)) / 11, [d, d + 1, d + 3]))); }
    // the hill in the middle, with its lines
    const hill = (x: number) => 27.5 + 17 * (1 - Math.exp(-(((x - 33) / 17) ** 2) * 0.9)) + Math.abs(x - 33) * 0.09; p.on((x, y) => y > hill(x), (x, y) => (y < hill(x) + 1 ? (x < 33 ? 3 : 2) : contour((a, b) => (b - hill(a)) / 3.4 + Math.abs(a - 33) * 0.05, x < 33 ? 2 : 1, 0)(x, y)));
    // the ground in front
    p.on((x, y) => y > 43 + Math.abs(x - 33) * 0.06, contour((x, y) => (y + Math.sin(x * 0.1 + (x < 32 ? 2.2 : 4)) * 5 + Math.abs(x - 32) * 0.3) / 3, 3, 0));
    // the tree: a bent trunk and three flat crowns
    p.line(33, 29, 32, 25, 2, 0).line(32, 25, 35, 20, 1.7, 0).line(33, 24, 28, 21.5, 1.2, 0).disc(35.5, 17, 6, 0, 1.9).disc(27.5, 20.8, 4.2, 0, 1.4).disc(40.5, 20.2, 3.8, 0, 1.3).disc(34, 15.4, 3, 0, 1.2);
    // the road: one stem that comes from the front and splits, both ways going back behind the hill
    const L = [[64, 25, 13], [59, 28, 11], [54, 31, 9], [51, 30, 7.6], [48, 24, 6], [46, 16, 4.6], [44, 9.5, 3.4], [42, 7, 2.4], [40.4, 9, 1.8], [39.4, 14, 1.3]], R = [[64, 25, 13], [59, 28, 11], [54, 32.4, 8.4], [50, 38, 6], [47, 45, 4.6], [44.6, 53, 3.4], [42.4, 58, 2.6], [40.6, 58.4, 2], [39.4, 54, 1.3]];
    const way = (q: number[][]) => { const dist = (x: number, y: number) => { let b = 9, s = 0; for (let i = 1; i < q.length; i++) { const [y0, x0, w0] = q[i - 1], [y1, x1, w1] = q[i], dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))), w = (w0 + (w1 - w0) * t) / 2, ex = x - x0 - dx * t, ey = (y - y0 - dy * t) * 1.25, d = Math.hypot(ex, ey) / w; if (d < b) { b = d; s = (ex * -dy + ey * dx > 0 ? 1 : -1) * d * w; } } return [b, s]; }; return dist; };
    const l = way(L), r = way(R); p.on((x, y) => Math.min(l(x, y)[0], r(x, y)[0]) < 1.16, 0); p.on((x, y) => Math.min(l(x, y)[0], r(x, y)[0]) < 1, (x, y) => { const a = l(x, y), b = r(x, y), q = a[0] < b[0] ? a : b; return y > 46 && q[0] < 0.86 && Math.floor(q[1] / 1.7 + 40) % 2 === 0 ? 5 : y < 46 ? 6 : 7; });
    return p.art;
  },
};
/** no picture yet: one made from the name, always the same one. All of them come from the same press: charcoal, cream, and fine lines */
export function patternArt(name: string): Art {
  let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const R = rng(h || 1), kind = (h >>> 9) % 4, mx = 14 + R() * 36, my = 12 + R() * 9, mr = 6 + R() * 8, a = R() * 6, b = 0.06 + R() * 0.06;
  const p = new Paint(INKS, (x, y) => run(x, y, y / 46, kind === 3 ? [1, 0, 0] : [0, 1, 2, 4]));
  if (kind === 3) {
    // a thick ribbon of layers that splits, like the logo, bent another way for every name
    const s = R() < 0.5 ? 1 : -1, w = 10 + R() * 4, sp = 13 + R() * 6, at = R() * 8 - 4, mid = (y: number, k: number) => { const t = Math.max(0, Math.min(1, (56 - y) / 46)), e = t * t * (3 - 2 * t); return 32 + at * (1 - t) + s * k * sp * e + Math.sin(t * 4 + a) * 2.2; };
    for (const k of [-0.8, 1]) { const top = k > 0 ? 8 : 18; for (let d = 9; d > 0; d--) p.on((x, y) => { const v = y - d; return v > top && v < 53 && Math.abs(x - d * 0.55 - mid(v, k)) < w / 2; }, (x, y) => (d % 3 === 0 ? 4 : run(x, y, 1 - d / 10, [1, 2, 3]))); p.on((x, y) => y > top && y < 53 && Math.abs(x - mid(y, k)) < w / 2, (x, y) => (Math.floor((x - mid(y, k) + w / 2) / 1.6) % 2 ? 4 : 7)); }
    return p.art;
  }
  p.disc(mx, my, mr, 7); if (kind === 1) p.disc(mx + mr * 0.5, my - mr * 0.2, mr * 0.9, (x, y) => run(x, y, y / 46, [0, 1, 2, 4]));
  // hills in rows, each one drawn with its own lines
  const n = 3 + (h >>> 7) % 2; for (let i = 0; i < n; i++) { const y0 = 27 + (i * 30) / n, amp = 5 + R() * 5, k = b * (0.8 + R() * 0.7), s = a + i * 2.1, slope = (R() - 0.5) * 0.3, top = (x: number) => y0 + Math.sin(x * k + s) * amp + Math.sin(x * k * 2.3 + s) * amp * 0.25 + (x - 32) * slope, gap = 2.6 + R() * 1.4, tone = i % 2; p.on((x, y) => y > top(x), (x, y) => (y < top(x) + 1.1 ? 6 : contour((u, v) => ((v - top(u)) * (1 + 0.35 * Math.sin(u * 0.09 + s))) / gap, tone ? 4 : 3, tone)(x, y))); }
  if (kind === 2) p.on((x, y) => { const t = (y - 34) / 30; return t > 0 && Math.abs(x - 32 - Math.sin(t * 5 + a) * 13 * (1 - t * 0.5)) < 0.8 + t * 6; }, (x, y) => (y > 46 && (x | 0) % 3 === 0 ? 5 : 7));
  return p.art;
}
/** any picture, made small: 64 by 64 tiles and at most 8 colors, as many as the chain takes. d is 64 * 64 * 4 numbers, as a canvas gives them */
export function fromPicture(d: ArrayLike<number>, max = 8): Art {
  type Box = number[]; const P: number[][] = []; for (let i = 0; i < TILES; i++) { const a = d[i * 4 + 3] / 255; P.push([0, 1, 2].map((k) => d[i * 4 + k] * a + 243 * (1 - a))); }
  let boxes: Box[] = [P.map((_, i) => i)]; const span = (b: Box) => { let best = 0, ch = 0; for (let k = 0; k < 3; k++) { let lo = 255, hi = 0; for (const i of b) { lo = Math.min(lo, P[i][k]); hi = Math.max(hi, P[i][k]); } if (hi - lo > best) { best = hi - lo; ch = k; } } return [best, ch]; };
  while (boxes.length < max) { let w = -1, bs = 0; boxes.forEach((b, i) => { const s = span(b)[0] * Math.sqrt(b.length); if (s > bs) { bs = s; w = i; } }); if (w < 0 || bs < 60) break; const b = boxes[w], ch = span(b)[1]; b.sort((i, j) => P[i][ch] - P[j][ch]); const m = b.length >> 1; boxes = [...boxes.slice(0, w), b.slice(0, m), b.slice(m), ...boxes.slice(w + 1)]; }
  const mean = boxes.map((b) => [0, 1, 2].map((k) => b.reduce((s, i) => s + P[i][k], 0) / b.length)), px = new Uint8Array(TILES); P.forEach((q, i) => { let bd = 1e9; mean.forEach((m, k) => { const e = (q[0] - m[0]) ** 2 + (q[1] - m[1]) ** 2 + (q[2] - m[2]) ** 2; if (e < bd) { bd = e; px[i] = k; } }); }); return { px, colors: mean.map((m) => hex(m.map((v) => v / 255))) };
}
/** small enough to remember in the browser */
export const packArt = (a: Art) => a.colors.join('') + ':' + Array.from(a.px, (v) => v.toString(16)).join('');
export const unpackArt = (s: string): Art | null => { const [c, p] = s.split(':'); if (!c || p?.length !== TILES || !/^(#[0-9a-f]{6}){1,16}$/i.test(c)) return null; return { colors: c.match(/#[0-9a-f]{6}/gi)!, px: Uint8Array.from(p, (q) => parseInt(q, 16)) }; };

const arts = new Map<string, Art>(), key = (x: Pick<Chain, 'slug' | 'pic'>) => x.pic || x.slug;
export function artOf(x: Pick<Chain, 'slug' | 'pic'>): Art { const k = key(x); let a = arts.get(k); if (!a) { a = (x.pic && unpackArt(x.pic)) || (DRAW[x.slug] ?? (() => patternArt(x.slug)))(); arts.set(k, a); } return a; }
export const palOf = (x: Pick<Chain, 'slug' | 'pic'>): Pal => palOfArt(artOf(x));
/** the css variables of a colored window */
export const palVars = (p: Pal) => ({ '--deep': p.deep, '--base': p.base, '--main': p.main, '--accent': p.accent, '--light': p.light, '--onc': p.on, '--onc2': p.on2, '--onmain': p.onMain, '--onaccent': p.onAccent }) as Record<string, string>;
/** the picture on a small canvas, one pixel per tile. Browser only */
export function artCanvas(a: Art, px: Uint8Array = a.px): HTMLCanvasElement { const c = document.createElement('canvas'); c.width = c.height = SIDE; const g = c.getContext('2d')!, d = g.createImageData(SIDE, SIDE), cs = a.colors.map((h) => rgb(h).map((v) => Math.round(v * 255))); for (let i = 0; i < TILES; i++) { const q = cs[px[i]] ?? cs[0]; d.data[i * 4] = q[0]; d.data[i * 4 + 1] = q[1]; d.data[i * 4 + 2] = q[2]; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); return c; }
