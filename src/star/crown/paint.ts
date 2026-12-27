import { num, type Tx } from '@/lib/chains'; import { Soft } from '../soft'; import { picture } from '../sprites'; import type { PaintArgs } from '../types'; import { clockOf, reigns, secs, type Reign } from './logic'; import { TOP, crown, crownColors, crownName, crownShadow, plinth } from './model';
const fonts = () => { const s = typeof document === 'undefined' ? null : getComputedStyle(document.body); return [s?.getPropertyValue('--f-sans') || 'sans-serif', s?.getPropertyValue('--f-mono') || 'monospace']; };
/** the crown alone: for cards, for the share picture, and for the flat version */
export function crownStill(g: CanvasRenderingContext2D, w: number, h: number, o: { pal: PaintArgs['pal']; name: string; mine: boolean; plate: string; cx?: number; cy?: number; ppu?: number; yaw?: number }) {
  const d = new Soft(), [, mono] = fonts(); crownName(d, 1, o.name, o.mine ? 1 : 0.5); plinth(d, 2, o.plate); crownShadow(d, 0, 0, TOP + 0.004, 1); crown(d, { p: [0, TOP, 0], c: crownColors(o.pal), row: 1, name: o.name, yaw: o.yaw ?? 0 });
  d.render(g, { t: [0, 0.66, 0], az: 0, el: 0.3, ppu: o.ppu ?? Math.min(w * 0.25, h * 0.37), cx: o.cx ?? 0.5, cy: o.cy ?? 0.5 }, w, h, mono);
}
export const ready = () => picture('crown');
export function paint(g: CanvasRenderingContext2D, w: number, h: number, { x, pal, list, height, me }: PaintArgs) {
  const rs = reigns(list), r: Reign | undefined = rs[rs.length - 1], mine = !!r && !!me && r.from === me.address, name = r ? (mine ? me!.label : r.who) : '', [sans, mono] = fonts(), small = h < 150;
  crownStill(g, w, h, { pal, name, mine, plate: r ? `taken in block ${num(r.n)}` : 'nobody has it yet', cy: small ? 0.5 : 0.44, ppu: small ? Math.min(w * 0.26, h * 0.4) : Math.min(w * 0.23, h * 0.31) }); if (small) return;
  // who has it, and for how long
  const s = Math.max(14, Math.min(22, w * 0.045)), y = h - s * 1.1; g.textBaseline = 'alphabetic'; g.fillStyle = pal.on; g.font = `500 ${s}px ${sans}`; g.textAlign = 'left'; const label = r ? `${name} has it` : 'Nobody has it yet'; if (mine) { const tw = g.measureText(name).width; g.fillStyle = '#F6F1E3'; g.fillRect(s * 0.9 - 4, y - s * 0.95, tw + 8, s * 1.25); g.fillStyle = '#1C1C1B'; g.fillText(name, s * 0.9, y); g.fillStyle = pal.on; g.fillText('has it', s * 0.9 + tw + s * 0.45, y); } else g.fillText(label, s * 0.9, y); if (r) { g.textAlign = 'right'; g.font = `500 ${s}px ${mono}`; g.fillText(clockOf(secs(r, height, x.blockTime)), w - s * 0.9, y); } g.textAlign = 'left';
}
export type { Tx };
