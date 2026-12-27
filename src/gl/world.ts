import { SLUG } from '@/lib/brand'; import { chain, height, type Tx } from '@/lib/sample'; import { artOf, blend, palOf, rgb } from '@/star/art'; import { crown, crownColors, crownName, crownShadow } from '@/star/crown/model'; import { history } from '@/star/history';
import { clamp, damp, heavy, lerp, seg, ss } from './ease'; import type { Engine, Shot } from './engine'; import { splitAt, type Journey, type JourneyOpts } from './journey'; import { CORE_H, D, W, core, coreShadow, layerH, layerY, nameEm, writeName } from './core';
import { tileAt, wallObject, type Raised } from './world-parts'; import { fitPlate, islandObject, islandSpot } from '@/star/island/model'; import { islandState, type Ev, type IslandState } from '@/star/island/logic'; import { wallSheet } from '@/star/wall/model';
/** “A coin with a chart. A coin with a world.” S 0 is the hero. Until S 1 the Core opens like a machine with two drawers: The Island comes out in front, The Wall at the back, The Crown stands on the block between them. Until S 2 the layers slide apart sideways and fill the screen. */
export type Tag = { id: string; /** canvas pixels: the label stands centered above this point. There is room for 180 by 34 pixels, never over another label */ x: number; y: number; who: string; say: string; /** 0 to 1 */ a: number; /** it stands below its thing, so it covers nothing of it */ low?: boolean };

type V = [number, number, number];
/** how far every part has moved, in the directions of the Core: right, up, toward you. And where the camera stands */
type Pose = { gap: number; drawer: V; head: V; lid: V; crown: V; wall: V; island: V; cam: { t: V; az: number; el: number; wide: number; tall: number; cy: number } };
const DESK: [Pose, Pose] = [
  { gap: 0.05, drawer: [0, 0, 2.75], head: [0, 0, 0], lid: [0.1, 0, -2.45], crown: [-0.85, 0.55, 0.92], wall: [0.3, 0.95, 0.98], island: [0, 0.25, 1], cam: { t: [-0.5, 1.75, 0], az: -0.06, el: 0.37, wide: 8, tall: 9, cy: 0.545 } },
  { gap: 0.09, drawer: [-3.5, 0, 2.2], head: [0, 0, 0], lid: [3.35, 0, -1.5], crown: [-0.4, 0.25, 1.06], wall: [0.1, 0.4, 1.1], island: [-0.08, 0.12, 1.03], cam: { t: [-0.62, 1.7, 0], az: -0.04, el: 0.36, wide: 14.1, tall: 7.4, cy: 0.59 } },
];
const TALL: [Pose, Pose] = [
  { gap: 0.05, drawer: [0, 0, 2.8], head: [0, 0, 0], lid: [0.1, 0, -2.4], crown: [-0.85, 0.55, 0.92], wall: [0.3, 1.05, 0.9], island: [0, 0.25, 1], cam: { t: [-0.42, 1.6, 0.2], az: -0.1, el: 0.37, wide: 7, tall: 7.8, cy: 0.53 } },
  { gap: 0.26, drawer: [0, 0, 3], head: [0, 0.3, 0], lid: [0.15, 0.75, -2.6], crown: [-0.55, 0.45, 1.12], wall: [0.15, 0.95, 1.08], island: [0, 0.2, 1.02], cam: { t: [-0.4, 2.2, 0.3], az: -0.12, el: 0.44, wide: 6.8, tall: 11.6, cy: 0.625 } },
];
const smooth = (x: number) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); }, mix3 = (a: V, b: V, k: number): V => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const NROW = 5, YAW = -0.3, ROW = { coin: 144, crown: 8 }, HW = W / 2, HD = D / 2, GTOP = [0, 1, 2, 3, 4].map((g) => (g === 4 ? CORE_H : layerY(g * 8 + 7) + layerH(g * 8 + 7)));
/** one thing somebody does. t0: when it began, on the clock of the scene */
type Deed = { tx: Tx; kind: 'wall' | 'crown' | 'island'; t0: number; /** on The Island: what the move turned out to be */ ev?: Ev; /** how far its label had to move up to make room, in pixels */ up?: number };
const LONG = { wall: 1.9, crown: 1.5, island: 3.0 }, TELL = 3.2;

