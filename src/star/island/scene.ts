import type { Engine, Scene, Shot } from '@/gl/engine'; import { clamp, damp, lerp, seg } from '@/gl/ease'; import { rgb, type Pal } from '../art';
import { drawIsland, groundOf, islandColors, type IslandColors } from './model'; import { isOpen, type IslandState } from './logic';
/** Where you look from. The same numbers move the 3D picture and the flat one. The island turns, the light stays. */
export type Layout = 'wide' | 'two' | 'tall'; const FOV = Math.tan((26 * Math.PI) / 360);
export type Fit = { yaw: number; x: number; z: number; w: number; d: number };
/** how much room the land takes when it is turned like this */
function extent(st: IslandState, yaw: number): Fit { const c = Math.cos(yaw), s = Math.sin(yaw), q = [9e9, -9e9, 9e9, -9e9]; for (const f of st.land.fields) if (isOpen(st, f)) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = f.x + (i * f.w) / 2, z = f.z + (j * f.d) / 2, X = x * c + z * s, Z = z * c - x * s; q[0] = Math.min(q[0], X); q[1] = Math.max(q[1], X); q[2] = Math.min(q[2], Z); q[3] = Math.max(q[3], Z); } const X = (q[0] + q[1]) / 2, Z = (q[2] + q[3]) / 2; return { yaw, x: X * c - Z * s, z: X * s + Z * c, w: q[1] - q[0], d: q[3] - q[2] }; }
/** the best turn for a room: the one where the land can be drawn biggest. Never straight, a corner always looks at you */
export function bestFit(st: IslandState, size: (f: Fit) => number): Fit { let best: Fit | null = null; for (let i = 0; i < 24; i++) { const y = (i * Math.PI) / 12 + 0.02, off = Math.abs(((y + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4); if (off < 0.38) continue; const f = extent(st, y); if (!best || size(f) > size(best) * 1.02) best = f; } return best!; }
export class Cam {
  yaw = 0.62; /** from the middle of the land */ x = 0; z = 0; zoom = 1; to = { yaw: 0.62, x: 0, z: 0, zoom: 1 }; layout: Layout = 'wide'; w = 1; h = 1; /** still turning after you let go */ spin = 0; held = false; calm = false; private fit: Fit = { yaw: 0.62, x: 0, z: 0, w: 14, d: 12 }; private now = { x: 0, z: 0, ppu: 0 }; private key = '';
  /** the free part of the window, where the island goes */
  private room() { const { w, h, layout } = this; return layout === 'wide' ? { x: w * 0.66, y: 18 + (h - 100) * 0.5, w: w * 0.62, h: h - 124 } : layout === 'two' ? h < 480 ? { x: w * 0.68, y: h * 0.54, w: w * 0.6, h: h - 24 } : { x: w * 0.54, y: 118 + (h - 270) * 0.5, w: w * 0.84, h: h - 270 } : { x: w * 0.5, y: 92 + (h - 236) * 0.5, w: w * 1.08, h: h - 250 }; }
  private get tilt() { return this.layout === 'tall' ? 0.98 : 0.8; }
  private ppu(f: Fit) { const q = this.room(); return Math.min(q.w / (f.w + 0.6), q.h / (f.d * Math.sin(this.tilt) + 1.1)); }
  /** turns the island so that it fills the window best */
  meet(st: IslandState) { const k = `${st.land.hash}${st.total}${this.layout}${Math.round(this.w / 60)}${Math.round(this.h / 60)}`; if (k === this.key) return; const first = !this.key || !this.key.includes(st.land.hash + st.total); this.key = k; const a = this.calm || !this.now.ppu; if (!first || a) { this.fit = bestFit(st, (f) => this.ppu(f)); if (this.to.zoom === 1) { this.to.yaw = this.fit.yaw; if (a) this.yaw = this.fit.yaw; } } else this.fit = extent(st, this.fit.yaw); }
  shot(): Shot { const q = this.room(), k = clamp((this.zoom - 1) / 1.6), ppu = Math.min(this.now.ppu * this.zoom, this.h / (2 * FOV * 9.4)), c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = this.now.x + this.x, z = this.now.z + this.z; return { t: [x * c + z * s, 0.35, z * c - x * s], az: 0, el: lerp(this.tilt, 0.7, k), ppu, cx: q.x / this.w, cy: q.y / this.h }; }
  /** one step of time. true while something still moves */
  step(dt: number) { const o = this.to, n = this.now, goal = { x: this.fit.x, z: this.fit.z, ppu: this.ppu(this.fit) }, snap = !n.ppu || this.calm; if (!this.held && Math.abs(this.spin) > 0.002) { o.yaw += this.spin * dt; this.spin *= Math.exp(-3.4 * dt); } else if (!this.held) this.spin = 0; const lim = Math.max(this.fit.w, this.fit.d) * 0.55, d = Math.hypot(o.x, o.z); if (d > lim) { o.x *= lim / d; o.z *= lim / d; } o.zoom = clamp(o.zoom, 0.8, 4); const f = this.held ? 26 : 5.5, was = [this.yaw, this.x, this.z, this.zoom, n.ppu, n.x, n.z]; if (snap) Object.assign(n, goal); else { n.x = damp(n.x, goal.x, 1.6, dt); n.z = damp(n.z, goal.z, 1.6, dt); n.ppu = damp(n.ppu, goal.ppu, 1.6, dt); } if (this.calm) Object.assign(this, o); else { this.yaw = damp(this.yaw, o.yaw, this.held ? 30 : 7, dt); this.x = damp(this.x, o.x, f, dt); this.z = damp(this.z, o.z, f, dt); this.zoom = damp(this.zoom, o.zoom, 8, dt); } return [this.yaw, this.x, this.z, this.zoom, n.ppu, n.x, n.z].some((v, i) => Math.abs(v - was[i]) > 1e-4); }
  /** moves the island under your finger, in pixels */
  pan(dx: number, dy: number) { const s = this.shot(), a = -dx / s.ppu, b = -dy / (s.ppu * Math.sin(s.el)), c = Math.cos(this.yaw), n = Math.sin(this.yaw); this.to.x += a * c - b * n; this.to.z += a * n + b * c; }
  /** glides to one field. The closer you are, the more it goes to the middle */
  look(x: number, z: number, zoom = this.to.zoom) { const k = 0.1 + 0.8 * clamp((zoom - 1) / 0.6); this.to.zoom = zoom; this.to.x = (x - this.fit.x) * k; this.to.z = (z - this.fit.z) * k; this.spin = 0; }
  home() { const y = this.fit.yaw; this.to = { yaw: y + Math.round((this.yaw - y) / (Math.PI * 2)) * Math.PI * 2, x: 0, z: 0, zoom: 1 }; this.spin = 0; }
  /** the point of the grid under a pixel, on the ground */
  under(px: number, py: number): [number, number] { const { o, d } = this.ray(px, py), t = (0.4 - o[1]) / d[1]; return [o[0] + d[0] * t, o[2] + d[2] * t]; }
  /** closer or farther, and the place under the pointer stays there */
  zoomAt(px: number, py: number, k: number) { const z0 = this.to.zoom, z1 = clamp(z0 * k, 0.8, 4), [X, Z] = this.under(px, py), m = 1 - z0 / z1; this.to.zoom = z1; this.to.x += (X - this.now.x - this.to.x) * m; this.to.z += (Z - this.now.z - this.to.z) * m; }
  get away() { return this.to.zoom > 1.05 || this.to.zoom < 0.95 || Math.hypot(this.to.x, this.to.z) > 2; }
  private basis() { const s = this.shot(), ce = Math.cos(s.el), se = Math.sin(s.el), K = this.h / 2 / FOV, dist = this.h / (2 * FOV * s.ppu); return { s, ce, se, K, eye: [s.t[0], s.t[1] + se * dist, s.t[2] + ce * dist] }; }
  /** a place on the island, as pixels in the window */
  spot(x: number, y: number, z: number): [number, number] { const { s, ce, se, K, eye } = this.basis(), c = Math.cos(this.yaw), n = Math.sin(this.yaw), X = x * c + z * n - eye[0], Y = y - eye[1], Z = z * c - x * n - eye[2], q = -Y * se - Z * ce; return [s.cx * this.w + (X / q) * K, s.cy * this.h - ((Y * ce - Z * se) / q) * K]; }
  /** a line from the eye through a pixel, in the grid of the island */
  ray(px: number, py: number) { const { s, ce, se, K, eye } = this.basis(), a = (px - s.cx * this.w) / K, b = (s.cy * this.h - py) / K, d = [a, -se + b * ce, -ce - b * se], c = Math.cos(this.yaw), n = Math.sin(this.yaw), turn = (v: number[]) => [v[0] * c - v[2] * n, v[1], v[0] * n + v[2] * c]; return { o: turn(eye), d: turn(d), ppu: s.ppu }; }
  /** the field under a pixel, or 0. Forgiving, because thumbs are big */
  pick(px: number, py: number, st: IslandState, slack = 22): number {
    const { o, d, ppu } = this.ray(px, py); let best = 0, near = 1e9; const hit = (x: number, z: number, hx: number, hz: number, y: number) => { let a = 0, b = 1e9; for (const [p, v, lo, hi] of [[o[0], d[0], x - hx, x + hx], [o[1], d[1], 0, y], [o[2], d[2], z - hz, z + hz]]) { if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return 1e9; continue; } const q = (lo - p) / v, r = (hi - p) / v; a = Math.max(a, Math.min(q, r)); b = Math.min(b, Math.max(q, r)); } return a <= b ? a : 1e9; };
    for (const f of st.land.fields) { if (f.ring > st.open || st.wet.has(f.id)) continue; const y = isOpen(st, f) ? groundOf(f) + 0.09 : 0.01, t = Math.min(hit(f.x, f.z, f.w / 2, f.d / 2, y), st.plots[f.id]?.b ? hit(f.x, f.z, 0.24, 0.24, y + 0.4) : 1e9); if (t < near) { near = t; best = f.id; } } if (best) return best;
    let m = slack / ppu; for (const f of st.land.fields) { if (!isOpen(st, f)) continue; const t = (groundOf(f) - o[1]) / d[1], x = o[0] + d[0] * t, z = o[2] + d[2] * t, q = Math.hypot(Math.max(0, Math.abs(x - f.x) - f.w / 2), Math.max(0, Math.abs(z - f.z) - f.d / 2)); if (q < m) { m = q; best = f.id; } } return best;
  }
}

/** the names of all parts that can move by themselves, with the seconds they take */
const parts = (s: IslandState) => { const m = new Map<string, number>(); for (let i = 0; i < s.open; i++) m.set('r' + i, 2.6); for (const p of s.plots) if (p) { m.set('f' + p.id, 0.8); if (p.b) m.set(`b${p.id}:${p.b.kind}${p.b.ready <= s.h ? p.b.size : '-'}`, 1.5); } for (const b of s.bridges) { m.set(`x${b.a}-${b.b}`, 1.1); if (b.done !== null) m.set(`x${b.b}-${b.a}`, 1.1); } return m; };
/** the island on its plate of water. New parts rise out of the metal, heavy and exact */
export class IslandScene implements Scene {
  bg: readonly [number, number, number]; state!: IslandState; me = ''; sel = 0; hot = 0; soon: number[] = []; calm = false;  /** called when something you did has landed */ onLand?: () => void;
  private c: IslandColors; private at = new Map<string, [now: number, takes: number]>(); private short = new Map<string, string>(); private lifts = new Map<number, number>(); private t = 0; private last: IslandState | null = null;
  constructor(pal: Pal, public cam: Cam) { this.bg = rgb(pal.deep); this.c = islandColors(pal); }
  private meet() { const s = this.state; if (s === this.last) return; const first = !this.last || this.calm; this.last = s; const p = parts(s); for (const k of [...this.at.keys()]) if (!p.has(k)) this.at.delete(k); for (const [k, takes] of p) if (!this.at.has(k)) this.at.set(k, [first ? 1 : 0, takes]); this.short.clear(); for (const k of p.keys()) this.short.set(k.split(':')[0], k); }
  prepare(e: Engine) { return e.parts.load('island', 72).catch((x) => console.warn(x)); }
  update(e: Engine, _t: number, dt: number) {
    if (!this.state) return; this.t += this.calm ? 0 : dt; this.meet(); const s = this.state; this.cam.w = e.w; this.cam.h = e.h; this.cam.calm = this.calm; this.cam.meet(s); this.cam.step(dt); for (const v of this.at.values()) if (v[0] < 1) v[0] = this.calm ? 1 : Math.min(1, v[0] + dt / v[1]);
    for (const id of new Set([...this.lifts.keys(), this.sel, this.hot, ...this.soon])) { if (!id) continue; const was = this.lifts.get(id) ?? 0, goal = this.soon.includes(id) ? 0.3 : id === this.sel ? 0.13 : id === this.hot ? 0.06 : 0, v = damp(was, goal, goal < was ? 13 : 9, dt); if (was > 0.2 && v <= 0.2 && goal < 0.2) this.onLand?.(); if (v < 0.002 && !goal) this.lifts.delete(id); else this.lifts.set(id, v); }
    e.U.cw.value = 0.0319; e.U.lens.value.w = 0; e.U.maskX.value.set(-3, -2, 0, 0); e.U.maskY.value.set(-3, -2, 0, 0); e.U.light.value = this.calm ? 0 : Math.sin(this.t * 0.17) * 0.5; const shot = this.cam.shot(); e.shot(shot);
    // a new rise of land comes up field by field, a finished building waits until its field stands
    const at = (k: string) => { const v = this.at.get(this.short.get(k) ?? k); return v ? v[0] : 1; }; drawIsland(e, { state: s, c: this.c, me: this.me, soon: this.soon, sel: this.sel, lift: (id) => this.lifts.get(id) ?? 0, at: (k) => (k[0] === 'b' ? seg(0.1, 1, at(k)) : at(k)), yaw: this.cam.yaw, t: this.t, base: 'table', max: 1000 });
  }
}
