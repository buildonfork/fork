import { COLOR } from './palette';
import type { Engine, Shot, Slab } from './engine';
import { clamp, damp, heavy, lerp, rng, seg, ss } from './ease';
import { CORE_H, D, LAYERS, W, core, coreShadow, layerH, layerY } from './core';
import { START, type Board } from '../lib/chess'; import type { Part } from './parts';

/** the scroll journey. S: 0 hero, 1 to 5 the floors, 6 the map */
export const SEP = 5.6, R = { hall: 144, wall: 258, code: 229, tag: 271, hash: 246, glyph: 247 };
export type Plate = { n: number; lines: [string, number][]; mine: boolean };
export type Tx = { lane: number; at: number; start: number; end: number; hot: boolean; q: number };
export type Mode = 'chess' | 'pixels' | 'poll';
export const smooth = (x: number) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
/** eases inside each transition, so every floor has an entrance, a hold and an exit */
export const settle = (S: number) => { const i = Math.floor(S); return i + smooth(S - i); };
export const topOf = (g: number) => (g === 4 ? CORE_H : layerY(g * 8 + 7) + layerH(g * 8 + 7));

export class Story {
  S = 0; to = 0; off: [number, number] = [0, 0]; yaw = -0.3; t = 0; phone = false;
  hall: (Plate & { born: number })[] = []; picked = -1; private pick = 0; private pickN = -1;
  txs: Tx[] = []; stats = { sent: 0, done: 0, waiting: 0, atOnce: 0 }; private lanes = new Array(8).fill(0); private hot = [0, 0, 0]; private R = rng(5); private nextIdle = 0;
  rules = { block_time: 1, free: 40 }; private was = { block_time: 1, free: 40 }; private pins = new Array(40).fill(0); ruleT = -9;
  app: { mode: Mode; t0: number } | null = null; board: Board = START.slice(); sel = -1; hints: number[] = []; last = [-1, -1]; pixels = new Array(144).fill(0); private pix = new Array(144).fill(0); votes = [3, 2]; private bars = [0, 0]; private run = 0; private asked = false; code: string[] = []; crown = 0;
  hash = ''; mine = ''; chains: { name: string; parent: string; block: number; lane: number; x: number }[] = []; private slide: Record<number, [number, number]> = {}; lockCue?: () => void; private closed = true;

  addHall(p: Plate) { this.hall.push({ ...p, born: this.t }); if (this.hall.length > 28) this.hall.shift(); }
  send(n: number) {
    const lane0 = this.lanes.map((l) => Math.max(l, this.t)), base = this.t + 0.25; for (let i = 0; i < n; i++) { const r = this.R(), h = r < 0.34 ? Math.floor(this.R() * 3) : -1, lane = lane0.indexOf(Math.min(...lane0)), free = Math.max(lane0[lane], base), start = h >= 0 ? Math.max(free, this.hot[h]) : free, end = start + 0.62; lane0[lane] = end; if (h >= 0) this.hot[h] = end; this.txs.push({ lane, at: this.t + i * 0.012, start, end, hot: start > free + 0.01, q: 0 }); } this.lanes = lane0; if (n > 5) this.stats = { ...this.stats, sent: this.stats.sent + n };
  }
  move(from: number, to: number) { this.slide[to] = [from, this.t]; this.last = [from, to]; }
  build(mode: Mode, code: string[]) { this.app = { mode, t0: this.t }; this.code = code; this.board = START.slice(); this.sel = -1; this.hints = []; this.last = [-1, -1]; this.pixels.fill(0); this.crown = 0; }

