import type { Engine, Scene, Shot } from './engine';
import { clamp, damp, heavy, lerp, seg, ss } from './ease';
import { CORE_H, W, core, coreShadow, nameEm, writeName } from './core';
import { SEP, Story, smooth, topOf, type On } from './story'; import { upright } from './home';

/** The second machine of the home page. S: 0 the rules, 1 the record (every block, one thread, one fingerprint), 2 the map */
const R = { plate: 144, name: 245, seal: 246 }, AISLE = 0.36, HALF = 0.92, SPACE = 0.176, FRONT = 0.98, EDGE = 1.79, DROP = 1.92, /** the frame around the seal, and its foot */ RIM = 0.09, FOOT = 0.075, SEAL = 0.565, NEXT = 4.3;
/** three lines on the seal. light: 0.5 white, 1 mint */
export type Seal = { rows: string[]; mine: boolean };

export class Way extends Story {
  seal: Seal = { rows: ['', '', ''], mine: false }; private shown: Seal = { rows: ['', '', ''], mine: false }; private sealT = -9; private up: Record<number, number> = {}; private runs: { n: number; at: number }[] = []; private sent = -1; private shut = true; private pickT = -9; private lastPick = -1;
  /** 0 to 1: how much of the hall, the thread and the seal is there */
  private get open() { return this.S <= 1 ? smooth(this.S) : 1 - smooth(seg(1, 1.36, this.S)); }

  /** how far the rules have left. On a phone the words stand right above the machine, so it has to be gone before the next ones appear */
  private get away() { return smooth(this.phone ? Math.min(1, this.S * 1.32) : this.S); }

  override shot(_: Shot, w: number, h: number): Shot {
    const ph = this.phone, tall = ph && w > 700, i = this.S < 1 ? 0 : 1, f = smooth(this.S - i), P = ph ? Math.min(w * 0.205, h * 0.15) : Math.min(w * 0.118, h * 0.235), cx = ph ? 0.5 : 0.715, cy = ph ? 0.74 : 0.6;
    const a: Shot[] = [
      { t: [0, topOf(2) + 0.5, -0.2], az: -0.24, el: 0.4, ppu: P * (ph ? 1 : 0.88), cx: ph ? cx : cx - 0.004, cy: cy - 0.03 },
      { t: [0, topOf(0) - 0.95, 0.6], az: -0.3 + (ph ? 0.08 : 0.16), el: ph ? 0.34 : 0.275, ppu: ph ? Math.min(w * 0.18, h * (tall ? 0.125 : 0.108)) : Math.min(w * 0.107, h * 0.186), cx: ph ? 0.52 : 0.732, cy: ph ? (tall ? 0.63 : 0.7) : 0.485 },
      { t: ph ? [4, 0, -3.5] : [7, 0, -3], az: 0, el: 0.86, ppu: ph ? w * 0.03 : Math.min(w * 0.0235, h * 0.042), cx: ph ? 0.5 : 0.735, cy: ph ? 0.62 : 0.52 }], p = a[i], q = a[i + 1], m = (u: number, v: number) => lerp(u, v, f);
    return { t: [m(p.t[0], q.t[0]), m(p.t[1], q.t[1]), m(p.t[2], q.t[2])], az: m(p.az, q.az), el: m(p.el, q.el), ppu: Math.exp(m(Math.log(p.ppu), Math.log(q.ppu))), cx: m(p.cx, q.cx), cy: m(p.cy, q.cy) };
  }
  /** the rules slide up and away, the record comes from below. Then the other floors come home and close the machine */
  override lift(g: number) { const S = this.S; if (S < 1) { const d = smooth(S); return g === 2 ? this.away * NEXT : g === 0 ? (d - 1) * NEXT : 99; } return g * SEP * (1 - smooth(seg(1, 1.5, S))); }

