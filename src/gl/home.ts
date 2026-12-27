import { rest, type Engine, type Scene, type Shot } from './engine';
import { clamp, damp, drop, heavy, lerp, rng, seg, ss } from './ease';
import { CORE_H, D, GROUPS, LAYERS, W, core, coreShadow, layerH, layerY, nameEm, writeName } from './core';
import type { Journey, JourneyOpts } from './journey';

/** rows in the live text sheet */
export const ROW = { nameA: 0, nameB: 1, changed: 2, labels: 16, plates: 24 };
/** only real lines of a chain’s settings file */
const CHANGED: [number, string][] = [[34, 'name = "yours"'], [31, 'ticker = "YOURS"'], [27, 'message = "hello"'], [22, 'block_time = 1'], [17, 'free_actions = 40'], [11, 'apps = "crown, wall, names"'], [5, 'parent = null']];
const CH = new Map(CHANGED.map(([k], i) => [k, i]));
export const LOCK = (k: number) => (k >= 37 ? 2.1 : 1.6 + 0.4 * (k / 38));
export const OPEN_END = 3.6, YAW = -0.3;
/** how soft the first machine looks in the back: out of focus, but you still see what it is */ const BACK = 9.6, PALE = 0.42;
/** phones and upright tablets: the text stands above the Core. Same rule as in globals.css */
export const upright = () => (tall ??= innerWidth < 761 || (innerWidth < 1101 && innerHeight >= innerWidth));
// asking for the window size makes the browser lay out the page, so it is asked once per size, not in every frame
let tall: boolean | undefined; if (typeof window !== 'undefined') addEventListener('resize', () => { tall = undefined; }, { capture: true });

export class Home implements Scene {
  T = 0; done = false; skipping = 0; name = ''; focused = false; phone = false;
  px = -999; py = -999; over = false; reduced = false;
  private cut: number[] = []; private letters: string[] = []; private em = 0.33; private own = 0; private yaw = YAW; private tiltY = 0; private lensR = 0; private lx = 0; private ly = 0; burn = 0; pressT = 9;
  onTime?: (t: number) => void;
  // the visitor's chain, as plates
  plates: { n: number; born: number; bad: number; up?: number; lines: [string, number][] }[] = []; run = 0; running = false; beat = 1; brokenAt = -1; healAt = -9; breakAt = -9; private shift = 0; private leave = 0;
  addPlate(e: Engine, n: number, lines: [string, number][]) { this.plates.push({ n, born: this.T, bad: 0, lines }); if (this.plates.length > 22) this.plates.shift(); this.writePlate(e, n); const p = this.plates[this.plates.length - 2]; if (p) this.writePlate(e, p.n); }
  writePlate(e: Engine, n: number) { const p = this.plates.find((x) => x.n === n); if (!p) return; const newest = p === this.plates[this.plates.length - 1], r0 = ROW.plates + (n % 24) * 5; for (let i = 0; i < 5; i++) { const [t, l] = p.lines[i] ?? ['', 0]; e.text(r0 + i, t, newest ? 1 : l, 1); } }
  private drawPlates(e: Engine, core: [number, number, number], dt: number) {
    const s = Math.sin(YAW), c = Math.cos(YAW), P: [number, number, number] = this.phone ? [0.5, 0, 3.1] : [1.5, 0, 2.9], sp = this.phone ? 0.6 : 0.62, L = this.plates.length; if (!L) return;
    const dur = clamp(this.beat * 0.72, 0.16, 0.8), age = this.T - this.plates[L - 1].born, k = heavy(age / dur); this.shift = L - 1 + k;
    for (let i = 0; i < L; i++) {
      const p = this.plates[i], late = (p.n - this.brokenAt) * 0.085, bad = this.brokenAt >= 0 && p.n >= this.brokenAt ? heavy(seg(late, late + 0.32, this.T - this.breakAt)) : p.bad * (1 - heavy(seg(0, 0.4, this.T - this.healAt - (L - 1 - i) * 0.03))); if (this.brokenAt >= 0) p.bad = bad;
      const j = Math.max(0, this.shift - 1 - i), fresh = i === L - 1 ? k : 1, w = 0.86, h = 0.52 * (1 - this.leave) + 0.002, side = p.n % 2 ? 1 : -1, fog = ss(9, 21, j) * 0.9; if (this.leave > 0.98) continue;
      let x = 0, z = P[2] - c * sp * j, y = h, tilt = 0; x = P[0] - s * sp * j;
      if (fresh < 1) { const a = seg(0, 0.5, fresh), b = heavy(seg(0.32, 1, fresh)), out = D / 2 - 0.7 + a * 1.9; x = lerp(core[0] + 0.7 * c + out * s, x, b); z = lerp(core[2] - 0.7 * s + out * c, z, b); y = lerp(0.16, h, b); tilt = lerp(-Math.PI / 2, 0, b); }
      if (this.brokenAt - 1 === p.n || (p.up ?? 0) > 0.001) { const g = this.brokenAt - 1 === p.n ? heavy(seg(0, 0.4, this.T - this.breakAt)) : (p.up ?? 0) * (1 - heavy(seg(0, 0.4, this.T - this.healAt))); if (this.brokenAt - 1 === p.n) p.up = g; y += g * 1.12; }
      const wob = bad * (0.2 + ((p.n * 7) % 5) * 0.035); x += c * side * bad * 0.3; z -= s * side * bad * 0.3;
      e.push({ p: [x, y, z], h: [w, h, 0.026], yaw: YAW + side * wob * 0.9, roll: side * bad * 0.05, tilt, bevel: 0.007, mode: 2, row: ROW.plates + (p.n % 24) * 5, rows: 5, x0: 0.09, cw: 0.058, fog, gain: 1 });
      const up = 1 - Math.abs(tilt) / (Math.PI / 2); e.shadow(x, z, w, 0.03 + (1 - up) * h, YAW + side * wob * 0.9, 0.05, 0.55 * (1 - fog)); e.shadow(x + 0.12, z + 0.16, w, 0.1 + (1 - up) * h, YAW, 0.3, 0.3 * (1 - fog));
    } void dt;
  }
  /** the plate under a point on the screen, or -1 */
  pickPlate(e: Engine, px: number, py: number) { const s = Math.sin(YAW), c = Math.cos(YAW), P = this.phone ? [0.5, 0, 3.1] : [1.5, 0, 2.9], sp = this.phone ? 0.6 : 0.62; for (let j = 0; j < this.plates.length; j++) { const p = this.plates[this.plates.length - 1 - j], x = P[0] - s * sp * j, z = P[2] - c * sp * j, a = e.project(x - 0.86 * c, 1.04, z + 0.86 * s), b = e.project(x + 0.86 * c, 0, z - 0.86 * s); if (px > a[0] && px < b[0] && py > Math.min(a[1], b[1] - 40) && py < b[1]) return p.n; } return -1; }

