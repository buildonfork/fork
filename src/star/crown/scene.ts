import type { Engine, Scene } from '@/gl/engine'; import { damp, heavy, seg } from '@/gl/ease'; import { rgb, type Pal } from '../art'; import { TOP, crown, crownColors, crownName, crownShadow, plinth } from './model';
/** the crown on its black block. It turns once when it changes hands, and the new name is cut letter by letter */
const ROW = 7;
export class CrownScene implements Scene {
  bg: readonly [number, number, number]; px = 0; /** the visitor is about to press the button */ near = false; /** signed, waiting for the block */ wait = false; plate = ''; layout: 'wide' | 'two' | 'tall' = 'wide'; /** on phones: the free height between text and buttons, in pixels */ free: [number, number] = [104, 330]; calm = false; onLand?: () => void;
  private name = ''; private mine = false; private shown = ''; private lit = false; private t = 0; private spin = 9; private cutT = 9; private air = 0; private yaw = 0; private drop = 9; private c;
  constructor(pal: Pal) { this.bg = rgb(pal.deep); this.c = crownColors(pal); }
  set(name: string, mine: boolean) { if (name === this.name && mine === this.mine) return; const first = !this.t; this.name = name; this.mine = mine; if (first || this.calm) { this.shown = name; this.lit = mine; } else this.spin = 0; }
  prepare(e: Engine) { return e.parts.load('crown', 2).catch((x) => console.warn(x)); }
  update(e: Engine, _t: number, dt: number) {
    this.t += dt; const S = 1.15, was = this.spin; this.spin += dt; this.cutT += dt; this.drop += dt; const u = Math.min(1, this.spin / S), turn = heavy(u) * Math.PI * 2;
    if (u > 0.42 && (this.shown !== this.name || this.lit !== this.mine)) { this.shown = this.name; this.lit = this.mine; this.cutT = 0; }
    this.air = damp(this.air, this.wait ? 0.34 : u < 0.72 ? 0.34 : this.near ? 0.07 : 0, this.wait || u < 0.72 ? 7 : 11, dt); if (was < S && this.spin >= S) { this.onLand?.(); this.drop = 0; }
    this.yaw = damp(this.yaw, this.px * 0.42 + (this.calm ? 0 : Math.sin(this.t * 0.5) * 0.1), 2.6, dt); const slow = this.wait && !this.calm ? Math.sin(this.t * 2.1) * 0.02 : 0;
    crownName(e, ROW, this.shown, this.lit ? 1 : 0.5, (k) => heavy(seg(0.1 + k * 0.045, 0.34 + k * 0.045, this.cutT)));
    e.U.cw.value = 0.0319; e.U.lens.value.w = 0; e.U.maskX.value.set(-3, -2, 0, 0); e.U.maskY.value.set(-3, -2, 0, 0); e.U.light.value = this.calm ? 0 : Math.sin(this.t * 0.21) * 0.6; e.shot(shotOf(e.w, e.h, this.layout, this.free));
    plinth(e, 15, this.plate); crown(e, { p: [0, TOP + this.air + slow, 0], c: this.c, yaw: this.yaw * 0.6 + turn, row: ROW, name: this.shown }); crownShadow(e, 0, 0, TOP + 0.004, 1 - this.air * 1.4);
  }
}
export function shotOf(w: number, h: number, layout: 'wide' | 'two' | 'tall', [top, bottom]: [number, number] = [104, 330]) { return layout === 'tall' ? { t: [0, 0.66, 0] as [number, number, number], az: 0, el: 0.31, ppu: Math.min(w * 0.31, (bottom - top) / 2.4), cx: 0.5, cy: (top + (bottom - top) * 0.56) / h } : { t: [0, 0.66, 0] as [number, number, number], az: 0, el: 0.3, ppu: Math.min(w * (layout === 'wide' ? 0.142 : 0.178), h * (layout === 'wide' ? 0.375 : 0.32)), cx: layout === 'wide' ? 0.512 : 0.735, cy: layout === 'wide' ? 0.48 : 0.45 }; }
