import { Chess, type M } from '@/lib/chess'; import { rng } from '@/gl/ease';
/** The player inside the computer. It looks a few moves ahead and counts what is left on the board. Same game, same level, same seed: same answer. */
export type Level = 0 | 1 | 2; export const LEVEL = ['easy', 'medium', 'strong'] as const;
/** how far it looks, how many positions at most, how much it guesses (in hundredths of a pawn), how often it doesn’t look at your answer at all */
const HOW = [{ deep: 2, max: 20000, quiet: false, guess: 110, miss: 0.3 }, { deep: 2, max: 40000, quiet: true, guess: 40, miss: 0.05 }, { deep: 12, max: 90000, quiet: true, guess: 6, miss: 0 }];
const VAL = [0, 100, 315, 330, 500, 940, 0], MATE = 30000;
/** what a square is worth for a piece, seen from white. mid: many pieces left. late: few */
const [MID, LATE] = [0, 1].map((late) => Array.from({ length: 7 }, (_, p) => Int16Array.from({ length: 64 }, (_, i) => { const x = (i & 7) - 3.5, y = i >> 3, up = 7 - y, c = 3.5 - Math.max(Math.abs(x), Math.abs(y - 3.5)), core = Math.abs(x) < 1 && (y === 3 || y === 4) ? 1 : 0;
  if (p === 1) return y === 0 || y === 7 ? 0 : late ? (up - 1) * (up - 1) * 5 : core * 26 + (Math.abs(x) < 1 && y === 6 ? -18 : 0) + (up - 1) * 4 + (y === 2 ? 28 : 0) + (Math.abs(x) > 2 && up === 3 ? -4 : 0);
  if (p === 2) return c * 14 - 26 - (y === 7 ? 10 : 0); if (p === 3) return c * 8 - 10 - (y === 7 ? 9 : 0) + (up === 1 && Math.abs(x) === 2.5 ? 8 : 0); if (p === 4) return (y === 1 ? 18 : 0) + (Math.abs(x) < 1 && !late ? 6 : 0); if (p === 5) return late ? c * 7 : c * 2 - (up > 2 && up < 6 ? 4 : 0);
  if (p === 6) return late ? c * 13 - 20 : y === 7 ? (Math.abs(x) === 2.5 ? 34 : Math.abs(x) > 2.5 ? 24 : Math.abs(x) === 0.5 ? 0 : 2) : -18 * up; return 0; })));