export class World implements Journey {
  S = 0; to = 0; off: [number, number] = [0, 0]; phone = false; mine = ''; /** the sample chain everybody plays on here */ x = chain(SLUG)!;
  /** who does what right now, over the 3D picture. The text layer shows them */ tags: Tag[] = [];
  poses = { desk: DESK, tall: TALL }; private t = 0; private calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; private az = 0;
  // ---- what people do: the newest blocks, played one after the other, then live
  private line: { tx: Tx; kind: Deed['kind']; ev?: Ev }[] = []; private upto = -1; private read = -1; private next = 0; private deeds: Deed[] = []; private on = false; private said: Record<string, Deed | undefined> = {};
  private tiles: Tx[] = []; private sheet = -1; private seen = 0; private holder: Tx | null = null; private before = ''; private land: IslandState | null = null; private busyAt = 0;

  constructor() { if (typeof window !== 'undefined') { const f = () => { if (!this.land) this.begin(); }; if (window.requestIdleCallback) window.requestIdleCallback(f, { timeout: 4000 }); else setTimeout(f, 1500); } }
  private id(t: string) { return this.x.apps.find((a) => a.startsWith(t + '-')) ?? t; }
  private list(t: string) { return history(this.x, this.id(t)); }
  /** start a little before the newest change of The Crown, so there is something to see at once */
  private begin() {
    const h = height(this.x), c = this.list('crown'), last = [...c].reverse().find((q) => q.n <= h - 2) ?? c[c.length - 1], from = Math.max(h - 60, Math.min(h - 6, (last?.n ?? h) - 3));
    this.upto = this.read = from; this.line = []; this.deeds = []; this.said = {}; this.tiles = this.list('wall').filter((q) => q.n <= from).slice(-12); this.holder = [...c].reverse().find((q) => q.n <= from) ?? null; this.land = islandState(this.x, this.list('island'), from); this.next = 0;
  }
  private play(life: number) {
    const live = life > 0.02; if (!this.land || (live && !this.on)) this.begin(); this.on = live; const h = height(this.x);
    for (let i = this.deeds.length - 1; i >= 0; i--) { const d = this.deeds[i]; if (this.t - d.t0 < LONG[d.kind] && live) continue; this.deeds.splice(i, 1); if (d.kind === 'wall') this.tiles.push(d.tx); }
    if (!live) return; if (h - this.read > 90) { this.begin(); return; }
    if (h > this.read) { const isle = this.list('island'), log = isle.some((q) => q.n > this.read && q.n <= h) ? islandState(this.x, isle, h).log : []; for (const kind of ['wall', 'crown', 'island'] as const) for (const tx of this.list(kind)) if (tx.n > this.read && tx.n <= h) { const ev = kind === 'island' ? log.find((v) => v.n === tx.n && v.from === tx.from && v.do in DID) : undefined; if (kind !== 'island' || ev) this.line.push({ tx, kind, ev }); } this.line.sort((a, b) => a.tx.n - b.tx.n); this.read = h; }
    if (this.t < this.next || !this.line.length) return;
    const i = this.line.findIndex((q, j) => { const same = this.deeds.filter((d) => d.kind === q.kind).length; return same < (q.kind === 'wall' ? 3 : 1) && !this.line.slice(0, j).some((p) => p.kind === q.kind) && (q.kind === 'wall' || this.t > this.busyAt); }); if (i < 0) return;
    const [l] = this.line.splice(i, 1), q = l.tx, d: Deed = { ...l, t0: this.t }; this.deeds.push(d); this.upto = Math.max(this.upto, q.n); if (d.kind === 'island') this.land = islandState(this.x, this.list('island'), q.n); if (d.kind === 'crown') { this.before = this.holder?.who ?? ''; this.holder = q; } if (d.kind !== 'wall') this.busyAt = this.t + 0.9;
    const s = this.said[d.kind]; if (!s || this.t - s.t0 > TELL) this.said[d.kind] = d; this.next = this.t + (this.line.length > 8 ? 0.42 : 0.7);
  }

