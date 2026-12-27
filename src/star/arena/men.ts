import { heavy } from '@/gl/ease'; import { mFrom, mKind, mTo, type M } from '@/lib/chess';
/** The men on the board while they move. The 3D board and the flat board both draw what stands in here. Places are files and rows, 0 to 7, a8 is 0,0. */
export type Man = { /** 1 to 6 white, below zero black */ p: number; x: number; y: number; /** how high it is held */ air: number; /** 1 = gone into the board */ sink: number; id: number; sq: number };
type Go = { m: Man; t: number; dur: number; wait: number; x0: number; y0: number; a0: number; s0: number; x: number; y: number; hop: number; s: number; then?: number };
export class Men {
  all: Man[] = []; private go: Go[] = []; private id = 0; /** called when a man stands on its square */ onLand?: () => void; b = new Int8Array(64); /** the square whose man you picked up. It waits a little above the board */ up = -1; private rest = true;
  get busy() { return this.go.length > 0 || !this.rest; }
  at(i: number) { return this.all.find((m) => m.sq === i); }
  private send(m: Man, i: number, dur: number, hop = 0, wait = 0, s = 0, then?: number) { this.go = this.go.filter((g) => g.m !== m); m.sq = s ? -1 : i; this.go.push({ m, t: 0, dur, wait, x0: m.x, y0: m.y, a0: m.air, s0: m.sink, x: s ? m.x : i & 7, y: s ? m.y : i >> 3, hop, s, then }); }
  /** the board as it is, at once */
  put(b: Int8Array) { this.held = null; this.b.set(b); this.go = []; this.all = []; b.forEach((p, i) => { if (p) this.all.push({ p, x: i & 7, y: i >> 3, air: 0, sink: 0, id: this.id++, sq: i }); }); }
  /** every man glides to where it belongs. Missing ones come up out of the board, the others go down into it */
  arrange(b: Int8Array, calm = false) {
    if (calm || !this.all.length) { this.put(b); return; } this.b.set(b); const need = [...b.keys()].filter((i) => b[i] && this.at(i)?.p !== b[i]), free = this.all.filter((m) => m.sq < 0 || b[m.sq] !== m.p);
    for (const i of need) { let best = -1, d = 1e9; free.forEach((m, k) => { const e = Math.hypot(m.x - (i & 7), m.y - (i >> 3)) + (m.sink > 0.5 ? 20 : 0); if (m.p === b[i] && e < d) { d = e; best = k; } }); if (best >= 0) { const m = free.splice(best, 1)[0]; this.send(m, i, 0.55 + Math.min(0.35, d * 0.05), d > 1.5 ? 0.9 : 0.25, ((i * 7) % 8) * 0.022); } else { const m: Man = { p: b[i], x: i & 7, y: i >> 3, air: 0, sink: 1, id: this.id++, sq: i }; this.all.push(m); this.send(m, i, 0.45, 0, 0.12 + ((i * 5) % 8) * 0.03); } }
    for (const m of free) this.send(m, -1, 0.3, 0, 0, 1);
  }
  /** one move. b is the board after it. quick: the man was carried there by hand */
  move(m: M, b: Int8Array, calm = false) {
    this.held = null; if (calm) { this.put(b); return; } const f = mFrom(m), t = mTo(m), k = mKind(m), a = this.at(f); if (!a) { this.arrange(b); return; } this.b.set(b); const s = a.p > 0 ? 1 : -1, cap = this.at(k === 2 ? t + 8 * s : t), near = Math.hypot(a.x - (t & 7), a.y - (t >> 3)), dur = near < 0.75 ? 0.16 : 0.34 + Math.min(0.24, near * 0.045);
    this.send(a, t, dur, Math.abs(a.p) === 2 && near > 0.75 ? 1.05 : 0, 0, 0, b[t] !== a.p ? b[t] : undefined); if (cap) this.send(cap, -1, 0.22, 0, Math.max(0, dur * 0.5 - 0.06), 1);
    if (k === 3) { const r = this.at(t > f ? t + 1 : t - 2); if (r) this.send(r, t > f ? t - 1 : t + 1, 0.42, 1.5, dur * 0.55); }
  }
  /** the man in your hand. It follows the finger, nothing else moves it */ held: Man | null = null;
  /** goes back to its square, after it was held in the hand */
  back(i: number) { this.held = null; const m = this.at(i); if (m) this.send(m, i, 0.2); }
  step(dt: number) {
    this.rest = true; for (const m of this.all) { const w = m.sq >= 0 && m.sq === this.up ? 0.2 : 0; if (m.air === w || m === this.held || this.go.some((g) => g.m === m)) continue; m.air += (w - m.air) * Math.min(1, dt * 18); if (Math.abs(w - m.air) < 0.004) m.air = w; else this.rest = false; }
    if (!this.go.length) return; let land = false; for (const g of this.go) { g.t += dt; const u = Math.min(1, Math.max(0, (g.t - g.wait) / g.dur)), e = heavy(u), m = g.m; m.x = g.x0 + (g.x - g.x0) * e; m.y = g.y0 + (g.y - g.y0) * e; m.air = g.a0 * (1 - e) + (g.hop ? Math.sin(Math.PI * Math.min(1, e)) * g.hop * 0.9 : 0); m.sink = g.s0 + (g.s - g.s0) * u * u * (3 - 2 * u); if (u === 1) { m.air = 0; if (g.then) m.p = g.then; if (!g.s) land = true; } }
    const gone = this.go.filter((g) => g.s && g.t - g.wait >= g.dur).map((g) => g.m); this.go = this.go.filter((g) => g.t - g.wait < g.dur); if (gone.length) this.all = this.all.filter((m) => !gone.includes(m)); if (land) this.onLand?.();
  }
}