function value(g: Chess): number {
  const b = g.b; let men = 0, mid = 0, late = 0, mw = 0, mb = 0, bw = 0, bb = 0; const pw = [0, 0, 0, 0, 0, 0, 0, 0], pb = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 64; i++) { const p = b[i]; if (!p) continue; if (p > 0) { mw += VAL[p]; mid += MID[p][i]; late += LATE[p][i]; if (p === 1) pw[i & 7]++; else if (p === 3) bw++; if (p > 1 && p < 6) men += p > 3 ? p - 2 : 1; } else { mb += VAL[-p]; mid -= MID[-p][i ^ 56]; late -= LATE[-p][i ^ 56]; if (p === -1) pb[i & 7]++; else if (p === -3) bb++; if (p < -1 && p > -6) men += p < -3 ? -p - 2 : 1; } }
  const t = Math.min(1, men / 18); let v = mw - mb + mid * t + late * (1 - t) + (bw > 1 ? 28 : 0) - (bb > 1 ? 28 : 0);
  for (let i = 0; i < 64; i++) if (b[i] === 4 && !pw[i & 7]) v += pb[i & 7] ? 9 : 18; else if (b[i] === -4 && !pb[i & 7]) v -= pw[i & 7] ? 9 : 18;
  for (let x = 0; x < 8; x++) { if (pw[x] > 1) v -= 12; if (pb[x] > 1) v += 12; if (pw[x] && !pw[x - 1] && !pw[x + 1]) v -= 9; if (pb[x] && !pb[x - 1] && !pb[x + 1]) v += 9; }
  // a won end game: push the other king to the edge and bring your own
  if (men < 5 && Math.abs(mw - mb) > 380) { const s = mw > mb ? 1 : -1, l = g.k[s > 0 ? 1 : 0], o = g.k[s > 0 ? 0 : 1], far = Math.max(Math.abs((l & 7) - 3.5), Math.abs((l >> 3) - 3.5)), d = Math.abs((l & 7) - (o & 7)) + Math.abs((l >> 3) - (o >> 3)); v += s * (far * 22 + (14 - d) * 9); }
  return (g.w ? v : -v) + 8;
}
const SIZE = 1 << 16;
class Search {
  n = 0; stop = false; private lo = new Int32Array(SIZE); private hi = new Int32Array(SIZE); private d = new Int8Array(SIZE); private v = new Int16Array(SIZE); private m = new Int32Array(SIZE); private fl = new Uint8Array(SIZE); private hist = new Int32Array(4096); private kill: M[] = [];
  constructor(private g: Chess, private max: number, private quiet: boolean) {}
  sort(l: M[], first: M, ply: number) { const b = this.g.b, s = new Map<M, number>(); for (const m of l) { const cap = Math.abs(b[(m >> 6) & 63]), pro = (m >> 12) & 7; s.set(m, m === first ? 1e9 : cap ? 1e7 + VAL[cap] * 16 - VAL[Math.abs(b[m & 63])] / 4 : pro === 5 ? 9e6 : m === this.kill[ply] ? 8e6 : this.hist[m & 4095]); } return l.sort((p, q) => s.get(q)! - s.get(p)!); }
  /** only captures, until it is quiet */
  calm(a: number, b: number, ply: number): number { this.n++; const v = value(this.g); if (!this.quiet || v >= b || ply > 24) return v; if (v > a) a = v; let best = v; for (const m of this.sort(this.g.gen([], true), 0, 63)) { const c = Math.abs(this.g.b[(m >> 6) & 63]); if (v + VAL[c] + 200 < a && !((m >> 12) & 7)) continue; if (!this.g.make(m)) continue; const q = -this.calm(-b, -a, ply + 1); this.g.undo(); if (q > best) best = q; if (q > a) a = q; if (a >= b) break; } return best; }
  look(d: number, a: number, b: number, ply: number): number {
    const g = this.g; if (g.half >= 100 || g.seen() > 1 || g.bare()) return 0; const chk = g.check(); if (chk && ply < 20) d++; if (d <= 0) return this.calm(a, b, ply); if (++this.n > this.max) { this.stop = true; return 0; }
    const i = g.lo & (SIZE - 1), known = this.lo[i] === g.lo && this.hi[i] === g.hi && this.fl[i] > 0; if (known && this.d[i] >= d && Math.abs(this.v[i]) < MATE - 200) { const v = this.v[i], f = this.fl[i]; if (f === 1 || (f === 2 && v >= b) || (f === 3 && v <= a)) return v; }
    const a0 = a; let best = -MATE * 2, bm = 0, any = false; for (const m of this.sort(g.gen(), known ? this.m[i] : 0, ply)) { if (!g.make(m)) continue; const v = !any ? -this.look(d - 1, -b, -a, ply + 1) : this.scout(d, a, b, ply); any = true; g.undo(); if (this.stop) return 0; if (v > best) { best = v; bm = m; } if (v > a) a = v; if (a >= b) { if (!g.b[(m >> 6) & 63]) { this.kill[ply] = m; this.hist[m & 4095] += d * d; } break; } }
    if (!any) return chk ? ply - MATE : 0; this.lo[i] = g.lo; this.hi[i] = g.hi; this.d[i] = d; this.v[i] = best; this.m[i] = bm; this.fl[i] = best >= b ? 2 : best <= a0 ? 3 : 1; return best;
  }
  private scout(d: number, a: number, b: number, ply: number) { const v = -this.look(d - 1, -a - 1, -a, ply + 1); return v > a && v < b && !this.stop ? -this.look(d - 1, -b, -a, ply + 1) : v; }
}
/** the first moves people have played for hundreds of years, so games don’t all start the same */
export const BOOK = ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3 d5', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Be7 O-O O-O', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Be3 Bg7 Nc3 Nf6 Bc4 O-O', 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6', 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'].map((l) => l.split(' '));
/** picks the answer in this position. line: the moves so far, in the usual notation, to look into the book */
export function think(g: Chess, level: Level, seed: number, line: string[] = [], max = HOW[level].max): M {
  const r = rng(seed * 131 + line.length * 7919 + level), H = HOW[level]; if (line.length < (level === 2 ? 12 : 7)) { const l = BOOK.filter((b) => b.length > line.length && line.every((s, i) => s === b[i])); if (l.length) { const s = l[Math.floor(r() * l.length)][line.length], c = g.clone(), m = c.read(s); if (m) return m; } }
  const all = g.moves(); if (all.length < 2) return all[0] ?? 0; const S = new Search(g, max, H.quiet), miss = r() < H.miss, deep = miss ? 1 : H.deep, bias = new Map(all.map((m) => [m, (r() - 0.5) * 2 * (miss ? 90 : H.guess)])); let order = S.sort(all, 0, 0), best = order[0];
  for (let d = Math.min(deep, H.deep > 3 ? 1 : deep); d <= deep; d++) { let a = -MATE * 2, bm = 0; const got: [M, number][] = []; for (const m of order) { g.make(m); const low = a - H.guess * 2 - 1, v = -S.look(d - 1, -MATE * 2, -low, 1); g.undo(); if (S.stop) break; const q = v + (Math.abs(v) > MATE - 200 ? 0 : bias.get(m)!); got.push([m, q]); if (q > a) { a = q; bm = m; } } if (bm && (!S.stop || got.length > 1)) best = bm; if (S.stop || a > MATE - 200) break; order = got.sort((p, q) => q[1] - p[1]).map((p) => p[0]); }
  return best;
}
