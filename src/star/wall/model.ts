import { PIC } from '@/gl/pic'; import type { Tx } from '@/lib/chains'; import type { Drawer, RGB } from '../types'; import type { Art } from '../art'; import { Reel, paints, upTo } from './logic'; import { face } from './paint';
/** The Wall as an object: a wide upright black frame that comes out of a slot in its foot, the picture on its front, and single tiles that stand out from it. */
export type Raised = { /** the tile, 0 to 63 from the left */ x: number; /** 0 to 63 from the top */ y: number; c: RGB; /** how far it stands out, counted in tiles. 0 is flat, 0.3 to 1.5 looks like a tile, more looks like a bar */ h: number; /** free air between the picture and the tile, in tiles. For a tile that is just arriving */ gap?: number; /** how many tiles wide it is, 1 if missing */ n?: number };
export type WallOpt = {
  /** the point on the floor under the middle of the wall */ p: [number, number, number];
  /** turned around its upright axis, in radians. 0 looks to +z */ yaw?: number;
  /** size. 1 makes the picture 2 units wide, the frame 2.24 and everything 2.34 high */ s?: number;
  /** 0: only the foot is there, 1: fully up. In between the top part of the picture shows, so nothing goes through the floor */ rise?: number;
  /** where the picture is on the sheet. The top left 512 pixels if missing */ uv?: readonly [number, number, number, number];
  raised?: Raised[]; /** only for the drawn version: higher is drawn later. Uses up to 1 more than this */ layer?: number; /** leave the foot away */ bare?: boolean; /** first row of the code cut into the foot */ row?: number; /** 0 to 1, fades to the page */ fog?: number;
};
export const WALL = { /** half the picture */ half: 1, rim: 0.12, foot: 0.1, height: 2.34 };
const T = (WALL.half * 2) / 64, SHEET = [0, 0, 512 / PIC, 512 / PIC] as const, STEEL: RGB = [0.2, 0.196, 0.184];
export function wallObject(d: Drawer, o: WallOpt) {
  const s = o.s ?? 1, yaw = o.yaw ?? 0, [X, Y, Z] = o.p, L = o.layer ?? 2, c = Math.cos(yaw), q = Math.sin(yaw), uv = o.uv ?? SHEET, { half: H, rim: R, foot: F } = WALL, fog = o.fog, up = Math.max(0, Math.min(1, o.rise ?? 1)) * (H + R) * 2;
  const at = (x: number, y: number, z: number): [number, number, number] => [X + (x * c + z * q) * s, Y + y * s, Z + (z * c - x * q) * s], box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, layer: number, more: Partial<Parameters<Drawer['push']>[0]> = {}) => d.push({ p: at(x, y, z), h: [hx * s, hy * s, hz * s], yaw, bevel: 0.007 * s, layer: L + layer, fog, ...more });
  if (!o.bare) { const f = o.row ?? 120; box(0, F * 0.3, 0, H + R + 0.12, F * 0.3, 0.34, 0, { mode: 1, row: f, x0: -(H + R + 0.12) * s }); box(0, F * 0.8, 0, H + R + 0.07, F * 0.2, 0.28, 0.02, { mode: 1, row: f + 51, x0: -(H + R + 0.07) * s }); }
  if (up < 0.012) return; const top = F + up, mid = F + up / 2, side = H + R / 2, front = 0.07;
  box(0, mid, -0.012, H + R - 0.006, up / 2, 0.05, 0.05); for (const k of [-1, 1]) box(k * side, mid, 0, R / 2, up / 2, 0.088, 0.1); const t = Math.min(R, up); box(0, top - t / 2, 0, H, t / 2, 0.088, 0.12); const low = up - R - H * 2; if (low > 0.002) box(0, F + low / 2, 0, H, low / 2, 0.088, 0.12);
  // a thin bright edge around the picture, like the lip of a gauge
  const see = Math.min(H * 2, up - R); if (see < 0.004) return; const pt = top - R, my = pt - see / 2; for (const k of [-1, 1]) box(k * (H - 0.005), my, 0.045, 0.005, see / 2, 0.034, 0.3, { tint: STEEL, bevel: 0.002 * s }); box(0, pt - 0.005, 0.045, H, 0.005, 0.034, 0.31, { tint: STEEL, bevel: 0.002 * s });
  box(0, my, front - 0.02, H - 0.01, see / 2, 0.02, 0.2, { mode: 5, uv: [uv[0], uv[1], uv[2], (uv[3] * see) / (H * 2)], bevel: 0.001 * s });
  o.raised?.forEach((r, i) => { const n = r.n ?? 1, w = (T * n) / 2, x = -H + (r.x + n / 2) * T, y = pt - (r.y + n / 2) * T, deep = Math.max(0.0015, (r.h * T) / 2), z = front + (r.gap ?? 0) * T + deep; if (y - w < pt - see) return; box(x, y, z, w * 0.97, w * 0.97, deep, 0.4 + Math.min(0.5, i * 0.002 + (r.gap ?? 0) * 0.02), { tint: r.c, bevel: Math.min(w, deep) * 0.18 * s }); });
}
/** the soft shadow on the floor. Call it with the same p, yaw, s and rise */
export function wallShadow(d: Drawer, o: Pick<WallOpt, 'p' | 'yaw' | 's' | 'rise'>, k = 1) { const s = o.s ?? 1, yaw = o.yaw ?? 0, [x, y, z] = o.p, r = o.rise ?? 1, w = WALL.half + WALL.rim + 0.12; d.shadow(x, z, w * s, 0.34 * s, yaw, 0.06 * s, 0.6 * k, y + 0.002); d.shadow(x + 0.12 * s, z + 0.16 * s, w * s, 0.36 * s, yaw, 0.34 * s, 0.42 * k, y + 0.002); if (r > 0.02) d.shadow(x + 0.4 * r * s, z + 0.55 * r * s, w * s, 0.5 * s, yaw, 1.1 * s, 0.3 * r * k, y + 0.002); }
/** draws the wall as it was in block `upto` into the top left 512 by 512 pixels of the sheet. For Engine.picture and Soft.pic */
export function wallSheet(g: CanvasRenderingContext2D, art: Art, list: Tx[], upto: number): void { const ps = paints(art, list); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); face(g, art, new Reel(art, ps).to(upTo(ps, upto)).px, 0, 0, 512, 0.2); g.restore(); }