  shot(H: Shot, w: number, h: number): Shot {
    const S = settle(this.S), ph = this.phone, i = Math.min(5, Math.floor(this.S)), f = smooth(this.S - i), P = ph ? Math.min(w * 0.205, h * 0.15) : Math.min(w * 0.118, h * 0.235), cx = ph ? 0.5 : 0.715, cy = ph ? 0.74 : 0.6;
    const y = (n: number) => topOf(5 - n), a: Shot[] = [H,
      { t: [0, y(1) + 0.12, 0], az: 0.16, el: 0.46, ppu: P * (ph ? 1.04 : 0.94), cx: ph ? cx : cx + 0.035, cy },
      { t: [0, y(2), 0], az: -0.2, el: 0.66, ppu: P * (ph ? 1.02 : 0.97), cx: ph ? cx : cx + 0.015, cy: cy - 0.03 },
      { t: [0, y(3) + 0.5, -0.2], az: -0.24, el: 0.4, ppu: P * (ph ? 1 : 0.88), cx: ph ? cx : cx - 0.004, cy: cy - 0.03 },
      { t: [0, y(4) + 0.22, 0], az: 0.02, el: 0.62, ppu: P * (ph ? 1.06 : 0.95), cx: ph ? cx : cx + 0.025, cy: cy - 0.04 },
      { t: [0, y(5) - 1.7, 0], az: 0.22, el: 0.27, ppu: P * 0.74, cx, cy: cy - 0.07 },
      { t: ph ? [4, 0, -3.5] : [7, 0, -3], az: 0, el: 0.86, ppu: ph ? w * 0.03 : Math.min(w * 0.0235, h * 0.042), cx: ph ? 0.5 : 0.735, cy: ph ? 0.62 : 0.52 }];
    const p = a[i], q = a[i + 1], m = (u: number, v: number) => lerp(u, v, f); void S;
    let mid = 0; if (i === 5) mid = 0; const lp = (u: number, v: number) => Math.exp(lerp(Math.log(u), Math.log(v), f)); void mid;
    return { t: [m(p.t[0], q.t[0]), m(p.t[1], q.t[1]), m(p.t[2], q.t[2])], az: m(p.az, q.az), el: m(p.el, q.el), ppu: lp(p.ppu, q.ppu), cx: m(p.cx, q.cx), cy: m(p.cy, q.cy) };
  }
  /** how far each group has moved. The floor you are on stays still, the others slide away */
  lift(g: number) { const S = this.S, open = smooth(S) * (1 - smooth(seg(5.0, 5.5, S))), focus = 4 - clamp(settle(clamp(S, 1, 5)) - 1, 0, 4); return S <= 1 ? (g - 4) * SEP * open : (g - focus) * SEP * open; }

