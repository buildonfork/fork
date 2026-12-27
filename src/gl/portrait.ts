import type { Engine, Scene } from './engine'; import { stage } from './stage'; import { CORE_H, GROUPS, W, core, coreShadow, nameEm, writeName } from './core'; import { damp, heavy } from './ease';
const ROW = 250, NROW = 4;
/** one Core, with any name, drawn into a picture */
export class Portrait implements Scene {
  constructor(public name: string, public view = { ppu: 0.17, cx: 0.5, cy: 0.56 }) {}
  update(e: Engine) { const n = this.name.slice(0, 20), em = nameEm(n); writeName(e, NROW, n, 1, 1, em); e.U.cw.value = W / 144; e.U.lens.value.w = 0; e.shot({ t: [0, CORE_H / 2, 0], az: 0, el: 0.33, ppu: e.w * this.view.ppu, cx: this.view.cx, cy: this.view.cy }); core(e, { p: [0, 0, 0], yaw: -0.3, nameRow: NROW, nameEm: em }); coreShadow(e, 0, 0, -0.3, 1); }
}
export async function portrait(name: string, W0 = 870, H0 = 544, view?: Portrait['view']): Promise<HTMLCanvasElement | null> {
  await stage.boot(); const e = stage.engine; if (!e || !stage.canvas) return null; const was = e.current, w = e.w, h = e.h, f = e.frozen; e.frozen = 0; e.maxDpr = 2; e.current = new Portrait(name, view); e.resize(W0, H0); e.draw(0); const o = document.createElement('canvas'); o.width = stage.canvas.width; o.height = stage.canvas.height; o.getContext('2d')!.drawImage(stage.canvas, 0, 0); e.current = was; e.resize(w, h); e.frozen = f; if (was) e.draw(0); return o;
}

/** a Core with a name, for one place on a page. It turns when the name changes, or engraves letter by letter while someone types */
export class CoreScene implements Scene {
  px = 0; step = -1; t = 0; running = false; beat = 1; lockT = 9; plates: { n: number; lines: [string, number][]; born: number }[] = []; private name = ''; private mine = false; private shown = ''; private lit = false; private spin = 9; private yaw = -0.3; private letters: string[] = []; private cut: number[] = []; private em = 0.33; private sl = [0, 0, 0, 0, 0]; private run = 0;
  constructor(private o: { typing?: boolean; wide?: boolean } = {}) {}
  set(name: string, mine: boolean) { if (name === this.name && mine === this.mine) return; const first = this.t === 0; this.name = name; this.mine = mine; if (this.o.typing || first) { this.shown = name; this.lit = mine; } else this.spin = 0; }
  lock() { this.step = -1; this.lockT = 0; }
  plate(n: number, lines: [string, number][]) { this.running = true; this.plates.unshift({ n, lines, born: this.t }); this.plates.length = Math.min(14, this.plates.length); }
  update(e: Engine, _t: number, dt: number) {
    this.t += dt; this.lockT += dt; this.spin += dt; const typing = this.o.typing, a = this.spin < 1.15 ? heavy(this.spin / 1.15) * Math.PI * 2 : 0; if (a > 1.6 || this.spin >= 1.15) { this.shown = this.name; this.lit = this.mine; }
    this.yaw = damp(this.yaw, -0.3 + this.px * 0.2 + Math.sin(this.t * 0.22) * 0.04, 2.6, dt); this.run = damp(this.run, this.running ? 1 : 0, 3.2, dt); const yaw = this.yaw + a, L = [...this.shown], n = L.length;
    if (typing) { for (let i = 0; i < Math.max(n, this.letters.length); i++) { if (i < n) { if (this.letters[i] !== L[i]) { this.letters[i] = L[i]; this.cut[i] = 0.45; } this.cut[i] = Math.min(1, (this.cut[i] ?? 0.45) + dt / 0.13); } else this.cut[i] = Math.max(0, (this.cut[i] ?? 0) - dt / 0.12); } while (this.letters.length > n && this.cut[this.letters.length - 1] <= 0) { this.letters.pop(); this.cut.pop(); } } else { this.letters = L; this.cut = L.map(() => 1); }
    this.em = damp(this.em, nameEm(this.shown), typing ? 16 : 60, dt); writeName(e, NROW, this.letters.join(''), this.lit ? 1 : 0.5, (i) => this.cut[i] ?? 0, this.em); GROUPS.forEach((g, i) => e.text(ROW + 1 + i, g, 0.5));
    e.U.cw.value = W / 144; e.U.lens.value.w = 0; e.U.maskX.value.set(-3, -2, 0, 0); e.U.maskY.value.set(-3, -2, 0, 0); const wide = this.o.wide, w = e.w, h = e.h; e.shot({ t: [0, CORE_H * 0.46, 0], az: 0, el: 0.33, ppu: wide ? Math.min(w * (0.15 - (w < 700 ? this.run * 0.03 : 0)), h * 0.19) : Math.min(w * 0.146, h * 0.194), cx: 0.48 - this.run * (wide ? (w < 700 ? 0.07 : 0.12) : 0.05), cy: wide ? 0.475 - this.run * 0.075 : 0.475 });
    for (let g = 0; g < 5; g++) this.sl[g] = damp(this.sl[g], g === this.step ? 0.42 : 0, 6, dt); const press = this.lockT < 0.5 ? 0.06 * Math.sin(Math.min(1, this.lockT / 0.5) * Math.PI) : 0, burn = Math.max(0, 1 - this.lockT / 1.4);
    let k0 = -1, best = 0.005; this.sl.forEach((v, g) => { if (v > best) { best = v; k0 = g * 8 + 5; } }); core(e, { p: [0, 0, 0], yaw, nameRow: NROW, nameEm: this.em, slide: (k) => (k === k0 ? best : 0), labels: k0 >= 0 ? ROW + 1 : undefined, labelAt: k0, press, gain: 1 + burn * 0.9 }); coreShadow(e, 0, 0, yaw, 1);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), since = this.plates[0] ? heavy((this.t - this.plates[0].born) / 0.55) : 1; this.plates.forEach((p, i) => { const j = i + since - 1, row = 144 + (p.n % 28) * 3; p.lines.forEach(([s, l], q) => e.text(row + q, s.slice(0, 22), i === 0 ? Math.max(l, 0.34) : l === 1 ? 0.5 : l)); const lx = 3.45 + j * 0.44, lz = 1.15 - j * 0.5, hh = 0.44 * (i === 0 ? since : 1); e.push({ p: [lx * cy + lz * sy, hh, lz * cy - lx * sy], h: [0.82, hh, 0.025], yaw: this.yaw, mode: 2, row, rows: 3, x0: 0.09, cw: 0.068, bevel: 0.007, fog: Math.min(0.92, Math.max(0, (j - 5) / 8)) }); e.shadow(lx * cy + lz * sy, lz * cy - lx * sy, 0.82, 0.025, this.yaw, 0.09, 0.5 * Math.max(0, 1 - j / 11)); });
  }
}
