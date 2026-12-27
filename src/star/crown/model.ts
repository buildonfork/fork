import type { Drawer, RGB } from '../types'; import { blend, hsl, fromHsl, quiet, rgb, type Pal } from '../art'; import { nameWidth } from '@/gl/wide';
/** The Crown. It was modeled in Blender: a band with bead work, eight tall points with set stones and pearls, velvet inside. The metal, the velvet and the stones take the colors of the coin; the holder’s name is cut into the band. */
export type CrownColors = { metal: RGB; velvet: RGB; stone: RGB };
const memo = new WeakMap<Pal, CrownColors>();
/** worked silver with a breath of cream, charcoal cloth, stones like small moons: for pictures without color */
const SILVER: CrownColors = { metal: rgb('#EAE4D5'), velvet: rgb('#34322E'), stone: rgb('#E9E3D4') };
/** precious metal is pale. A picture with a warm light color gives champagne or rose gold, a cool one gives platinum */
export function crownColors(p: Pal): CrownColors { let c = memo.get(p); if (!c && quiet(p)) memo.set(p, (c = SILVER)); if (!c) { const [h0, s0] = hsl(blend(p.light, p.main, 0.25)), warm = h0 < 75 || h0 > 325, h = warm ? ((h0 > 180 ? h0 - 360 : h0) * 0.22 + 44 * 0.78 + 360) % 360 : h0, [ah, as, al] = hsl(p.accent); memo.set(p, (c = { metal: rgb(warm ? fromHsl(h, 0.93, 0.725) : fromHsl(h, Math.min(0.2, s0), 0.8)), velvet: rgb(p.main), stone: rgb(fromHsl(ah, Math.min(0.9, as * 1.15), Math.max(0.3, Math.min(0.52, al)))) })); } return c; }
/** the band has letters, digits and a dot, but no single "…" sign */
const onBand = (name: string) => name.replace(/…/g, '...').slice(0, 16);
/** cuts the name into the band, in front and at the back. cut: per letter, 0 closed, 1 fully cut */
export function crownName(d: Pick<Drawer, 'name'>, row: number, name: string, light: number, cut: number | ((i: number) => number) = 1) { const n = onBand(name); d.name(row, n, light, cut, { wide: 1, em: Math.min(0.0335, 0.4 / Math.max(1, nameWidth(n, 0.03))), at: [0.25, 0.75], track: 0.03 }); }
export const nameEm = (name: string) => Math.min(0.0335, 0.4 / Math.max(1, nameWidth(onBand(name), 0.03)));
export type CrownOpt = { p: [number, number, number]; c: CrownColors; yaw?: number; s?: number; /** the row with the name in it, see crownName() */ row: number; name: string; /** 0 to 1: how far it has grown */ grow?: number };
export function crown(d: Drawer, o: CrownOpt) { const g = o.grow ?? 1, s = o.s ?? 1; if (g > 0.01) d.part('crown', { p: o.p, yaw: o.yaw ?? 0, s, sy: 0.3 + 0.7 * g, a: o.c.metal, b: o.c.velvet, c: o.c.stone, name: o.row, em: nameEm(o.name) }); }
export function crownShadow(d: Drawer, x: number, z: number, y: number, k: number, s = 1) { d.shadow(x, z, 0.76 * s, 0.76 * s, 0, 0.12 * s, 0.75 * k, y); d.shadow(x, z, 0.6 * s, 0.6 * s, Math.PI / 4, 0.3 * s, 0.45 * k, y); d.shadow(x + 0.25 * s, z + 0.3 * s, 0.9 * s, 0.8 * s, 0, 0.7 * s, 0.3 * k, y); }
/** the block it stands on, from the same metal as the Core */
export const TOP = 0.46;
export function plinth(d: Drawer, row: number, text: string, yaw = 0) {
  const W = 1.32, D = 1.24, r = 0.2, put = (y: number, h: number, i: number, kind: number, bevel: number) => d.push({ p: [0, y, 0], h: [W - i, h, D - i], yaw, r: r - i * 0.5, kind, bevel, layer: y });
  d.name(row, text, 0.5, 1, { wide: (W - 0.02) * 2, em: 0.118, x0: 0.2 });
  put(0.045, 0.045, 0, 0, 0.01); put(0.105, 0.013, 0.045, 1, 0.004); d.push({ p: [0, 0.238, 0], h: [W - 0.02, 0.118, D - 0.02], yaw, r, kind: 2, mode: 7, row, rows: (W - 0.02) * 2, x0: -(W - 0.02), cw: 0.118, bevel: 0.011, layer: 0.238 }); put(0.371, 0.013, 0.045, 1, 0.004); put(0.4225, 0.0365, 0.012, 2, 0.013);
  d.shadow(0, 0, W, D, yaw, 0.08, 0.6); d.shadow(0.16, 0.2, W, D, yaw, 0.4, 0.4); d.shadow(0.5, 0.65, W + 0.08, D + 0.04, yaw, 1.2, 0.3);
}