  update(e: Engine, dt: number, o: { nameRow: number; nameEm: number; labels: number; over: (k: number) => number; gain: number }) {
    this.t += dt; const S = this.S, yaw = this.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), t = this.t;
    if (S > 0.05 && !this.asked) { this.asked = true; void (e.parts as Partial<Engine['parts']>).load?.('console', 40)?.catch((x) => console.warn(x)); }
    const near = (n: number) => clamp(1 - Math.abs(settle(S) - n) / 0.995), up = this.lift.bind(this);
    if (S < 5.75 || S >= 5) core(e, { p: [this.off[0], 0, this.off[1]], yaw, nameRow: o.nameRow, nameEm: o.nameEm, over: o.over, gain: o.gain, lift: (k) => up(k >> 3), show: (k) => Math.abs(up(k >> 3)) < SEP * 0.97, haze: (k) => ss(1.9, 5.0, Math.abs(up(k >> 3))) });
    const ground = 1 - ss(0, 0.35, S) + ss(5.42, 5.52, S); if (ground > 0) coreShadow(e, this.off[0], this.off[1], yaw, Math.min(1, ground));
    if (S > 5.5 && !this.closed) { this.closed = true; this.lockCue?.(); } if (S < 5.4 && S > 1) this.closed = false;
    // place things on top of a group, in its own coordinates
    const on = (g: number) => { const y0 = topOf(g) + up(g); return { part: (name: string, x: number, y: number, z: number, q: Omit<Part, 'p'>) => e.part(name, { layer: 3, ...q, p: [x * cy + z * sy, y0 + y, z * cy - x * sy], yaw: yaw + (q.yaw ?? 0) }), put: (x: number, y: number, z: number, s: Omit<Slab, 'p'>) => e.push({ ...s, p: [x * cy + z * sy, y0 + y, z * cy - x * sy], yaw: yaw + (s.yaw ?? 0) }), sh: (x: number, z: number, hx: number, hz: number, b: number, k: number, a = 0) => e.shadow(x * cy + z * sy, z * cy - x * sy, hx, hz, yaw + a, b, k, y0 + 0.004) }; };
    if (near(1) > 0) this.ledger(e, on(4), near(1), dt); if (near(2) > 0) this.engine(on(3), t); if (near(3) > 0) this.wall(e, on(2), dt, near(3)); if (near(4) > 0) this.apps(e, on(1), dt); if (near(5) > 0) this.proof(e, on(0), near(5), up(0)); if (S > 5.3) this.map(e, smooth(seg(5.45, 5.95, S)));
  }

  private ledger(e: Engine, A: On, k: number, dt: number) {
    const col = (n: number) => (n & 1 ? 1 : -1), rise = heavy(k); this.pick = damp(this.pick, this.picked >= 0 ? 1 : 0, 7, dt); if (this.picked >= 0) this.pickN = this.picked;
    for (const c of [-1, 1]) { const l = this.hall.filter((p) => col(p.n) === c).reverse(); if (!l.length) continue; const a = heavy((this.t - l[0].born) / 0.6); l.forEach((p, i) => {
      const j = i + a - 1, z = 1.16 - 0.185 * Math.max(0, j), slot = this.hall.indexOf(p), row = R.hall + (p.n % 28) * 3; p.lines.forEach(([s, v], q) => e.text(row + q, s.slice(0, 26), v));
      const sel = p.n === this.pickN ? this.pick : 0, inn = i === 0 ? 1 - a : 0, h = 0.27, seq = clamp(rise * 1.7 - slot * 0.024), y = h * (2 * heavy(seq) - 1) + sel * 0.5, x = c * (0.97 + inn * 2.2), zz = z + sel * 0.16; if (z < -1.33 || seq <= 0) return;
      A.put(x, y, zz, { h: [0.86, h, 0.02], bevel: 0.006, mode: 2, row, rows: 3, x0: 0.06, cw: 0.062, tilt: -0.1 * sel }); A.sh(x, zz, 0.86, 0.02, 0.06, 0.5 * heavy(seq)); }); }
  }
  private engine(A: On, t: number) {
    const L = 8, gz = (l: number) => (l - 3.5) * 0.36, x0 = -2.05, gate = -0.55, x1 = 2.05;
    for (let l = 0; l <= L; l++) A.put(0, 0.028, (l - 4) * 0.36, { h: [2.1, 0.028, 0.115], bevel: 0.008 }); A.put(gate, 0.075, 0, { h: [0.035, 0.012, 1.56], bevel: 0.004 }); for (const z of [-1.5, 1.5]) A.put(gate, 0.05, z, { h: [0.06, 0.05, 0.05], bevel: 0.01 });
    if (t > this.nextIdle && this.txs.length < 5) { this.send(2); this.nextIdle = t + 1.1; }
    let wait = 0, now = 0; const queue = new Array(L).fill(0); this.txs = this.txs.filter((x) => { if (t > x.end + 0.5) { this.stats.done++; return false; } return true; });
    for (const x of this.txs) { if (t < x.at) continue; let px: number, len = 0.13, w = 0.95; if (t < x.start) { const q = queue[x.lane]++; const target = gate - 0.14 - q * 0.2; x.q = target; px = lerp(x0 - 0.5, target, heavy((t - x.at) / 0.35)); if (px < x0) continue; if (x.hot) { wait++; w = 0.42; } len = 0.07; } else { const u = (t - x.start) / (x.end - x.start); if (u < 1) now++; px = lerp(gate - 0.14, x1 + 0.4, u * u * (2 - u)); len = 0.07 + 0.2 * Math.sin(Math.min(1, u) * Math.PI); if (px > x1) continue; } A.put(px, 0.022, gz(x.lane), { h: [len, 0.012, 0.024], white: w, bevel: 0.004 }); }
    this.stats.waiting = wait; this.stats.atOnce = now;
  }
  protected wall(e: Engine, A: On, dt: number, k: number) {
    const r = this.rules, w = this.was, lines: [string, number, boolean][] = [['# the settings of this chain', 0.33, false]]; const line = (key: string, a: string | number, b: string | number, d = 0.5) => { if (a === b) lines.push([`${key} = ${b}`, d, false]); else { lines.push([`${key} = ${a}`, 0.33, true]); lines.push([`${key} = ${b}`, 1, false]); } };
    lines.push([`name = "${this.mine || 'your-chain'}"`, this.mine ? 1 : 0.5, false]); line('block_time', w.block_time.toFixed(1), r.block_time.toFixed(1)); line('free_actions', w.free, r.free); lines.push(['apps = "crown, wall, names"', 0.5, false]);
    for (let i = 0; i < 11; i++) { const [s, l, x] = lines[i] ?? ['', 0, false]; e.text(R.wall + i, s, l, clamp((this.t - this.ruleT) / 0.25 + (l === 1 ? 0 : 1)), x); }
    const ry = heavy(k), R0 = R.tag, P = (e.parts as { ok?: Set<string> }).ok?.has('console') ? A.part : undefined;
    // three small plates say what you see. What you changed is lit
    const words: [string, boolean][] = [[`${r.free} free actions a day`, r.free !== w.free], ['3 apps from block 1', false], [`a new block every ${r.block_time === 1 ? 'second' : `${r.block_time} seconds`}`, r.block_time !== w.block_time]], CW = 0.049;
    const tag = (i: number, x: number, z: number, mid = false) => { const [t, on] = words[i], hx = (t.length * CW) / 2 + 0.05; e.text(R0 + i, t, on ? 1 : 0.5); A.put(mid ? x : x + hx, 0.009, z, { h: [hx, 0.009, 0.07], mode: 3, row: R0 + i, rows: 1, x0: 0.05, cw: CW, bevel: 0.004, r: 0.02, layer: 2 }); A.sh(mid ? x : x + hx, z, hx, 0.07, 0.03, 0.5); };
    this.run += dt / r.block_time;
    if (P) {
      // the screen folds open around its lower edge, heavy and slow, like the lid of a good laptop
      const a = lerp(1.44, -0.15, ry), ca = Math.cos(a), sa = Math.sin(a), hy = 0.09, hz = -0.74, yl = 1.05, zl = 0.018; P('stand', 0, 0, hz, {}); P('screen', 0, hy, hz, { tilt: a }); A.put(0, hy + yl * ca - zl * sa, hz + yl * sa + zl * ca, { h: [1.9, 0.912, 0.014], tilt: a, mode: 2, row: R.wall, rows: 11, x0: 0.14, cw: 0.0755, bevel: 0.002, relief: 1 });
      A.sh(0, hz, 1.72, 0.17, 0.05, 0.6); A.sh(0.12, hz - 0.12, 1.95, 0.3, 0.42, 0.42 * ry); A.sh(0, hz + 0.95, 1.95, 0.9, 0.3, 0.6 * (1 - ry));
      const bx = -0.62, bz = 0.31; P('bed', bx, 0, bz, {}); A.sh(bx, bz, 1.28, 0.205, 0.05, 0.62);
      for (let i = 0; i < 40; i++) { const p = (this.pins[i] = damp(this.pins[i], i < r.free ? 1 : 0, 9 - (i % 10) * 0.35, dt)), mine = i >= w.free ? p : 0, g = lerp(0.13, 0.8, p); P('key', bx + ((i % 20) - 9.5) * 0.123, lerp(0.03, 0.078, p), bz + (Math.floor(i / 20) - 0.5) * 0.15, { a: [lerp(g * 0.92, COLOR.moon[0], mine), lerp(g * 0.905, COLOR.moon[1], mine), lerp(g * 0.86, COLOR.moon[2], mine)] }); }
      const dx = 1.42; P('cup', dx, 0, bz, {}); P('dial', dx, 0, bz, {}); for (const q of [0, 0.79]) A.sh(dx + 0.02, bz + 0.02, 0.29, 0.29, 0.13, 0.4, q);
      // the carriage runs from one end to the other, at the same speed all the time. Each time it arrives, a block is made
      const u = this.run % 2, x = lerp(-1.86, 1.86, u < 1 ? u : 2 - u), rz = 1.2; P('rail', 0, 0, rz, {}); P('car', x, 0, rz, { mint: r.block_time !== w.block_time ? 1 : 0 }); A.sh(0, rz, 2.02, 0.085, 0.045, 0.6); A.sh(x + 0.03, rz + 0.03, 0.09, 0.13, 0.09, 0.5);
      tag(0, bx - 1.28, 0.67); tag(1, dx, 0.83, true); tag(2, -2.02, 1.42); return;
    }
    const H = 1.02; A.put(0, H * (2 * ry - 1), -0.62, { h: [1.95, H, 0.09], mode: 2, row: R.wall, rows: 11, x0: 0.15, cw: 0.0765, bevel: 0.012, relief: 1 }); A.sh(0, -0.62, 1.95, 0.09, 0.1, 0.6 * ry); A.sh(0.15, -0.35, 1.9, 0.3, 0.5, 0.35 * ry); tag(0, -1.9, 0.7); tag(2, -1.95, 1.22);
    // free actions: one pin each. block_time: the beat of the bar
    for (let i = 0; i < 40; i++) { this.pins[i] = damp(this.pins[i], i < r.free ? 1 : 0, 9 - (i % 10) * 0.35, dt); const h = 0.012 + 0.085 * this.pins[i], x = -1.82 + (i % 20) * 0.123, z = 0.34 + Math.floor(i / 20) * 0.16; A.put(x, h, z, { h: [0.036, h, 0.036], bevel: 0.006, white: 0.75 * this.pins[i] * (i >= w.free ? 0 : 1), mint: i >= w.free ? this.pins[i] : 0 }); }
    for (const s of [-1, 1]) A.put(1.42 + s * 0.46, 0.12, 0.42, { h: [0.3, 0.12, 0.03], bevel: 0.008 });
    const beat = (this.t % r.block_time) / r.block_time; A.put(-1.95 + 3.9 * beat, 0.03, 0.98, { h: [0.05, 0.03, 0.11], white: 0.95, bevel: 0.005 }); A.put(0, 0.012, 0.98, { h: [2.02, 0.012, 0.02], bevel: 0.004 });
  }
  /** centre of a square of the board or pixel wall, in floor coordinates */
  cell(i: number): [number, number] { if (this.app?.mode === 'chess') return [0.95 + ((i & 7) - 3.5) * 0.292, 0.1 + ((i >> 3) - 3.5) * 0.292]; return [0.95 + ((i % 12) - 5.5) * 0.194, 0.1 + (Math.floor(i / 12) - 5.5) * 0.194]; }
  private men = false;
  private apps(e: Engine, A: On, dt: number) {
    const a = this.app, u = a ? this.t - a.t0 : 0, up = a ? heavy(seg(0, 0.5, u)) : 0; const lines = a ? this.code : ['# type an app, get an app', '', '> waiting for a wish'];
    const chars = a ? u * 330 : 999; let used = 0; for (let i = 0; i < 15; i++) { const s = lines[i] ?? '', c = clamp(chars - used, 0, s.length); used += s.length; e.text(R.code + i, s.slice(0, Math.floor(c)), 0.5); } void up;
    const sy = Math.sin(0.32), cy = Math.cos(0.32), v = this.phone ? 0.84 : 1, page = A.part('page', -1.32 + sy * 0.05, 0.92 * v, -0.35 + cy * 0.05, { yaw: 0.32, s: v }); A.put(-1.32 + (page ? sy * 0.03 : 0), page ? 0.92 * v : 0.78, -0.35 + (page ? cy * 0.03 : 0), { h: [0.98 * v, 0.78 * v, page ? 0.02 : 0.05], yaw: 0.32, mode: 2, row: R.code, rows: 15, x0: 0.09 * v, cw: 0.0415 * v, bevel: page ? 0.002 : 0.01 }); A.sh(-1.32, -0.35, 0.98, 0.05, 0.09, 0.55, 0.32); A.sh(-1.2, -0.1, 0.95, 0.25, 0.45, 0.3, 0.32);
    if (!a) return; const r = (i: number) => heavy(seg(1.9 + i * 0.012, 2.6 + i * 0.012, u)); if (u < 1.9) return;
    if (a.mode === 'chess') { /* the turned men of The Arena, in black and bare metal. Until they are here, flat ones stand in */ if (!this.men) { this.men = true; void e.parts.load('chess', 18).catch((x) => console.warn(x)); } const turned = e.parts.has('pawn'); e.text(R.glyph, '♚', 0.5); ['♚', '♛', '♜', '♝', '♞', '♟'].forEach((g, i) => e.text(R.glyph + 1 + i, g, 0.33)); for (let i = 0; i < 64; i++) { const [x, z] = this.cell(i), k = r((i & 7) + (i >> 3)), lightSq = ((i & 7) + (i >> 3)) % 2 === 0, h = 0.05 * k, hint = this.hints.includes(i), mine = i === this.sel || this.last[1] === i; A.put(x, h - 0.05 * (1 - k), z, { h: [0.143, 0.05, 0.143], bevel: 0.005, white: lightSq ? 0.36 : 0.04, mint: hint ? 0.85 : mine && i === this.sel ? 0.5 : 0 });
        const p = this.board[i]; if (!p) continue; const sl = this.slide[i], m = sl ? heavy((this.t - sl[1]) / 0.42) : 1, [fx, fz] = sl ? this.cell(sl[0]) : [x, z], kp = heavy(seg(2.5 + i * 0.012, 3.0 + i * 0.012, u)); if (kp <= 0) continue; const w = p === p.toUpperCase(), px = lerp(fx, x, m), pz = lerp(fz, z, m), lift = (i === this.sel ? 0.05 : 0) + (sl && m < 1 ? 0.02 : 0), y = 0.1 + 0.045 * kp + lift; if (turned && A.part(MEN['pnbrqk'.indexOf(p.toLowerCase())], px, 0.1 + lift, pz, { s: 0.33 * kp, yaw: w ? 0 : Math.PI, a: w ? LIGHT_MAN : DARK_MAN, b: w ? DARK_MAN : LIGHT_MAN })) { A.sh(px, pz, 0.075, 0.075, 0.05, 0.4 * kp); continue; } A.put(px, y, pz, { h: [0.108, 0.045 * kp, 0.108], bevel: 0.014, mode: 3, row: R.glyph + 1 + 'kqrbnp'.indexOf(p.toLowerCase()), rows: 1, x0: 0.013, cw: 0.19, white: w ? 1 : 0 }); }
      this.crown = damp(this.crown, this.crown > 0 ? 1 : 0, 3, dt); A.sh(0.95, 0.1, 1.19, 1.19, 0.1, 0.5);
    } else if (a.mode === 'pixels') { for (let i = 0; i < 144; i++) { this.pix[i] = damp(this.pix[i], this.pixels[i], 11, dt); const [x, z] = this.cell(i), k = r((i % 12) * 0.7 + Math.floor(i / 12) * 0.7), h = 0.03 + 0.09 * this.pix[i]; A.put(x, h * k, z, { h: [0.09, h * k + 0.001, 0.09], bevel: 0.005, mint: this.pixels[i] === 1 ? this.pix[i] : 0, white: this.pixels[i] > 1 ? this.pix[i] * 0.8 : 0.05 }); } A.sh(0.95, 0.1, 1.17, 1.17, 0.1, 0.5); }
    else { e.text(R.glyph, `tea    ${this.votes[0]}`, 0.5); e.text(R.glyph + 1, `coffee ${this.votes[1]}`, 0.5); for (const q of [0, 1]) { this.bars[1 - 0] = this.bars[1]; const k = r(q * 10), h = (0.16 + this.votes[q] * 0.085) * k; A.put(0.45 + q * 1.0, h, 0, { h: [0.42, h, 0.42], bevel: 0.012, mode: 2, row: R.glyph + q, rows: 1, x0: 0.07, cw: 0.074 }); A.sh(0.45 + q * 1.0, 0, 0.42, 0.42, 0.1, 0.55 * k); } }
  }
  private proof(e: Engine, A: On, k: number, off: number) {
    const kk = heavy(k * 1.15), t = this.t, lines = 18; for (let i = 0; i < lines; i++) { const z = lerp(-1.5, 1.5, i / (lines - 1)), len = 2.15; A.put(-2.2 + (len * kk) / 2, 0.006, z, { h: [(len * kk) / 2, 0.006, 0.007], white: 0.75, bevel: 0.002 }); const n = 7; for (let j = 0; j < n; j++) { const a = j / n, b = (j + 1) / n, f = (q: number) => z * (1 - smooth(q)); const x = lerp(-0.05, 1.5, (a + b) / 2), dz = f(b) - f(a), dx = 1.55 / n, l = Math.hypot(dx, dz); if (kk * 1.2 > 0.5 + a * 0.5) A.put(x, 0.006, (f(a) + f(b)) / 2, { h: [l / 2 + 0.004, 0.006, 0.007], yaw: Math.atan2(-dz, dx), white: 0.75, bevel: 0.002 }); } const u = (t * 0.45 + i * 0.37) % 1; if (kk > 0.95) A.put(u < 0.58 ? lerp(-2.2, -0.05, u / 0.58) : lerp(-0.05, 1.5, (u - 0.58) / 0.42), 0.014, u < 0.58 ? z : z * (1 - smooth((u - 0.58) / 0.42)), { h: [0.045, 0.01, 0.013], white: 1, bevel: 0.003 }); }
    A.put(1.92, 0.006, 0, { h: [0.42 * kk, 0.006, 0.02], white: 0.95, bevel: 0.002 }); const c = Math.cos(this.yaw), s = Math.sin(this.yaw), y0 = topOf(0) + off, X = 2.34; const drop = 4.35 * heavy(seg(0.35, 1, k)); e.push({ p: [X * c, y0 - drop / 2, -X * s], h: [0.02, drop / 2, 0.02], yaw: this.yaw, white: 0.95, bevel: 0.002 });
    // the much larger structure below
    const gy = y0 - 4.35 - CORE_H * 4.2; core(e, { p: [2.2, gy, -3.4], yaw: this.yaw, s: 4.2, seed: 90, show: (q) => q > 29 }); e.text(R.hash, this.hash ? `hash ${this.hash.slice(0, 22)}` : 'hash', this.mine ? 1 : 0.5, clamp((k - 0.7) / 0.25)); const lid = y0 - 4.35; e.push({ p: [X * c - 2.5, lid + 0.03, -X * s + 1.0], h: [2.5, 0.03, 0.34], yaw: this.yaw, mode: 3, row: R.hash, rows: 1, x0: 0.13, cw: 0.185, bevel: 0.01 }); e.shadow(X * c - 2.5, -X * s + 1.0, 2.5, 0.34, this.yaw, 0.14, 0.5, lid + 0.004); const u = (t * 0.6) % 1; if (k > 0.97) e.push({ p: [X * c, y0 - drop * u, -X * s], h: [0.036, 0.13, 0.036], yaw: this.yaw, white: 1, bevel: 0.004 });
  }
  protected map(e: Engine, k: number) {
    if (k <= 0) return; const lz = (l: number) => (l === 0 ? 5.6 : l < 0 ? 5.6 - l * 5 : -0.4 - l * 5), c = Math.cos(0), xw = (x: number) => x; void c; const bar = (x0: number, z0: number, x1: number, z1: number, mint: number, th = 0.07, y = 0.02) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.02) return; e.push({ p: [(x0 + x1) / 2, y, (z0 + z1) / 2], h: [l / 2 + Math.min(th * 0.35, l * 0.3), 0.02, th], yaw: Math.atan2(-dz, dx), relief: 0, mint, bevel: 0.002 }); }; const N = this.phone ? 18 : 28;
    this.chains.forEach((q, i) => { const a = heavy(seg(0.1 + i * 0.045, 0.55 + i * 0.045, k)), z = lz(q.lane), p = this.chains.find((v) => v.name === q.parent), s = 0.62 * heavy(seg(0.2 + i * 0.045, 0.6 + i * 0.045, k)); const endX = 34; if (a <= 0) return; if (p) { const pz = lz(p.lane), bx = xw(q.block), d = Math.abs(z - pz) * 0.5; const n = N; let ox = bx, oz = pz; for (let j = 1; j <= n; j++) { const u = (j / n) * a, nx = bx + d * u, nz = lerp(pz, z, smooth(u)); bar(ox, oz, nx, nz, 0); ox = nx; oz = nz; } bar(bx + d, z, lerp(bx + d, endX, a), z, 0); } else bar(-40, z, lerp(-40, endX, a), z, 0, 0.1);
      const row = R.hall + i; e.text(row, q.name.slice(0, 12), 0.5); if (s > 0.03) this.mini(e, q.x, z, s, row, 0); });
    { const a = heavy(seg(0, 0.45, k)), m = this.mine ? 1 : 0; let ox = -9, oz = 5.6; for (let j = 1; j <= N; j++) { const u = (j / N) * a, nx = -9 + 4 * u, nz = lerp(5.6, 0, smooth(u)); bar(ox, oz, nx, nz, 0, lerp(0.095, 0.17, smooth(Math.min(1, (j / N) * 2.2)))); if (m) bar(ox, oz, nx, nz, 1, 0.055, 0.05); ox = nx; oz = nz; } bar(-5, 0, lerp(-5, 34, a), 0, 0, 0.17); if (m) bar(-5, 0, lerp(-5, 34, a), 0, 1, 0.055, 0.05); }
  }
  /** a Core seen from far away: five plates are enough */
  private mini(e: Engine, x: number, z: number, s: number, row: number, mint: number) { const y = this.yaw, H = CORE_H * s; for (let g = 0; g < 5; g++) { const b = g === 2, u = (H * 0.92) / 7, h = b ? u * 1.5 : u / 2 + 0.0001, yy = [0.5, 1.5, 3.5, 5.5, 6.5][g] * u; e.push({ p: [x, yy, z], h: [(W / 2) * s, h * 0.93, (D / 2) * s], yaw: y, bevel: 0.03 * s, mode: b ? 2 : 0, row, rows: 1, x0: 0.28 * s, cw: 0.42 * s, mint: 0, gain: 1 + mint * 0 }); } if (!e.part('lid', { p: [x, H * 0.92, z], yaw: y, s, sy: 1.5 })) e.push({ p: [x, H * 0.96, z], h: [(W / 2 - 0.34) * s, H * 0.035, (D / 2 - 0.34) * s], yaw: y, bevel: 0.02 * s }); coreShadow(e, x, z, y, 0.9, s); }

  /** which thing on the active floor is under the pointer */
  hit(e: Engine, px: number, py: number): { kind: 'plate' | 'cell' | 'bar'; i: number } | null {
    const S = this.S, c = Math.cos(this.yaw), s = Math.sin(this.yaw), W2 = (g: number, x: number, y: number, z: number) => e.project(x * c + z * s, topOf(g) + this.lift(g) + y, z * c - x * s);
    if (Math.abs(S - 1) < 0.2) { for (const co of [-1, 1]) { const l = this.hall.filter((p) => (p.n & 1 ? 1 : -1) === co).reverse(); for (let i = 0; i < l.length; i++) { const z = 1.16 - 0.185 * i, a = W2(4, co * 0.97 - 0.86, 0.54, z), b = W2(4, co * 0.97 + 0.86, 0, z), t = W2(4, co * 0.97 + 0.86, 0.54, z); if (px > a[0] && px < b[0] && py > Math.min(a[1], t[1]) && py < Math.max(b[1], a[1])) return { kind: 'plate', i: l[i].n }; } } return null; }
    if (Math.abs(S - 4) < 0.2 && this.app && this.t - this.app.t0 > 2.6) { if (this.app.mode === 'poll') { for (const q of [0, 1]) { const a = W2(1, 0.03 + q, 1.1, 0.42), b = W2(1, 0.87 + q, 0, 0.42); if (px > a[0] - 8 && px < b[0] + 8 && py > a[1] - 30 && py < b[1] + 14) return { kind: 'bar', i: q }; } return null; } const n = this.app.mode === 'chess' ? 64 : 144; let best = -1, bd = 1e9; for (let i = 0; i < n; i++) { const [x, z] = this.cell(i), a = W2(1, x, 0.11, z), d = Math.hypot(px - a[0], (py - a[1]) * 1.35); if (d < bd) { bd = d; best = i; } } return bd < e.w * (this.phone ? 0.045 : 0.022) ? { kind: 'cell', i: best } : null; }
    return null;
  }
}
/** places things on top of a group */
const MEN = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'], LIGHT_MAN = [0.9, 0.885, 0.84] as const, DARK_MAN = [0.052, 0.051, 0.047] as const;
export type On = { part: (name: string, x: number, y: number, z: number, q: Omit<Part, 'p'>) => boolean; put: (x: number, y: number, z: number, s: Omit<Slab, 'p'>) => void; sh: (x: number, z: number, hx: number, hz: number, b: number, k: number, a?: number) => void };
void LAYERS;