  shotOut!: Shot; /** what comes after the hero when you scroll */ story: Journey; onStory?: (S: number) => void;

  constructor(e: Engine, opts: { skip?: boolean; phone?: boolean; reduced?: boolean; journey?: Journey } = {}) { this.story = opts.journey ?? { S: 0, to: 0, off: [0, 0], phone: false, mine: '', shot: (H) => H, update() {} }; if (!opts.journey) void import('./story').then((m) => { this.story = new m.Story(); }); // only the lab comes without one, so the page doesn’t load the old tour
    this.phone = !!opts.phone; this.reduced = !!opts.reduced; if (opts.skip || opts.reduced) { this.T = 99; this.done = true; }
    GROUPS.forEach((g, i) => e.text(ROW.labels + i, g, 0.5)); CHANGED.forEach(([, s], i) => e.text(ROW.changed + i, s, 1, 0));
    if (!this.done) this.work = this.city(e);
  }
  get steady() { return !this.done; }
  private lines?: Engine['stripMesh']; private work?: Generator<void>; private prep?: Promise<void>;
  /** builds the city in steps of a few milliseconds, then its shader. The clock starts after that */
  prepare(e: Engine) { return (this.prep ??= (async () => { if (!this.work) return; const step = () => { if (this.work?.next().done) this.work = undefined; return !!this.work; }; step(); const shader = e.stripsReady(); for (let t = performance.now(); step(); ) if (performance.now() - t > 4) { await rest(); t = performance.now(); } await shader; })()); }
  private quiet = 0; private way = (): JourneyOpts => ({ nameRow: ROW.nameB, nameEm: this.em, mint: this.own, labels: ROW.labels, gain: 1, over: (k) => { const i = CH.get(k); return i === undefined ? -1 : ROW.changed + i; } });
  /** the opening is over and nothing moves: what comes next makes its pictures and textures now, not when the scroll starts */
  private ahead(e: Engine) { const st = this.story; if (st.to || st.S || e.current !== this || e.frozen !== null) return; st.S = 0.01; st.update(e, 0, this.way()); st.S = 0; }
  skip() { if (!this.done && !this.skipping) this.skipping = 1; }

