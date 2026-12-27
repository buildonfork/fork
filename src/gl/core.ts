import { Engine } from './engine';
/** The Core: 40 machined layers, 5 groups, one name line. */
export const W = 4.6, D = 3.4, LAYERS = 40, NAME = 20, PITCH = 0.0405, GAP = 0.0035, NAMEH = 0.4;
export const GROUPS = ['proof', 'apps', 'rules', 'runtime', 'ledger'];
export const layerY = (k: number) => k * PITCH + (k > NAME ? NAMEH - PITCH : 0) + layerH(k);
export const layerH = (k: number) => (k === NAME ? NAMEH : PITCH) / 2;
export const CORE_H = layerY(39) + layerH(39); export const ROUND = 0.2;
/** the plate that carries the name: its length, and how big the letters get so the whole name fits */
export const NAMEW = W + 0.028, nameEm = (n: string, max = 0.35) => Math.min(max, (NAMEW - 0.62) / Math.max(1, Engine.nameWidth(n + '█')));
/** writes the name for the Core. Letters start where the round corner ends */
export const writeName = (e: Engine, row: number, s: string, light: number, cut: number | ((i: number) => number), em: number) => e.name(row, s, light, cut, { wide: NAMEW, em, x0: 0.3 });
/** the lid is one part, from this layer up */ export const LID = 36;
const inset = (k: number) => (k > 36 ? 0.02 : k === 36 ? 0 : k % 8 === 7 ? 0.035 : k === NAME ? -0.014 : 0);
/** the names of the five parts, in wide letters: the rows where the engine keeps them */ export const LABELS = 10;
export type CoreOpt = {
  p: [number, number, number]; yaw?: number; s?: number; relief?: number | ((k: number) => number); from?: (k: number) => number; to?: (k: number) => number; lift?: (k: number) => number; show?: (k: number) => boolean;
  nameRow?: number; nameEm?: number; over?: (k: number) => number; slide?: (k: number) => number; labels?: number; labelAt?: number; lens?: number; fog?: number; haze?: (k: number) => number; gain?: number; press?: number; seed?: number; simple?: boolean; /** 0 to 1: the second line on the lid shines in mint. By default it does when the name is yours */ mint?: number;
};
export function core(e: Engine, o: CoreOpt) {
  const s = o.s ?? 1, yaw = o.yaw ?? 0, cy = Math.cos(yaw), sy = Math.sin(yaw), hw = W / 2;
  for (let k = 0; k < LAYERS; k++) {
    if (o.show && !o.show(k)) continue; if (k > LID && e.parts.ok.has('core')) continue; const i = inset(k), x0 = (o.from ? Math.max(o.from(k), -hw) : -hw) + i, x1 = (o.to ? Math.min(o.to(k), hw) : hw) - i; if (x1 - x0 < 0.01) continue;
    const mx = (x0 + x1) / 2, dz = (o.slide?.(k) ?? 0) - (k === NAME ? (o.press ?? 0) : 0), y = layerY(k) + (o.lift?.(k) ?? 0), g = k >> 3, isName = k === NAME;
    if (k === LID && e.part('lid', { p: [o.p[0] + dz * sy * s, o.p[1] + (layerY(k) - layerH(k) + (o.lift?.(k) ?? 0)) * s, o.p[2] + dz * cy * s], yaw, s, clip: [o.from ? x0 : -9, o.to ? x1 : 9], mint: o.mint ?? 0, lift: 9, fog: o.haze ? o.haze(k) : o.fog })) continue;
    e.push({ p: [o.p[0] + (mx * cy + dz * sy) * s, o.p[1] + y * s, o.p[2] + (dz * cy - mx * sy) * s], h: [((x1 - x0) / 2) * s, (layerH(k) - GAP / 2) * s, (D / 2 - i) * s], yaw, bevel: (isName ? 0.014 : 0.0082) * s, r: (ROUND - i * 0.5) * s, flat: o.to && x1 < hw - i - 0.001 ? Math.min(1, (hw - x1) * 4) : o.from && x0 > -hw + i + 0.001 ? -Math.min(1, (x0 + hw) * 4) : 0, kind: isName ? 2 : k % 8 === 7 ? 1 : 0, mode: isName ? 7 : k % 8 === 7 ? 0 : 1, relief: typeof o.relief === 'function' ? o.relief(k) : o.relief,
      row: isName ? (o.nameRow ?? 0) : (o.seed ?? 0) + k * 51, x0: (-hw - mx - (isName ? 0.014 : 0)) * s, cw: isName ? (o.nameEm ?? 0.3) * s : 0.05, rows: isName ? NAMEW * s : 1, label: o.labels !== undefined && k === o.labelAt ? LABELS + g : -1, over: o.over?.(k) ?? -1, lens: o.lens, fog: o.haze ? o.haze(k) : o.fog, gain: o.gain, s });
  }
}
export function coreShadow(e: Engine, x: number, z: number, yaw: number, k: number, s = 1, hx = W / 2) {
  e.shadow(x, z, hx * s, (D / 2) * s, yaw, 0.09 * s, 0.62 * k); e.shadow(x + 0.16 * s, z + 0.2 * s, hx * s, (D / 2) * s, yaw, 0.42 * s, 0.4 * k); e.shadow(x + 0.55 * s, z + 0.7 * s, (hx + 0.1) * s, (D / 2) * s, yaw, 1.35 * s, 0.3 * k);
}