  /** the island lies along the drawer */
  private way = { key: '', yaw: 0, s: 1, x: 0, z: 0 }; private lay() { const l = this.land!, key = this.x.slug + l.open; if (this.way.key !== key) this.way = { key, ...fitPlate(l, 3.9, 2.6) }; return this.way; }
  private pose() { const P = this.phone ? this.poses.tall : this.poses.desk; return { a: P[0], b: P[1], q: (splitAt(this.S) - 0.5) * 2 }; }
  shot(H: Shot, w: number, h: number): Shot {
    if (this.S <= 0) return H; const { a, b, q } = this.pose(), k = splitAt(this.S), f = smooth(this.S), rw = this.phone ? w : w * k, rh = this.phone ? h * k : h, m = (p: number, r: number, t: number) => lerp(p, r, t), A = a.cam, B = b.cam;
    const c = { t: mix3(A.t, B.t, q), az: m(A.az, B.az, q), el: m(A.el, B.el, q), ppu: Math.min(rw / m(A.wide, B.wide, q), rh / m(A.tall, B.tall, q)), cx: this.phone ? 0.5 : 1 - k / 2, cy: this.phone ? 1 - k + k * m(A.cy, B.cy, q) : m(A.cy, B.cy, q) }; this.az = m(H.az, c.az, f);
    return { t: mix3(H.t, c.t, f), az: this.az, el: m(H.el, c.el, f), ppu: Math.exp(m(Math.log(H.ppu), Math.log(c.ppu), f)), cx: m(H.cx, c.cx, f), cy: m(H.cy, c.cy, f) };
  }