  override update(e: Engine, dt: number, o: { nameRow: number; nameEm: number; labels: number; over: (k: number) => number; gain: number }) {
    this.t += dt; const S = this.S, yaw = this.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), up = this.lift.bind(this), open = this.open;
    core(e, { p: [0, 0, 0], yaw, nameRow: o.nameRow, nameEm: o.nameEm, over: o.over, gain: o.gain, lift: (k) => up(k >> 3), show: (k) => Math.abs(up(k >> 3)) < (S < 1 ? NEXT * 0.985 : SEP * 0.97), haze: (k) => ss(S < 1 ? 2.6 : 1.9, S < 1 ? 4.2 : 5, Math.abs(up(k >> 3))) });
    const ground = ss(1.42, 1.52, S); if (ground > 0) coreShadow(e, 0, 0, yaw, ground);
    if (S > 1.5 && !this.shut) { this.shut = true; this.lockCue?.(); } if (S < 1.4) this.shut = false;
    const on = (g: number): On => { const y0 = topOf(g) + up(g); return { part: (name, x, y, z, q) => e.part(name, { layer: 3, ...q, p: [x * cy + z * sy, y0 + y, z * cy - x * sy], yaw: yaw + (q.yaw ?? 0) }), put: (x, y, z, s) => e.push({ ...s, layer: 1, p: [x * cy + z * sy, y0 + y, z * cy - x * sy], yaw: yaw + (s.yaw ?? 0) }), sh: (x, z, hx, hz, b, k, a = 0) => e.shadow(x * cy + z * sy, z * cy - x * sy, hx, hz, yaw + a, b, k, y0 + 0.004) }; };
    const rules = clamp(1 - this.away * 1.02); if (rules > 0 && S < 1) this.wall(e, on(2), dt, rules);
    if (open > 0.001) this.record(e, on(0), open, dt); if (S > 1.4) this.map(e, smooth(seg(1.45, 1.95, S)));
  }

  /** the hall of plates, one line from each of them, one thread, and the seal on the great block below */
  private record(e: Engine, A: On, k: number, dt: number) {
    const t = this.t, L = this.hall.length, col = (n: number) => (n & 1 ? 1 : -1), newest = this.hall[L - 1]; if (this.picked !== this.lastPick) { this.lastPick = this.picked; this.pickT = t; }
    // every new block sends one light down the thread
    if (newest && newest.n !== this.sent) { if (this.sent >= 0) this.runs.push({ n: newest.n, at: t + 0.35 }); this.sent = newest.n; } if (this.picked >= 0 && t - this.pickT > 1.9) { this.runs.push({ n: this.picked, at: t }); this.pickT = t; } else if (this.picked >= 0 && t === this.pickT) this.runs.push({ n: this.picked, at: t }); this.runs = this.runs.filter((r) => t - r.at < 1.5).slice(-6);
    const place = new Map<number, [number, number]>(), line = heavy(seg(0.35, 0.8, k)), thread = heavy(seg(0.62, 0.9, k));
    // one plate is always the length of a line: from its foot along the aisle to the thread
    const bar = (x0: number, z0: number, x1: number, z1: number, th: number, white: number, y = 0.007) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l > 0.003) A.put((x0 + x1) / 2, y, (z0 + z1) / 2, { h: [l / 2 + th * 0.5, 0.006, th], yaw: Math.atan2(-dz, dx), white, bevel: 0.002 }); };
    const bend = (x: number, q: number): [number, number] => [x * (1 - smooth(q)), lerp(FRONT + 0.09, EDGE - 0.2, q)];
    for (const c of [-1, 1]) { const l = this.hall.filter((p) => col(p.n) === c).reverse(); if (!l.length) continue; const a = heavy((t - l[0].born) / 0.6); l.forEach((p, i) => {
      const j = Math.max(0, i + a - 1), z = FRONT - SPACE * j, slot = this.hall.indexOf(p), row = R.plate + (p.n % 28) * 3, sel = (this.up[p.n] = damp(this.up[p.n] ?? 0, p.n === this.picked ? 1 : 0, 8, dt)); if (z < -1.5) return;
      p.lines.forEach(([s, v], q) => e.text(row + q, s.slice(0, 26), v)); /* a new plate rises out of the slab, never across the text */ const h = 0.27, rise = heavy(clamp(k * 1.9 - 0.2 - slot * 0.026)) * (i === 0 ? a : 1), x = c * (AISLE + HALF), y = h * (2 * rise - 1) + sel * 0.62; if (rise <= 0) return;
      A.put(x, y, z, { h: [HALF, h, 0.02], bevel: 0.006, mode: 2, row, rows: 3, x0: 0.06, cw: 0.064, tilt: -0.1 * sel }); A.sh(x, z, HALF, 0.02, 0.06, 0.5 * rise);
      const lx = c * Math.max(0.022, AISLE - 0.045 - 0.0245 * j); place.set(p.n, [lx, z]); const g = line * (i === 0 ? a : 1), v = lerp(0.42, 1, sel), th = 0.0055 + 0.004 * sel; if (g <= 0.02) return;
      bar(c * AISLE, z, lx, z, th, v); bar(lx, z, lx, lerp(z, FRONT + 0.09, g), th, v); if (g > 0.98) for (let q = 0; q < 5; q++) { const u = bend(lx, q / 5), w = bend(lx, (q + 1) / 5); bar(u[0], u[1], w[0], w[1], th, v); }
    }); }
    for (const n of Object.keys(this.up)) if (!place.has(Number(n))) delete this.up[Number(n)];
    // one thread, over the edge and down
    if (L && line > 0.9) bar(0, EDGE - 0.22, 0, EDGE, 0.017, 1, 0.012); const D = DROP * thread; if (L && thread > 0) A.put(0, 0.012 - D / 2, EDGE, { h: [0.017, D / 2, 0.017], white: 1, bevel: 0.002 });
    // the great block below, much larger than the machine, and the seal standing on it
    const base = topOf(0) + this.lift(0) - DROP - (SEAL + RIM) * 2 - FOOT, out = this.S > 1 ? 1 - k : 0, fog = Math.max(out, this.S < 1 ? ss(0.6, 0, this.S) : 0), s = 2.9, c = Math.cos(this.yaw), q = Math.sin(this.yaw), px = 2.7, pz = -1.0;
    core(e, { p: [px * c + pz * q, base - CORE_H * s - out * 3, pz * c - px * q], yaw: this.yaw, s, seed: 90, nameRow: R.seal + 6, show: (g) => g > 13, fog });
    this.engrave(e, k); const sy = -DROP - SEAL - RIM - out * 3, framed = A.part('seal', 0, sy, EDGE + 0.2, { fog }); A.put(0, sy, EDGE + (framed ? 0.15 : 0), { h: [2.34, SEAL, framed ? 0.05 : 0.24], bevel: framed ? 0.002 : 0.014, mode: 2, row: R.seal, rows: 3, x0: 0.1, cw: 0.1385, fog });
    // the lights on their way
    if (k > 0.97) for (const r of this.runs) { const f = place.get(r.n); if (!f) continue; const u = (t - r.at) / 1.25; if (u < 0 || u > 1) continue; const a = FRONT + 0.09 - f[1], b = 0.75, tot = a + b + DROP, d = tot * u * u * (1.6 - 0.6 * u); if (d < a) A.put(f[0], 0.016, f[1] + d, { h: [0.014, 0.01, 0.06], white: 1, bevel: 0.003 }); else if (d < a + b) { const [x, z] = bend(f[0], Math.min(1, (d - a) / 0.55)); A.put(x, 0.02, d - a > 0.55 ? Math.min(EDGE, EDGE - 0.2 + (d - a - 0.55)) : z, { h: [0.02, 0.012, 0.05], white: 1, bevel: 0.003 }); } else A.put(0, -(d - a - b), EDGE, { h: [0.034, 0.12, 0.034], white: 1, bevel: 0.004 }); }
  }
  /** cuts the fingerprint letter by letter. A new one is cut again from the left */
  private engrave(e: Engine, k: number) {
    const a = this.seal, b = this.shown; if (a.rows.join() !== b.rows.join() || a.mine !== b.mine) { this.shown = { rows: [...a.rows], mine: a.mine }; this.sealT = this.t; }
    const head = seg(0.86, 1, k) * 40; this.shown.rows.forEach((s, i) => e.text(R.seal + i, s, a.mine ? 1 : i ? 0.5 : 0.33, (n) => Math.min(clamp(head - n), a.mine ? 1 : clamp((this.t - this.sealT) / 0.5 - n * 0.02 + 0.4))));
  }

  /** the plate under a point on the screen, or -1 */
  plateAt(e: Engine, px: number, py: number) {
    if (Math.abs(this.S - 1) > 0.2) return -1; const c = Math.cos(this.yaw), s = Math.sin(this.yaw), y0 = topOf(0) + this.lift(0), P = (x: number, y: number, z: number) => e.project(x * c + z * s, y0 + y, z * c - x * s);
    for (const co of [-1, 1]) { const l = this.hall.filter((p) => (p.n & 1 ? 1 : -1) === co).reverse(); for (let i = 0; i < l.length; i++) { const z = FRONT - SPACE * i, up = this.up[l[i].n] ?? 0, a = P(co * (AISLE + HALF) - HALF, 0.54 + up * 0.62, z), b = P(co * (AISLE + HALF) + HALF, 0, z), d = P(co * (AISLE + HALF) + HALF, 0.54 + up * 0.62, z), f = P(co * (AISLE + HALF) - HALF, 0, z); if (px > a[0] && px < b[0]) { const u = (px - a[0]) / (b[0] - a[0]); if (py > lerp(a[1], d[1], u) && py < lerp(f[1], b[1], u)) return l[i].n; } } } return -1;
  }
}

