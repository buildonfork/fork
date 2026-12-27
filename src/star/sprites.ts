import type { Part } from '@/gl/parts';
/** Pictures of the parts from Blender, for everything that is drawn without 3D: cards, share pictures, and browsers that can’t do 3D. The crown is stored as light only, one picture per material, and gets the colors of the coin here. */
const FILE = { crown: '/engine/crown-pic-2.webp', men: '/engine/men-high-1.webp' }, got = new Map<keyof typeof FILE, { img: HTMLImageElement | null; load: Promise<void> }>();
export function picture(f: keyof typeof FILE): Promise<void> { let g = got.get(f); if (!g) { const q: { img: HTMLImageElement | null; load: Promise<void> } = { img: null, load: Promise.resolve() }; q.load = new Promise<void>((ok) => { const i = new Image(); i.onload = () => { q.img = i; void i.decode().catch(() => {}).then(() => ok()); }; i.onerror = () => ok(); i.src = FILE[f]; }); got.set(f, (g = q)); } return g.load; }
const MEN = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
/** img: the picture, x y w h: which part of it. cx, cy: where the point (0, up, 0) of the part lies in it. ppu: how many of its pixels are one unit. el: how high the camera stood */
export type Sprite = { img: CanvasImageSource; x: number; y: number; w: number; h: number; cx: number; cy: number; up: number; ppu: number };
const W = 612, H = 468; let light: Uint8ClampedArray | null = null; const mixed = new Map<string, HTMLCanvasElement>();
function crownPic(img: HTMLImageElement, q: Part): HTMLCanvasElement {
  const key = [q.a, q.b, q.c].map((c) => c?.map((v) => Math.round(v * 255)).join()).join('/'), old = mixed.get(key); if (old) return old; if (mixed.size > 24) mixed.clear();
  if (!light) { const c = document.createElement('canvas'); c.width = W * 3; c.height = H * 2; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W * 3, H * 2).data; light = new Uint8ClampedArray(W * H * 5); for (let k = 0; k < 5; k++) { const ox = (k % 3) * W, oy = k > 2 ? H : 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light[(y * W + x) * 5 + k] = d[((y + oy) * W * 3 + x + ox) * 4]; } }
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, o = g.createImageData(W, H), d = o.data, L = light, A = q.a ?? [0.8, 0.8, 0.8], B = q.b ?? A, C = q.c ?? A, PEARL = [0.98, 0.955, 0.9];
  // fine lines are engraved around the metal. Where it mirrors a lamp, it goes toward white
  for (let i = 0, n = W * H; i < n; i++) { const p = i * 5, a = L[p + 4]; if (!a) continue; const x = i % W, u = (x - 306) / 205, bow = Math.sqrt(Math.max(0, 1 - u * u)) * 62, f = ((((i / W) | 0) - bow) / 5.5) % 1, cut = (f < 0 ? f + 1 : f) < 0.24 ? 0.76 : 1.06, m = (L[p] / 255) * cut, v = L[p + 1] / 255, s = L[p + 2] / 255, e = L[p + 3] / 255, hot = Math.max(0, m - 0.72) * 1.1, wet = Math.max(0, s - 0.7) * 1.5; for (let k = 0; k < 3; k++) d[i * 4 + k] = 255 * (m * 1.16 * (A[k] + (1 - A[k]) * hot) + v * 1.25 * B[k] + s * 1.5 * (C[k] + (1 - C[k]) * wet) + e * PEARL[k]); d[i * 4 + 3] = a; }
  g.putImageData(o, 0, 0); mixed.set(key, c); return c;
}
export function spriteOf(name: string, q: Part): Sprite | null {
  if (name === 'crown') { const i = got.get('crown')?.img; return i ? { img: crownPic(i, q), x: 0, y: 0, w: W, h: H, cx: 360 - 54, cy: 320 - 104, up: 0.6, ppu: 640 / (2 * Math.tan((13 * Math.PI) / 180) * 5.8) } : null; }
  const k = MEN.indexOf(name), i = got.get('men')?.img; if (k < 0 || !i) return null; const n = i.naturalWidth / 6, a = q.a ?? [1, 1, 1]; return { img: i, x: k * n, y: a[0] + a[1] + a[2] > 1.5 ? 0 : n, w: n, h: n, cx: n / 2, cy: n * 0.7, up: 0, ppu: n * 0.605 };
}