  private blocks: [number, number, number, number, number][] = [];
  /** solid walls of code, laid out like a city; every line also knows its exact place in the Core */
  private *city(e: Engine): Generator<void> {
    const R = rng(11), slots: number[][] = [], PI = (W / 144) * 2.4, cy = Math.cos(YAW), sy = Math.sin(YAW), rows = Math.floor(D / PI), LH = 0.0768, CW = LH / 2.4;
    for (let k = 0; k < LAYERS; k++) for (let r = -1; r < rows; r++) slots.push([k, r]);
    type L = { x: number; y: number; z: number; a: number; row: number; len: number }; const lines: L[] = [], want = e.weak ? 6500 : 17000, d = e.strips(want + 400), mesh = (this.lines = e.stripMesh!); let src = 0; yield; // room first, so the shader can be built while the city is laid out
    const cells: [number, number][] = []; for (let gx = -4; gx < 9; gx++) for (let gz = -13; gz < 4; gz++) cells.push([gx * 4.3 + 0.9 + (gz & 1) * 0.9, gz * 3.5]);
    cells.sort((a, b) => Math.hypot(a[0] - 3, a[1] + 2) - Math.hypot(b[0] - 3, b[1] + 2));
    for (const [cx, cz] of cells) {
      if (lines.length >= want) break; const w = 2.3 + R() * 1.1, dp = 1.2 + R() * 1.1, far = clamp(-cz / 30), h = 1.2 + R() * 2.2 + (R() < 0.3 ? R() * 3.6 : 0) + far * 2.6, x = cx + (R() - 0.5) * 0.7, z = cz + (R() - 0.5) * 0.7;
      if (z > 4.6 && x < 4) continue; this.blocks.push([x, z, w / 2, h, dp / 2]);
      const wall = (px: number, pz: number, a: number, ww: number) => { const n = Math.floor((h - 0.12) / LH), start = src, cols = Math.floor((ww - 0.16) / CW); src = (src + n) % (e.wallRows - 120); for (let i = 0; i < n; i++) { const row = start + i, len = Math.min(cols, e.wallLen[row]); if (len > 1) lines.push({ x: px, y: h - 0.08 - (i + 0.5) * LH, z: pz, a, row, len }); } };
      wall(x - w / 2 + 0.08, z + dp / 2 + 0.006, 0, w); wall(x - w / 2 - 0.006, z - dp / 2 + 0.08, -Math.PI / 2, dp); if (R() < 0.5) wall(x + w / 2 + 0.006, z + dp / 2 - 0.08, Math.PI / 2, dp); yield;
    }
    for (let i = lines.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [lines[i], lines[j]] = [lines[j], lines[i]]; } yield;
    for (let i = 0; i < lines.length; i++) {
      if (i % 500 === 499) yield; const o = i * 16, l = lines[i], [k, r] = slots[i % slots.length], first = i < slots.length, front = r < 0, z = front ? D / 2 : -D / 2 + (r + 0.5) * PI, end = LOCK(k) - 0.11, dur = 0.42 + R() * 0.22;
      d.set([l.x, l.y, l.z, l.a, z * sy, layerY(k) + (front ? 0 : layerH(k)) + 0.26, z * cy, front ? 1 : 0, l.row, ((front ? k * 51 : k * 51 + r) + e.packedRows * 4) % e.packedRows, l.len, k, Math.max(1.12, end - dur), 0, R(), first ? 1 : 0], o); d[o + 13] = end - d[o + 12];
    }
    e.filled(mesh, lines.length);
  }
  /** the moon stands behind the Core, up to the right, and rises a little while the Core comes to rest. up: 0 to 1 */
  private moon(e: Engine, sh: Shot, up: number) { /* on a phone the text needs that place */ if (this.phone) return; e.U.moon.value.set(sh.cx + 0.13, sh.cy - 0.3 + (1 - up) * 0.05, 0.165, up); }
  heroShot(e: Engine): Shot { return this.phone ? { t: [0, 0.9, 0], az: 0, el: 0.34, ppu: Math.min(e.w * 0.172, e.h * (e.w > 760 ? 0.1 : 0.122)), cx: 0.5, cy: e.w > 760 ? 0.79 : 0.765 } : { t: [0, 0.95, 0], az: 0, el: 0.33, ppu: Math.min(e.w * 0.0905, e.h * 0.172), cx: 0.735, cy: 0.585 }; }