export class WayScene implements Scene {
  j = new Way(); private T = 0; name = ''; calm = false; onFrame?: (S: number) => void; private letters: string[] = []; private cut: number[] = []; private em = 0.33;
  /** draws into the 3D engine, or into the flat drawing that offers the same few things */
  put(e: Engine, dt: number) { const j = this.j; this.write(e, dt); j.update(e, dt, { nameRow: 6, nameEm: this.em, labels: -1, gain: 1, over: () => -1 }); }
  /** the console is the first thing you see here */
  prepare(e: Engine) { return e.parts.load('console', 40).catch((x) => console.warn(x)); }
  move(dt: number) { const j = this.j; j.phone = upright(); j.S = Math.abs(j.to - j.S) < 0.0004 ? j.to : damp(j.S, j.to, this.calm ? 60 : 11, dt); }
  update(e: Engine, _t: number, dt: number) {
    const U = e.U; this.T += dt; this.move(dt); U.time.value = this.T; U.coreYaw.value = this.j.yaw; U.cw.value = W / 144; U.blur.value = 2.2; U.fog.value = 0.02; U.light.value = Math.sin(this.T * 0.21) * 0.85; U.maskX.value.set(-3, -2, 0, 0); U.maskY.value.set(-3, -2, 0, 0); U.lens.value.w = 0;
    e.shot(this.j.shot(null as unknown as Shot, e.w, e.h)); this.put(e, dt); this.onFrame?.(this.j.S);
  }
  /** the name on the front, cut as you type */
  private write(e: Engine, dt: number) {
    const L = [...this.name], n = L.length; for (let i = 0; i < Math.max(n, this.letters.length); i++) { if (i < n) { if (this.letters[i] !== L[i]) { this.letters[i] = L[i]; this.cut[i] = 0.45; } this.cut[i] = Math.min(1, (this.cut[i] ?? 0.45) + dt / 0.13); } else this.cut[i] = Math.max(0, (this.cut[i] ?? 0) - dt / 0.12); }
    while (this.letters.length > n && this.cut[this.letters.length - 1] <= 0) { this.letters.pop(); this.cut.pop(); } const cur = this.letters.length <= n && this.j.S > 1.6 && Math.floor(this.T / 0.53) % 2 === 0;
    this.em = damp(this.em, nameEm(this.name), 16, dt); writeName(e, 6, this.letters.join('') + (cur ? '█' : ''), 1, (i) => (i === n && cur ? 1 : (this.cut[i] ?? 0)), this.em);
  }
}
/** where a point lands on a flat drawing. The same camera as the 3D engine */
export function flat(shot: Shot, w: number, h: number) { const K = h / 2 / Math.tan((26 * Math.PI) / 360), dist = K / shot.ppu, ce = Math.cos(shot.el), se = Math.sin(shot.el), sa = Math.sin(shot.az), ca = Math.cos(shot.az); return (x: number, y: number, z: number): [number, number, number] => { const a = x - shot.t[0] - sa * ce * dist, b = y - shot.t[1] - se * dist, c = z - shot.t[2] - ca * ce * dist, d = Math.max(0.05, -a * sa * ce - b * se - c * ca * ce); return [shot.cx * w + ((a * ca - c * sa) / d) * K, shot.cy * h - ((-a * sa * se + b * ce - c * ca * se) / d) * K, d]; }; }
