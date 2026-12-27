import { clamp, damp, heavy } from '@/gl/ease'; import { SIDE, TILES, rgb, type Art } from '../art'; import { Reel, type Paint } from './logic'; import { chip, outline } from './paint';
const INK = '#0B0C0E', MINT = '#F6F1E3';
type Hand = { x: number; y: number };
/** The wall you can touch: draws the tiles, moves closer and away, and knows which tile is under a finger. Everything in css pixels, drawn on exact screen pixels. */
export class Board {
  // ---- what to show. The view fills these in
  reel: Reel; me = ''; label = 'you'; color = 0; /** the newest block is shown, not the past */ live = true; pend: { i: number; c: number }[] = []; /** only the tiles of this person stay lit */ only: string | null = null; hover = -1; /** the tile the arrow keys are on */ cursor = -1; calm = false; sans = 'sans-serif'; mono = 'monospace'; /** width of the ruler on the left and on top, 0 without rulers */ rule = 0; edge = 0;
  onTap: (i: number, close: boolean) => void = () => {}; onHover: (i: number) => void = () => {};
  // ---- the eye
  z = 1; private x = 32; private y = 32; private tz = 1; private tx = 32; private ty = 32; private hold: { q: Hand; s: Hand } | null = null;
  S = 640; private d = 1; private t = 0; private g: CanvasRenderingContext2D; private small = document.createElement('canvas'); private img: ImageData; private pal: Uint32Array; private css: string[]; private mask = document.createElement('canvas'); private maskFor = ''; dirty = true; private drawn = -1; private fall = new Map<number, { t: number; big: boolean }>();
  private hands = new Map<number, Hand>(); private from: Hand = { x: 0, y: 0 }; private moved = false; private pinch = 0; private speed: Hand = { x: 0, y: 0 }; private armed = 0;
  constructor(private el: HTMLCanvasElement, private art: Art, reel: Reel) {
    this.reel = reel; this.g = el.getContext('2d')!; for (const c of [this.small, this.mask]) c.width = c.height = SIDE; this.img = this.small.getContext('2d')!.createImageData(SIDE, SIDE); this.css = art.colors; this.pal = new Uint32Array(art.colors.map((h) => { const [r, g, b] = rgb(h).map((v) => Math.round(v * 255)); return (255 << 24) | (b << 16) | (g << 8) | r; }));
  }
  /** s: side of the tiles, rule: ruler, edge: black metal on the right */
  size(s: number, rule: number, edge: number) { const d = Math.min(3, window.devicePixelRatio || 1), w = s + rule + edge, h = s + rule; if (s === this.S && rule === this.rule && d === this.d && this.el.width === Math.round(w * d)) return; this.S = s; this.rule = rule; this.edge = edge; this.d = d; this.el.width = Math.round(w * d); this.el.height = Math.round(h * d); this.el.style.width = w + 'px'; this.el.style.height = h + 'px'; this.dirty = true; }
  /** a different list or picture: draw everything again */
  fresh(r: Reel) { this.reel = r; this.drawn = -1; this.maskFor = ''; this.fall.clear(); this.dirty = true; }
  /** side of one tile on the screen */ get tile() { return (this.S / SIDE) * this.z; }
  get far() { return this.tz <= 1.01; } get near() { return this.tz >= this.max - 0.01; } private get max() { return Math.max(4, 60 / (this.S / SIDE)); }
  private lim(v: number, z: number) { return clamp(v, 32 / z, SIDE - 32 / z); }
  /** where a point of the canvas is on the wall, in tiles */
  private spot(p: Hand): Hand { return { x: this.x + (p.x - this.rule - this.S / 2) / this.tile, y: this.y + (p.y - this.rule - this.S / 2) / this.tile }; }
  tileAt(p: Hand) { const a = p.x - this.rule, b = p.y - this.rule; if (a < 0 || b < 0 || a >= this.S || b >= this.S) return -1; const q = this.spot(p); return clamp(Math.floor(q.y), 0, SIDE - 1) * SIDE + clamp(Math.floor(q.x), 0, SIDE - 1); }
  /** closer (k above 1) or away, around one point of the canvas */
  zoom(k: number, p: Hand = { x: this.rule + this.S / 2, y: this.rule + this.S / 2 }, now = false) { const q = this.spot(p); this.tz = clamp(this.tz * k, 1, this.max); this.hold = { q, s: { x: p.x - this.rule - this.S / 2, y: p.y - this.rule - this.S / 2 } }; if (now) { this.z = this.tz; this.follow(); } this.dirty = true; }
  /** goes to a tile, this close */
  goto(i: number, tile: number) { this.hold = null; this.tz = clamp(tile / (this.S / SIDE), 1, this.max); this.tx = (i % SIDE) + 0.5; this.ty = (i >> 6) + 0.5; this.dirty = true; }
  all() { this.hold = null; this.tz = 1; this.tx = this.ty = 32; this.dirty = true; }
  /** keeps a tile in view while the arrow keys move */
  show(i: number) { const r = 32 / this.tz - 1.5, x = (i % SIDE) + 0.5, y = (i >> 6) + 0.5; if (this.far) return; this.hold = null; this.tx = clamp(this.tx, x - r, x + r); this.ty = clamp(this.ty, y - r, y + r); this.dirty = true; }
  private follow() { const h = this.hold; if (h) { this.x = this.tx = this.lim(h.q.x - h.s.x / this.tile, this.z); this.y = this.ty = this.lim(h.q.y - h.s.y / this.tile, this.z); } }
  /** a tile was painted: it drops into its place */
  land(p: Paint, big: boolean) { if (!this.calm) this.fall.set(p.i, { t: this.t, big }); this.dirty = true; }
  // ---- hands: one moves, two pinch, a short touch is a tap
  private pt(e: { clientX: number; clientY: number }): Hand { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  down(e: PointerEvent) { const p = this.pt(e); this.hands.set(e.pointerId, p); if (this.hands.size === 1) { this.from = p; this.moved = false; this.speed = { x: 0, y: 0 }; } else { this.moved = true; this.pinch = this.gap(); } }
  private gap() { const [a, b] = [...this.hands.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
  move(e: PointerEvent) {
    const p = this.pt(e), was = this.hands.get(e.pointerId); if (!was) { if (e.pointerType === 'mouse') { this.armed += Math.abs(e.movementX) + Math.abs(e.movementY); this.point(this.tileAt(p)); } return; } this.hands.set(e.pointerId, p);
    if (this.hands.size === 2) { const g = this.gap(), [a, b] = [...this.hands.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; this.shift((p.x - was.x) / 2, (p.y - was.y) / 2); this.zoom(g / this.pinch, mid, true); this.pinch = g; return; }
    if (!this.moved && Math.hypot(p.x - this.from.x, p.y - this.from.y) < (e.pointerType === 'mouse' ? 5 : 9)) return; this.moved = true; this.shift(p.x - was.x, p.y - was.y); this.speed = { x: this.speed.x * 0.5 + (p.x - was.x) * 0.5, y: this.speed.y * 0.5 + (p.y - was.y) * 0.5 }; this.point(-1);
  }
  private shift(dx: number, dy: number) { if (this.z <= 1.01) return; this.hold = null; this.x = this.tx = this.lim(this.x - dx / this.tile, this.z); this.y = this.ty = this.lim(this.y - dy / this.tile, this.z); this.dirty = true; }
  up(e: PointerEvent) { const p = this.hands.get(e.pointerId); if (!p) return; this.hands.delete(e.pointerId); if (this.hands.size) return; if (!this.moved) { const i = this.tileAt(p); if (i >= 0) this.onTap(i, e.pointerType === 'mouse' || this.tile >= 14); } else if (this.z > 1.01 && !this.calm) { this.tx = this.lim(this.x - (this.speed.x * 7) / this.tile, this.z); this.ty = this.lim(this.y - (this.speed.y * 7) / this.tile, this.z); this.dirty = true; } }
  cancel(e: PointerEvent) { this.hands.delete(e.pointerId); this.moved = true; }
  leave() { this.point(-1); this.armed = 0; }
  private point(i: number) { if (i === this.hover) return; this.hover = i; this.dirty = true; this.onHover(i); }
  /** the page moved under a mouse that stands still: the wheel belongs to the page again */
  disarm() { this.armed = 0; }
  /** the wheel is for the wall only if you moved the mouse onto it, and never when there is nothing left to zoom */
  wheel(e: WheelEvent, always: boolean) { const pinch = e.ctrlKey || e.metaKey; if (!pinch && !always && this.armed < 14) return; if (e.deltaY > 0 && this.far) { if (pinch || always) e.preventDefault(); return; } e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 24 : 1), -90, 90) * (pinch ? 0.011 : 0.0042)), this.pt(e)); }
  // ---- drawing
  frame(dt: number) {
    this.t += dt; const far = Math.abs(this.tz - this.z) > 0.0008, off = Math.abs(this.tx - this.x) + Math.abs(this.ty - this.y) > 0.002; if (far) { this.z = this.calm ? this.tz : damp(this.z, this.tz, 13, dt); if (Math.abs(this.tz - this.z) <= 0.0008) this.z = this.tz; this.follow(); } if (!this.hold && (far || off)) { this.x = this.lim(this.calm ? this.tx : damp(this.x, this.lim(this.tx, this.z), 11, dt), this.z); this.y = this.lim(this.calm ? this.ty : damp(this.y, this.lim(this.ty, this.z), 11, dt), this.z); this.tx = this.lim(this.tx, this.tz); this.ty = this.lim(this.ty, this.tz); } if (!far && this.hold) this.hold = null;
    if (!(this.dirty || far || off || this.fall.size || this.drawn !== this.reel.k)) return; this.dirty = false; this.draw();
  }
  private draw() {
    const { g, d, S, rule: R, reel, tile: T } = this, L = this.x - 32 / this.z, U = this.y - 32 / this.z, sx = (i: number) => Math.round((R + (i - L) * T) * d) / d, sy = (i: number) => Math.round((R + (i - U) * T) * d) / d, one = 1 / d, a0 = Math.max(0, Math.floor(L)), a1 = Math.min(SIDE - 1, Math.ceil(L + SIDE / this.z)), b0 = Math.max(0, Math.floor(U)), b1 = Math.min(SIDE - 1, Math.ceil(U + SIDE / this.z)), inView = (i: number) => { const x = i % SIDE, y = i >> 6; return x >= a0 && x <= a1 && y >= b0 && y <= b1; };
    if (this.drawn !== reel.k) { const o = new Uint32Array(this.img.data.buffer); for (let i = 0; i < TILES; i++) o[i] = this.pal[reel.px[i]]; this.small.getContext('2d')!.putImageData(this.img, 0, 0); this.drawn = reel.k; }
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = INK; g.fillRect(0, 0, S + R + this.edge, S + R); g.save(); g.beginPath(); g.rect(R, R, S, S); g.clip(); g.imageSmoothingEnabled = false; g.drawImage(this.small, sx(0), sy(0), sx(SIDE) - sx(0), sy(SIDE) - sy(0));
    if (this.only) { const key = this.only + reel.k; if (key !== this.maskFor) { this.maskFor = key; const m = this.mask.getContext('2d')!, q = m.createImageData(SIDE, SIDE); for (let i = 0; i < TILES; i++) { const k = reel.top[i]; q.data[i * 4 + 3] = k >= 0 && reel.ps[k].from === this.only ? 0 : 200; } m.putImageData(q, 0, 0); } g.drawImage(this.mask, sx(0), sy(0), sx(SIDE) - sx(0), sy(SIDE) - sy(0)); }
    // every tile has an edge: light from the upper left
    const seam = clamp(0.1 + (T - 6) * 0.007, 0.1, 0.26), lite = clamp((T - 12) * 0.006, 0, 0.12); if (T * d >= 5) { g.fillStyle = `rgba(11,12,14,${seam})`; for (let i = a0; i <= a1 + 1; i++) g.fillRect(sx(i) - one, R, one, S); for (let i = b0; i <= b1 + 1; i++) g.fillRect(R, sy(i) - one, S, one); if (lite > 0.01) { g.fillStyle = `rgba(255,255,255,${lite})`; for (let i = a0; i <= a1; i++) g.fillRect(sx(i), R, one, S); for (let i = b0; i <= b1; i++) g.fillRect(R, sy(i), S, one); } }
    // yours keep a thin mint line
    const line = clamp(T * 0.1, 0.9, 3); if (this.me && !this.only) { g.strokeStyle = MINT; g.lineWidth = line; for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++) { const k = reel.top[y * SIDE + x]; if (k >= 0 && reel.ps[k].from === this.me) g.strokeRect(sx(x) + line / 2, sy(y) + line / 2, sx(x + 1) - sx(x) - line - one, sy(y + 1) - sy(y) - line - one); } }
    for (const [i, f] of this.fall) { const len = f.big ? 0.6 : 0.34, u = (this.t - f.t) / len; if (u >= 1) { this.fall.delete(i); this.dirty = true; continue; } if (!inView(i)) continue; const k = 1 - heavy(u), s = T * (1 + k * (f.big ? 1.5 : 0.7)), x = sx(i % SIDE) - (s - T) / 2, y = sy(i >> 6) - (s - T) / 2, o = k * T * (f.big ? 0.9 : 0.4); g.fillStyle = `rgba(8,8,7,${0.42 * Math.min(1, k * 2)})`; g.fillRect(x + o, y + o, s, s); g.fillStyle = this.css[reel.px[i]]; g.fillRect(x, y, s, s); g.fillStyle = `rgba(255,255,255,${0.4 * k})`; g.fillRect(x, y, s, one); g.fillRect(x, y, one, s); }
    if (this.live) {
      for (const p of this.pend) { const x = sx(p.i % SIDE), y = sy(p.i >> 6), o = Math.max(1, T * 0.12); g.fillStyle = 'rgba(8,8,7,.4)'; g.fillRect(x + o, y + o, T, T); g.fillStyle = this.css[p.c]; g.fillRect(x, y, T, T); g.strokeStyle = MINT; g.lineWidth = Math.max(1.2, line); g.setLineDash([Math.max(2, T * 0.25), Math.max(1.5, T * 0.15)]); g.strokeRect(x, y, T, T); g.setLineDash([]); }
      const n = reel.ps[reel.k - 1]; if (n && inView(n.i) && !this.only) { const mine = n.from === this.me, x = sx(n.i % SIDE), y = sy(n.i >> 6); outline(g, x, y, T, clamp(T * 0.12, 1, 2), mine); chip(g, mine ? this.label : n.who, mine, x, y, T, [R, R, S, S], this.sans); }
    }
    const h = this.cursor >= 0 ? this.cursor : this.hover; if (h >= 0 && inView(h)) { const x = sx(h % SIDE), y = sy(h >> 6), q = Math.max(1, T * 0.2); if (this.live) { g.fillStyle = this.css[this.color]; g.fillRect(x + q, y + q, T - q * 2, T - q * 2); } outline(g, x, y, T, clamp(T * 0.12, 1, 2), this.cursor >= 0); }
    // the picture lies a little deeper than the metal around it
    if (R) { const a = g.createLinearGradient(0, R, 0, R + 7), b = g.createLinearGradient(R, 0, R + 7, 0); for (const q of [a, b]) { q.addColorStop(0, 'rgba(8,8,7,.5)'); q.addColorStop(1, 'rgba(8,8,7,0)'); } g.fillStyle = a; g.fillRect(R, R, S, 7); g.fillStyle = b; g.fillRect(R, R, 7, S); } g.restore();
    if (R) this.ruler(sx, sy, h, T, a0, a1, b0, b1); g.imageSmoothingEnabled = true;
  }
  /** numbers of the tiles, engraved in the metal */
  private ruler(sx: (i: number) => number, sy: (i: number) => number, h: number, T: number, a0: number, a1: number, b0: number, b1: number) {
    const { g, S, rule: R } = this, step = T > 34 ? 1 : T > 17 ? 2 : T > 12 ? 4 : 8, one = 1 / this.d, hx = h < 0 ? -1 : h % SIDE, hy = h < 0 ? -1 : h >> 6; g.font = `500 condensed 13px ${this.mono}`; g.textBaseline = 'middle';
    const ok = (m: number) => m >= R + 5 && m <= R + S - 5; for (let i = a0; i <= a1; i++) { const m = sx(i) + T / 2, big = i % step === 0; if (!ok(m) || (hx >= 0 && i !== hx && Math.abs(m - (sx(hx) + T / 2)) < 20 && big)) continue; g.fillStyle = i === hx ? '#F2F4F5' : big ? '#9AA2A9' : 'rgba(154,162,169,.42)'; g.fillRect(Math.round(m) - (i === hx ? one : 0), R - (big || i === hx ? 6 : 4), one * (i === hx ? 3 : 1), big || i === hx ? 6 : 4); if (big || i === hx) { g.textAlign = 'center'; g.fillText(String(i), m, R - 15); } }
    for (let i = b0; i <= b1; i++) { const m = sy(i) + T / 2, big = i % step === 0; if (!ok(m) || (hy >= 0 && i !== hy && Math.abs(m - (sy(hy) + T / 2)) < 15 && big)) continue; g.fillStyle = i === hy ? '#F2F4F5' : big ? '#9AA2A9' : 'rgba(154,162,169,.42)'; g.fillRect(R - (big || i === hy ? 6 : 4), Math.round(m) - (i === hy ? one : 0), big || i === hy ? 6 : 4, one * (i === hy ? 3 : 1)); if (big || i === hy) { g.textAlign = 'right'; g.fillText(String(i), R - 9, m + 0.5); } }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
}
