import { num, type Tx } from '@/lib/chains'; import { SIDE, artCanvas, type Art, type Pal } from '../art'; import type { PaintArgs } from '../types'; import { Reel, paints, upTo, type Paint } from './logic';
type G = CanvasRenderingContext2D; const INK = '#121211', MOON = '#F6F1E3';
export const fonts = () => { const s = typeof document === 'undefined' ? null : getComputedStyle(document.body); return [s?.getPropertyValue('--f-sans') || 'sans-serif', s?.getPropertyValue('--f-mono') || 'monospace']; };
/** the tiles as a square of side s, every tile with its own edge */
export function face(g: G, art: Art, px: Uint8Array, x: number, y: number, s: number, seam = 0.16) {
  const d = g.getTransform().a || 1, at = (v: number) => Math.round(v * d) / d; g.imageSmoothingEnabled = false; g.drawImage(artCanvas(art, px), x, y, s, s); g.imageSmoothingEnabled = true; if (!seam || (s * d) / SIDE < 6.5) return;
  g.fillStyle = `rgba(18,18,17,${seam})`; for (let i = 0; i <= SIDE; i++) { const p = (i * s) / SIDE; g.fillRect(at(x + p), y, 1 / d, s); g.fillRect(x, at(y + p), s, 1 / d); }
}
/** a quiet outline that can be seen on every color. Yours is brighter and thicker */
export function outline(g: G, x: number, y: number, s: number, w: number, mine: boolean) { if (mine) w *= 1.6; g.lineWidth = w; g.strokeStyle = INK; g.strokeRect(x - w * 1.5, y - w * 1.5, s + w * 3, s + w * 3); g.strokeStyle = mine ? MOON : '#ABA89E'; g.strokeRect(x - w / 2, y - w / 2, s + w, s + w); }
/** a small name next to a tile, always inside the area */
export function chip(g: G, name: string, mine: boolean, x: number, y: number, t: number, area: [number, number, number, number], sans: string) {
  g.font = `500 13px ${sans}`; g.textBaseline = 'middle'; g.textAlign = 'left'; const w = Math.ceil(g.measureText(name).width) + 14, h = 22, [ax, ay, aw, ah] = area; let X = x + t + 6; if (X + w > ax + aw - 4) X = x - w - 6; const Y = Math.max(ay + 4, Math.min(ay + ah - h - 4, y + t / 2 - h / 2)); X = Math.max(ax + 4, X);
  g.fillStyle = mine ? MOON : INK; g.fillRect(X, Y, w, h); g.fillStyle = mine ? INK : '#ECEAE2'; g.fillText(name, X + 7, Y + h / 2 + 0.5); g.textBaseline = 'alphabetic';
}
/** the wall as it is now, over the whole card, with the newest tile marked */
export function paint(g: G, w: number, h: number, { art, list, me }: PaintArgs) {
  const ps = paints(art, list), r = new Reel(art, ps).to(ps.length), last: Paint | undefined = ps[ps.length - 1], s = Math.max(w, h), t = s / SIDE;
  // a wide card shows the part where people work. In steps of eight tiles, so it stands still from block to block
  let fx = 32, fy = 32; if (ps.length > 20) { const z = ps.slice(-240); fx = z.reduce((a, p) => a + (p.i % SIDE), 0) / z.length; fy = z.reduce((a, p) => a + (p.i >> 6), 0) / z.length; /* never so far that the face in the middle is cut */ fx = (fx + 32) / 2; fy = (fy + 36) / 2; } const off = (f: number, v: number) => Math.round(Math.max(v - s, Math.min(0, v / 2 - (Math.round(f / 8) * 8 + 0.5) * t))), X = off(fx, w), Y = off(fy, h);
  face(g, art, r.px, X, Y, s); if (!last) return; const x = X + (last.i % SIDE) * t, y = Y + (last.i >> 6) * t, mine = !!me && last.from === me.address; if (x < 0 || y < 0 || x + t > w || y + t > h) return;
  outline(g, x, y, t, Math.max(1, Math.min(1.5, t * 0.16)), mine); if (h >= 150 && w >= 220) chip(g, mine ? me!.label : last.who, mine, x, y, t, [0, 0, w, h], fonts()[0]);
}
/** the picture to share: the wall at one block, and under it how it got there */
export function sharePicture(g: G, w: number, h: number, o: { art: Art; pal: Pal; ps: Paint[]; b: number; first: number; /** your address: your tiles get a bright edge */ me?: string }) {
  const { art, pal, ps, b, first } = o, [, mono] = fonts(), N = 5, T = 84, y = 28, S = Math.min(416, h - y - 28 - T - 42), x = (w - S) / 2, reel = new Reel(art, ps), gap = (w - 76 - N * T) / (N - 1); g.fillStyle = pal.deep; g.fillRect(0, 0, w, h); g.fillStyle = INK; g.fillRect(x - 12, y - 12, S + 24, S + 24);
  for (let i = 0; i < N; i++) { const n = i === N - 1 ? b : Math.round(first + ((b - first) * i) / (N - 1)), X = 38 + i * (T + gap), Y = y + S + 28, now = i === N - 1; g.fillStyle = now ? pal.on : INK; g.fillRect(X - 3, Y - 3, T + 6, T + 6); face(g, art, reel.to(i ? upTo(ps, n) : 0).px, X, Y, T, 0); g.fillStyle = now ? pal.on : pal.on2; g.font = `500 condensed 17px ${mono}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(num(n), X + T / 2, Y + T + 25); }
  g.textAlign = 'left'; face(g, art, reel.to(upTo(ps, b)).px, x, y, S);
  if (o.me) {
    const t = S / SIDE, own = (X: number, Y: number) => { const k = X < 0 || Y < 0 || X >= SIDE || Y >= SIDE ? -1 : reel.top[Y * SIDE + X]; return k >= 0 && reel.ps[k].from === o.me; }; g.beginPath();
    for (let Y = 0; Y < SIDE; Y++) for (let X = 0; X < SIDE; X++) { if (!own(X, Y)) continue; const a = x + X * t, c = y + Y * t; for (const [u, v, p, q, r, s] of [[-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1], [0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1]]) if (!own(X + u, Y + v)) { g.moveTo(a + p * t, c + q * t); g.lineTo(a + r * t, c + s * t); } }
    g.lineCap = 'square'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(); g.strokeStyle = MOON; g.lineWidth = 2.5; g.stroke();
  }
}
export type { Tx };