  private typing(e: Engine, dt: number) {
    const L = [...this.name], n = L.length; for (let i = 0; i < Math.max(n, this.letters.length); i++) {
      if (i < n) { if (this.letters[i] !== L[i]) { this.letters[i] = L[i]; this.cut[i] = 0.45; } this.cut[i] = Math.min(1, (this.cut[i] ?? 0.45) + dt / 0.13); } else this.cut[i] = Math.max(0, (this.cut[i] ?? 0) - dt / 0.12);
    }
    while (this.letters.length > n && this.cut[this.letters.length - 1] <= 0) { this.letters.pop(); this.cut.pop(); }
    const show = this.T > 3.2, blink = show && Math.floor((this.T - 3.2) / 0.53) % 2 === 0, cur = this.letters.length <= n ? n : -1, s = this.letters.join('') + (cur >= 0 && blink ? '█' : '');
    this.em = damp(this.em, nameEm(this.name), 16, dt); this.own = damp(this.own, n ? 1 : 0, 9, dt); writeName(e, ROW.nameB, s, 1, (i) => (i === n && cur >= 0 ? 1 : (this.cut[i] ?? 0)), this.em);
  }

  update(e: Engine, _t: number, dt: number) {
    this.phone = upright(); while (this.work) if (this.work.next().done) this.work = undefined;
    if (this.skipping && !this.done) { this.T += dt * (this.T < 2.1 ? 4.5 : 2.6); } else this.T += dt;
    const T = this.T, U = e.U; if (this.lines) { if (T <= 2.2) this.lines.visible = true; else { if (e.stripMesh === this.lines) e.setStrips(undefined); this.lines = undefined; } } if (T > OPEN_END && !this.done) this.done = true; this.onTime?.(T);
    this.typing(e, dt); this.pressT += dt; this.burn = damp(this.burn, 0, 2.6, dt);
    U.time.value = T; U.coreYaw.value = YAW; U.cw.value = W / 144; U.blur.value = 2.2; U.fog.value = 0.02; U.light.value = T < 99 && T > 4 ? Math.sin((T - 4) * 0.21) * 0.85 * ss(4, 8, T) : T >= 99 ? Math.sin((T - 99) * 0.21) * 0.85 : 0;
    // camera: fly through the code, then settle in front of the Core
    const H = this.heroShot(e), c = heavy(seg(0.0, 2.15, T)), c0: Shot = this.phone ? { t: [2.2, 2.6, -1], az: -0.5, el: 0.42, ppu: H.ppu * 0.75, cx: 0.5, cy: 0.6 } : { t: [3.4, 3.0, -3.5], az: -0.62, el: 0.44, ppu: H.ppu * 0.82, cx: 0.66, cy: 0.47 };
    const m = (a: number, b: number, k = c) => lerp(a, b, k), sh: Shot = { t: [m(c0.t[0], H.t[0]), m(c0.t[1], H.t[1]), m(c0.t[2], H.t[2])], az: m(c0.az, H.az), el: m(c0.el, H.el), ppu: m(c0.ppu, H.ppu), cx: m(c0.cx, H.cx), cy: m(c0.cy, H.cy) };
    // heavy, damped turn toward the cursor
    const nx = this.over && this.done ? clamp((this.px / e.w - H.cx) * 2, -1, 1) : 0, ny = this.over && this.done ? clamp((this.py / e.h - H.cy) * 2, -1, 1) : 0; this.yaw = damp(this.yaw, YAW + nx * 0.085, 2.2, dt); this.tiltY = damp(this.tiltY, ny * 0.03, 2.2, dt); sh.el += this.tiltY;
    this.run = damp(this.run, this.running ? 1 : 0, 2.6, dt); const rn = this.run, cp0: [number, number, number] = this.phone ? [-0.35 * rn, 0, -2.6 * rn] : [-0.5 * rn, 0, -2.5 * rn]; if (this.phone) { sh.cy += 0.012 * rn; } else { sh.ppu *= 1 - 0.07 * rn; sh.cx += 0.004 * rn; sh.cy -= 0.02 * rn; }
    if (this.done && this.quiet >= 0 && (this.quiet += dt) > 0.6) { this.quiet = -1; const f = () => this.ahead(e); if (typeof requestIdleCallback === 'function') requestIdleCallback(f); else setTimeout(f); }
    // the scroll journey takes over from here
    const st = this.story; st.phone = this.phone; st.S = Math.abs(st.to - st.S) < 0.0004 ? st.to : damp(st.S, st.to, this.reduced ? 60 : 11, dt); this.onStory?.(st.S);
    if (st.S > 0.002 && this.done) {
      e.shot(st.shot(sh, e.w, e.h)); this.shotOut = sh; U.maskX.value.set(-3, -2, 0, 0); U.maskY.value.set(-3, -2, 0, 0); U.lens.value.w = this.lensR = 0;
      if (st.S < 0.4) { const g = ss(0, 0.4, st.S); e.distant(BACK, () => { core(e, { p: [(this.phone ? 0.9 : -0.55) + cp0[0], 0, -9.4 + cp0[2]], yaw: YAW, fog: lerp(this.phone ? lerp(PALE, 1, rn) : PALE, 1, g) }); }); this.leave = g; this.drawPlates(e, [cp0[0], 0, 0.35 + cp0[2]], dt); this.leave = 0; }
      const ox = 1 - ss(0, 0.5, st.S), mo = 1 - ss(0, 0.22, st.S); if (mo > 0) { U.pool.value.set(sh.cx, sh.cy + (this.phone ? 0.02 : 0.03), this.phone ? 0.62 : 0.36, mo); this.moon(e, sh, mo); } st.off = [cp0[0] * ox, (0.35 + cp0[2]) * ox]; st.update(e, dt, this.way()); return;
    }
    e.shot(sh); this.shotOut = sh;
    if (this.phone) { U.maskX.value.set(-3, -2, 9, 9); U.maskY.value.set(e.h * 0.44, e.h * 0.6, 0, 0); } else { U.maskX.value.set(e.w * 0.4, e.w * 0.56, 0, 0); U.maskY.value.set(-3, -2, 0, 0); }

    U.pool.value.set(sh.cx, sh.cy + (this.phone ? 0.02 : 0.03), this.phone ? 0.62 : 0.36, ss(1.9, 2.7, T)); this.moon(e, sh, heavy(seg(1.7, 3.3, T)));
    if (T < 1.75 && !this.done) for (const [x, z, w, h, dp] of this.blocks) { const g = 1 - heavy(seg(1.12 + (x + 20) * 0.004, 1.6, T)); if (g > 0.004) e.push({ p: [x, (h * g) / 2, z], h: [w, (h * g) / 2, dp], mode: 4, bevel: 0.01 }); }
    const f = T - 2.5, fk = f > 0, hw = W / 2, gap = 0.42 * heavy(seg(0.06, 0.42, f)), ext = (k: number) => heavy(seg(0.26 + (1 - k / 39) * 0.16, 0.62 + (1 - k / 39) * 0.16, f)), away = heavy(seg(0.24, 1.0, f));
    const relief = (k: number) => ss(LOCK(k) + 0.02, LOCK(k) + 0.42, T), press = this.pressT < 0.9 ? 0.05 * (heavy(seg(0, 0.09, this.pressT)) - heavy(seg(0.3, 0.9, this.pressT))) : 0;
    const lift = (k: number) => (T > 2.2 ? 0 : k >= 37 ? 1.05 * (1 - drop(seg(1.94, 2.1, T))) : 0.26 * (1 - drop(seg(LOCK(k) - 0.11, LOCK(k), T))));
    const cyc = T - 5.2, ci = Math.floor(cyc / 4.4), cp = cyc - ci * 4.4, sk = [35, 27, 18, 11, 4][((ci % 5) + 5) % 5], sl = cyc > 0 && !this.reduced ? 0.5 * (heavy(seg(0, 0.7, cp)) - heavy(seg(1.9, 2.6, cp))) : 0;
    if (T > LOCK(0) - 0.12) {
      const sB = ss(1.75, 2.3, T);
      if (!fk) { core(e, { p: [0, 0, 0], yaw: YAW, relief, lift, show: (k) => T > LOCK(k) - 0.115 || (k >= 37 && T > 1.94) }); coreShadow(e, 0, 0, YAW, sB); }
      else {
        const cy = Math.cos(YAW), sy = Math.sin(YAW), A: [number, number, number] = [lerp(-gap * cy, this.phone ? 0.9 : -0.55, away) + cp0[0], 0, lerp(gap * sy, -9.4, away) + cp0[2]], B: [number, number, number] = [lerp(gap * cy, 0, away) + cp0[0], 0, lerp(-gap * sy, 0.35, away) + cp0[2]];
        const sh2 = (q: number[], y: number, a: number, b: number, k: number) => { const mx = (a + b) / 2; coreShadow(e, q[0] + mx * Math.cos(y), q[2] - mx * Math.sin(y), y, k, 1, (b - a) / 2); }; const gone = this.phone ? rn : 0; if (gone < 0.98) e.distant(BACK * ss(0.55, 1.25, f), () => { core(e, { p: A, yaw: YAW, to: (k) => lerp(0, hw, ext(k)), fog: lerp(PALE * away, 1, gone) }); sh2(A, YAW, -hw, lerp(0, hw, ext(0)), (1 - 0.5 * away) * (1 - gone)); });
        const yB = T > OPEN_END ? this.yaw : YAW, open = seg(0.1, 0.7, f);
        core(e, { p: B, yaw: yB, from: (k) => lerp(0, -hw, ext(k)), nameRow: ROW.nameB, nameEm: this.em, mint: this.own, labels: sl > 0.01 ? ROW.labels : undefined, labelAt: sk, press, gain: 1 + this.burn * 0.8, slide: (k) => (k === sk ? sl : 0), lens: 1, over: (k) => { const i = CH.get(k); return i === undefined || f < 0.5 + i * 0.045 ? -1 : ROW.changed + i; } });
        CHANGED.forEach((_, i) => { const a = seg(0.5 + i * 0.045, 0.62 + i * 0.045, f); if (a < 1 || T < 3.4) e.text(ROW.changed + i, CHANGED[i][1], 1, a); }); void open;
        sh2(B, yB, lerp(0, -hw, ext(0)), hw, 1); this.drawPlates(e, B, dt);
        // the hair-thin line, exactly through the middle
        const ln = ss(0, 0.05, f) * (1 - ss(0.36, 0.52, f)); if (ln > 0.01) for (const s of [-1, 1]) { const q = s < 0 ? A : B, dz = D / 2 + 0.004; const bar = (z0: number, z1: number, y0: number, y1: number) => { const z = (z0 + z1) / 2; e.push({ p: [q[0] + z * sy, (y0 + y1) / 2, q[2] + z * cy], h: [0.005 + 0.004 * ln, Math.max(0.004, (y1 - y0) / 2), Math.max(0.004, (z1 - z0) / 2)], yaw: YAW, mint: ln, bevel: 0.0005 }); }; bar(dz + 0.008, dz + 0.016, 0, CORE_H + 0.006); bar(-D / 2, dz + 0.016, CORE_H, CORE_H + 0.007); }
      }
    }
    // the lens
    const on = this.done && this.over && this.hit(e) ? 1 : 0; this.lensR = damp(this.lensR, on, on ? 9 : 6, dt); if (on || this.lensR < 0.02) { this.lx = on ? (this.lensR < 0.05 ? this.px : damp(this.lx, this.px, 22, dt)) : this.lx; this.ly = on ? (this.lensR < 0.05 ? this.py : damp(this.ly, this.py, 22, dt)) : this.ly; }
    const o = e.project(cp0[0], 0.9, cp0[2]); U.lens.value.set(this.lx, this.ly, (this.phone ? 70 : 86) * (0.8 + 0.2 * this.lensR), this.lensR); U.lensO.value.set(o[0], o[1]);
  }
  private hit(e: Engine) { const q = this.run * (this.phone ? -0.35 : -0.5), v = this.run * (this.phone ? -2.6 : -2.5), a = e.project(q - W / 2, CORE_H, v + D / 2), b = e.project(q + W / 2 + 0.6, 0, v + D / 2), c = e.project(q, CORE_H, v - D / 2); return this.px > a[0] - 6 && this.px < b[0] + 30 && this.py > c[1] && this.py < b[1] + 8; }
}