  /** the crown and the houses are fetched after the opening. If someone scrolls faster than their internet, the crown comes up a moment later */ private got = false; private there = 0;
  update(e: Engine, dt: number, o: JourneyOpts) {
    if (!this.got) { this.got = true; void e.parts.load('crown', 2).then(() => e.parts.load('island', 72)).catch((x) => console.warn(x)); } if (e.parts.has('crown')) this.there = this.S < 0.4 ? 1 : damp(this.there, 1, 4, dt);
    this.t += dt; const S = this.S, { a, b, q } = this.pose(), now = performance.now(), pal = palOf(this.x), t = this.t; if (now - this.seen > 500) this.sheet = -1; this.seen = now;
    // the hero turns toward the pointer and lets a layer slide out. Take both over and let them fade, so nothing jumps
    const hero = e.current as unknown as { yaw?: number; T?: number } | null, back = 1 - ss(0.01, 0.3, S), yaw = YAW + ((hero?.yaw ?? YAW) - YAW) * back, T = hero?.T ?? 0, cyc = T - 5.2, ci = Math.floor(cyc / 4.4), cp = cyc - ci * 4.4, sk = [35, 27, 18, 11, 4][((ci % 5) + 5) % 5], sl = cyc > 0 && !this.calm ? 0.5 * (heavy(seg(0, 0.7, cp)) - heavy(seg(1.9, 2.6, cp))) * (1 - ss(0, 0.12, S)) : 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), [ox, oz] = this.off, at = (x: number, y: number, z: number): V => [ox + x * cy + z * sy, y, oz + z * cy - x * sy];
    // ---- the machine opens: first thin gaps, then the drawer and the lid slide on their rails
    const w = (p: number, r: number) => smooth(seg(p, r, S)), gap = lerp(a.gap * w(0.03, 0.22), b.gap, q), open = { drawer: w(0.07, 0.68), lid: w(0.1, 0.66), head: w(0.3, 0.9) };
    const move = (k: 'drawer' | 'lid' | 'head'): V => { const p = a[k], r = b[k], u = open[k]; return [lerp(p[0] * u, r[0], q), lerp(p[1] * u, r[1], q), lerp(p[2] * u, r[2], q)]; }, M: V[] = [[0, 0, 0], move('drawer'), [0, 0, 0], move('head'), move('lid')]; M[4][1] += M[3][1];
    const y0 = (g: number) => GTOP[g] + g * gap + M[g][1];
    const typed = !!this.mine || e.named(o.nameRow), own = !typed && S > 0.3, nm = this.x.name.toLowerCase(); if (own) writeName(e, NROW, nm, 0.5, (i) => heavy(seg(0.36 + i * 0.03, 0.5 + i * 0.03, S)), nameEm(nm));
    for (let g = 0; g < 5; g++) core(e, { p: at(M[g][0], g * gap + M[g][1], M[g][2]), yaw, nameRow: own ? NROW : o.nameRow, nameEm: own ? nameEm(nm) : o.nameEm, mint: own ? 0 : o.mint, over: o.over, gain: o.gain, show: (k) => k >> 3 === g, labels: sl > 0.01 ? o.labels : undefined, labelAt: sk, slide: (k) => (k === sk ? sl : 0) });
    if (open.drawer > 0.01) { const y = (y0(0) + GTOP[1] + gap) / 2; e.push({ p: at(0, y, -0.1), h: [HW - 0.3, Math.max(0.01, (GTOP[1] + gap - y0(0)) / 2 - 0.012), HD - 0.42], yaw, bevel: 0.01 }); }
    // ---- shadows: on the floor, and from each layer on the one below
    const X = (v: V): [number, number] => { const p = at(v[0], 0, v[2]); return [p[0], p[2]]; }; coreShadow(e, ox, oz, yaw, 1);
    { const [x, z] = X(M[1]), k = open.drawer; e.shadow(x, z, HW - 0.1, HD - 0.1, yaw, 0.3, 0.42 * k); e.shadow(x + 0.25, z + 0.32, HW, HD, yaw, 0.75, 0.34 * k); const [u, v] = X(M[4]); e.shadow(u + 0.5, v + 0.5, HW - 0.2, HD - 0.2, yaw, 1.5, 0.3 * open.lid); }
    /** the shadow of a block at c on a plate at p. It never leaves the plate */
    const cast = (c: V, p: V, y: number, blur: number, k: number, hx = HW, hz = HD, dx = 0.1, dz = 0.14) => { const x0 = Math.max(c[0] - hx + dx, p[0] - HW + blur), x1 = Math.min(c[0] + hx + dx, p[0] + HW - blur), z0 = Math.max(c[2] - hz + dz, p[2] - HD + blur), z1 = Math.min(c[2] + hz + dz, p[2] + HD - blur); if (x1 - x0 < 0.02 || z1 - z0 < 0.02) return; const [x, z] = X([(x0 + x1) / 2, 0, (z0 + z1) / 2]); e.shadow(x, z, (x1 - x0) / 2, (z1 - z0) / 2, yaw, blur, k, y + 0.004); };
    if (open.drawer > 0.02) { cast(M[2], M[1], y0(1), 0.1, 0.55); cast(M[2], M[1], y0(1), 0.34, 0.4, HW, HD, 0.2, 0.3); } if (open.lid > 0.02) { cast(M[4], M[3], y0(3), 0.1, 0.5); cast(M[4], M[3], y0(3), 0.36, 0.4, HW, HD, 0.2, 0.34); }
    if (!this.land) this.begin();
    // the picture of the wall is drawn in the first moment, while everything still stands
    if (this.sheet < 0 || this.tiles.length > 26) { this.tiles = this.tiles.slice(-10); const from = this.upto, l = this.list('wall'), art = artOf(this.x); this.sheet = from; const busy = new Set(this.deeds.map((d) => d.tx.n)); e.picture((g) => wallSheet(g, art, l.filter((v) => !busy.has(v.n)), from)); }
    if (S < 0.06) { this.tags = []; if (this.on) this.play(0); return; }
    const life = ss(0.66, 0.84, S); this.play(life); const plate = (v: V, w2: V): V => [v[0] + w2[0], 0, v[2] + w2[1]];

