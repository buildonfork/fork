import { block, firstOwn, type Chain, type Tx } from '@/lib/sample'; import { SIDE, artCanvas, blend, rgb, type Art, type Pal } from '@/star/art'; import type { Drawer, RGB } from '@/star/types'; import type { Slab } from './engine'; import { clamp, heavy, lerp, rng, seg } from './ease';
/** The Wall and The Island as objects for the world scene. Same names and shapes as the models of the apps, so the import can be swapped. */

// ---- The Wall: a wide upright frame that comes out of a slot, with the coin’s picture on its front, cut into 64 exact plates
/** one tile in front of the wall: its place, its color, how far it stands out, and how many tiles wide it is */
export type Raised = { x: number; y: number; tint: RGB; up: number; size?: number; mine?: boolean };
export type WallOpt = { /** the middle of the slot, on the plate it stands on */ p: [number, number, number]; yaw?: number; s?: number; /** 0 inside the machine, 1 fully out */ rise?: number; /** where the picture is on the sheet */ uv?: readonly [number, number, number, number]; raised?: Raised[]; layer?: number };
/** at s = 1: side of the picture, border, foot */
export const WALL = { side: 2.8, edge: 0.085, foot: 0.13, front: 0.075 }; const WH = WALL.foot + WALL.side + WALL.edge;
/** the middle of a tile on the front of a wall that is fully out, before yaw: x, y, z from p */
export const tileAt = (x: number, y: number, s = 1): [number, number, number] => [((x + 0.5) / SIDE - 0.5) * WALL.side * s, (WALL.foot + (1 - (y + 0.5) / SIDE) * WALL.side) * s, WALL.front * s];
const PLATES = 1; // one plate: the tiles of the picture already have fine seams
export function wallObject(d: Drawer, o: WallOpt) {
  const s = o.s ?? 1, yaw = o.yaw ?? 0, c = Math.cos(yaw), n = Math.sin(yaw), k = o.rise ?? 1, L = o.layer ?? 0, uv = o.uv ?? [0, 0, 0.5, 0.5], off = -WH * (1 - k), hw = WALL.side / 2;
  const put = (x: number, y: number, z: number, q: Omit<Slab, 'p'>) => d.push({ ...q, h: [q.h[0] * s, q.h[1] * s, q.h[2] * s], bevel: (q.bevel ?? 0.008) * s, p: [o.p[0] + (x * c + z * n) * s, o.p[1] + y * s, o.p[2] + (z * c - x * n) * s], yaw });
  /** a piece from y0 to y1 of the finished wall. What is still in the slot is cut off */
  const part = (x: number, y0: number, y1: number, z: number, hx: number, hz: number, q: Partial<Slab> = {}) => { const a = Math.max(0.002, y0 + off), b = y1 + off; if (b - a < 0.004) return; const u = q.uv; put(x, (a + b) / 2, z, { ...q, h: [hx, (b - a) / 2, hz], ...(u ? { uv: [u[0], u[1], u[2], (u[3] * (b - a)) / (y1 - y0)] as const } : {}) }); };
  for (const z of [-1, 1]) put(0, 0.028, z * 0.155, { h: [hw + 0.2, 0.028, 0.045], bevel: 0.008, layer: L }); for (const x of [-1, 1]) put(x * (hw + 0.165), 0.028, 0, { h: [0.035, 0.028, 0.11], bevel: 0.008, layer: L }); if (k <= 0.001) return;
  part(0, 0, WH, -0.035, hw + WALL.edge * 0.6, 0.05, { bevel: 0.01, layer: L + 0.1 }); for (const x of [-1, 1]) part(x * (hw + WALL.edge / 2), 0, WH, 0, WALL.edge / 2, 0.1, { bevel: 0.012, layer: L + 0.2 }); part(0, WH - WALL.edge, WH, 0, hw, 0.1, { bevel: 0.012, layer: L + 0.2 }); part(0, 0, WALL.foot, 0.01, hw, 0.095, { bevel: 0.012, layer: L + 0.2 });
  const w = WALL.side / PLATES; for (let j = 0; j < PLATES; j++) for (let i = 0; i < PLATES; i++) { const y1 = WALL.foot + WALL.side - j * w, g = ((i * 7 + j * 11) % 5) * 0.0022; part((i + 0.5) * w - hw, y1 - w + 0.0025, y1 - 0.0025, WALL.front - 0.03 + g, w / 2 - 0.0025, 0.03, { mode: 5, uv: [uv[0] + (uv[2] * i) / PLATES, uv[1] + (uv[3] * j) / PLATES, uv[2] / PLATES, uv[3] / PLATES], bevel: 0.007, layer: L + 0.3 }); }
  if (k > 0.98) for (const r of o.raised ?? []) { const [x, y, z] = tileAt(r.x, r.y), t = (WALL.side / SIDE / 2) * (r.size ?? 1) * 0.97, th = 0.008 + 0.012 * (r.size ?? 1); put(x, y, z + r.up + th * 0.5, { h: [t, t, th], bevel: 0.004 * Math.min(3, r.size ?? 1), ...(r.mine ? { mint: 1 } : { tint: r.tint }), layer: L + 0.4 }); }
}