    // ---- The Island, on the drawer
    const land = this.land!, ip = mix3(a.island, b.island, q), iy = y0(1), ic = plate(M[1], ip), rise = w(0.25, 0.95); cast(ic, M[1], iy, 0.05, 0.6, 2.1 * ip[2], 1.4 * ip[2], 0.02, 0.03);
    const isl = this.deeds.find((d) => d.kind === 'island')?.ev, u = isl ? t - this.deeds.find((d) => d.kind === 'island')!.t0 : 0, sea = [Math.min(2.1 * ip[2], HW - 0.2 - Math.abs(ip[0])), Math.min(1.38 * ip[2], HD - 0.2 - Math.abs(ip[1]))], way = this.lay(), isle = { p: at(ic[0] + way.x * ip[2], iy + 0.046, ic[2] + (way.z + 0.08) * ip[2]), yaw: yaw + way.yaw, s: way.s * ip[2], state: land };
    e.push({ p: at(ic[0], iy + 0.018, ic[2]), h: [sea[0] + 0.07, 0.018, sea[1] + 0.07], yaw, bevel: 0.008, r: 0.15 }); e.push({ p: at(ic[0], iy + 0.041, ic[2]), h: [sea[0], 0.008, sea[1]], yaw, r: 0.1, tint: rgb(blend(pal.accent, pal.deep, 0.42)), bevel: 0.004 });
    islandObject(e, { ...isle, base: 'none', rise, pal, max: 620, t: this.calm ? 0 : t, hold: isl ? (k) => (k === 'f' + isl.field && isl.do === 'claim' ? seg(0.2, 0.9, u) : k === 'b' + isl.field && isl.do === 'build' ? seg(0.6, 1.3, u) : 1) : undefined, lift: isl ? (id) => (id === isl.field && !this.calm ? (heavy(seg(0, 0.55, u)) - heavy(seg(2.1, 2.7, u))) * 0.075 * life : 0) : undefined });

    // ---- The Crown, on the block in the middle. It turns once when somebody takes it
    const cr = mix3(a.crown, b.crown, q), up = w(0.4, 0.82) * this.there, cc = plate(M[3], [cr[0], cr[1], 0]), s = cr[2], ky = y0(3), take = this.deeds.find((d) => d.kind === 'crown'), tu = take ? t - take.t0 : 9, turn = this.calm ? 0 : heavy(seg(0, 1.15, tu)), air = this.calm ? 0 : 0.3 * (heavy(seg(0, 0.4, tu)) - heavy(seg(0.86, 1.4, tu))), name = tu < 0.5 ? this.before : (this.holder?.who ?? ''), you = this.holder?.who === 'you' && tu >= 0.5;
    if (up > 0.002) { crownName(e, ROW.crown, name, you ? 1 : 0.5, (k) => (tu > 3 || tu < 0.5 ? 1 : heavy(seg(0.5 + k * 0.045, 0.74 + k * 0.045, tu)))); const p = at(cc[0], ky + lerp(-0.56 * s, 0, up) + air, cc[2]); crown(e, { p, c: crownColors(pal), yaw: this.az + (this.calm ? 0 : Math.sin(t * 0.5) * 0.1) + turn * Math.PI * 2 - (1 - up) * 1.6, row: ROW.crown, name, grow: w(0.5, 0.92), s }); crownShadow(e, p[0], p[2], ky + 0.005, up * (1 - air * 1.4), s); }

    // ---- The Wall, out of its slot in the lid
    const wp = mix3(a.wall, b.wall, q), wy = y0(4), wc = plate(M[4], wp), wr = w(0.42, 0.98), raised: Raised[] = [];
    const col = artOf(this.x).colors, ink = (v: Tx) => rgb(col[Number(v.data.c)] ?? pal.main); for (const v of this.tiles) raised.push({ x: Number(v.data.x), y: Number(v.data.y), tint: ink(v), up: 0.004, mine: v.who === 'you' });
    for (const d of this.deeds) if (d.kind === 'wall') { const u = t - d.t0, ty = Number(d.tx.data.y), k = this.calm ? 1 : heavy(seg(0, 0.95, u)), i = this.calm ? 1 : heavy(seg(0.95, 1.6, u)); raised.push({ x: Number(d.tx.data.x), y: lerp(66, ty, k), tint: ink(d.tx), up: lerp(0.3, 0.004, i), size: lerp(4.6, 1, i) * lerp(0.4, 1, ss(0, 0.2, u)), mine: d.tx.who === 'you' }); }
    if (wr > 0.001) { cast(wc, M[4], wy, 0.06, 0.6, 1.5 * wp[2], 0.12, 0.02, 0.05); cast(wc, M[4], wy, 0.3, 0.45 * wr, 1.45 * wp[2], 0.25, 0.12, 0.3); wallObject(e, { p: at(wc[0], wy, wc[2]), yaw, s: wp[2], rise: wr, uv: [0, 0, 0.5, 0.5], raised }); }

    // ---- who does what
    const place: Record<Deed['kind'], (d: Deed) => V> = { wall: (d) => { const v = tileAt(Number(d.tx.data.x), Number(d.tx.data.y), wp[2]); return at(wc[0] + v[0], wy + v[1] + 0.12, wc[2] + v[2]); }, crown: () => at(cc[0], ky + 1.72 * s, cc[2]), island: (d) => { const v = islandSpot(isle, d.ev!.field); const n = [Math.sin(this.az), Math.cos(this.az)], out = isle.s * 1.04 - ((v[0] - isle.p[0]) * n[0] + (v[2] - isle.p[2]) * n[1]); /* on the water in front of the land */ return [v[0] + n[0] * out, isle.p[1], v[2] + n[1] * out]; } };
    const k = splitAt(S), L = this.phone ? 0 : e.w * (1 - k), U = this.phone ? e.h * (1 - k) : 0, tags: Tag[] = [];
    for (const kind of ['island', 'crown', 'wall'] as const) {
      const d = this.said[kind]; if (!d) continue; const u = t - d.t0, al = life * ss(0.12, 0.45, u) * (1 - ss(TELL - 0.45, TELL, u)); if (al < 0.01) continue; const low = kind === 'island', p = e.project(...place[kind](d)), x = clamp(p[0], L + 98, e.w - 98), y = clamp(p[1] + (low ? 24 : 0), U + 46, e.h - 10);
      let top = y; for (const r of tags) if (Math.abs(r.x - x) < 190 && Math.abs(r.y - top) < 40) top = r.y - 40; d.up = al < 0.05 ? y - top : damp(d.up ?? 0, Math.max(d.up ?? 0, y - top), 12, dt); tags.push({ id: kind + d.tx.n, x, y: y - d.up, who: d.tx.who, say: words(d), a: al, low });
    } this.tags = tags;
  }
}
/** what people do on The Island, in the words of a label */
const DID = { claim: 'claimed a field', build: 'started a #', grow: 'makes the # bigger', help: 'lent a hand', ask: 'asked to team up' } as const;
/** the same words as in the explorer, only shorter */
function words(d: Deed) { if (d.kind === 'wall') return 'painted a tile'; if (d.kind === 'crown') return 'took the crown'; const v = d.ev!; return (DID[v.do as keyof typeof DID] ?? '').replace('#', v.kind ?? 'house'); }
