/** Two things in here. First the small game on a plain board: moves, check, mate and promotion to a queen, for the simple chess app and the tour. Below it the whole game, for The Arena. */
export type Board = string[]; // 64 squares, a8 first. Capital letters are white, '' is empty
export const START: Board = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'.split('').map((c) => (c === '.' ? '' : c));
export type Move = { from: number; to: number };
const white = (p: string) => p !== '' && p === p.toUpperCase(), side = (p: string) => (p === '' ? null : white(p));
const D: Record<string, number[][]> = { n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] }; D.q = D.k = [...D.b, ...D.r];
function raw(b: Board, i: number): number[] {
  const p = b[i], w = white(p), k = p.toLowerCase(), x = i & 7, y = i >> 3, o: number[] = [], ok = (u: number, v: number) => u >= 0 && u < 8 && v >= 0 && v < 8;
  if (k === 'p') { const d = w ? -1 : 1, f = i + 8 * d; if (ok(x, y + d) && !b[f]) { o.push(f); if (y === (w ? 6 : 1) && !b[f + 8 * d]) o.push(f + 8 * d); } for (const s of [-1, 1]) if (ok(x + s, y + d) && b[f + s] && side(b[f + s]) !== w) o.push(f + s); return o; }
  for (const [dx, dy] of D[k] ?? []) for (let n = 1; n < 9; n++) { const u = x + dx * n, v = y + dy * n; if (!ok(u, v)) break; const t = v * 8 + u; if (b[t]) { if (side(b[t]) !== w) o.push(t); break; } o.push(t); if (k === 'n' || k === 'k') break; } return o;
}
export const play = (b: Board, m: Move): Board => { const n = b.slice(); let p = n[m.from]; if (p === 'P' && m.to < 8) p = 'Q'; if (p === 'p' && m.to > 55) p = 'q'; n[m.to] = p; n[m.from] = ''; return n; };
export const inCheck = (b: Board, w: boolean) => { const k = b.indexOf(w ? 'K' : 'k'); return b.some((p, i) => p && white(p) !== w && raw(b, i).includes(k)); };
export const legal = (b: Board, i: number): number[] => (b[i] ? raw(b, i).filter((t) => !inCheck(play(b, { from: i, to: t }), white(b[i]))) : []);
export const all = (b: Board, w: boolean): Move[] => b.flatMap((p, i) => (p && white(p) === w ? legal(b, i).map((to) => ({ from: i, to })) : []));
const V: Record<string, number> = { p: 1, n: 3, b: 3.1, r: 5, q: 9, k: 0 };
const val = (b: Board) => b.reduce((s, p, i) => s + (p ? (white(p) ? -1 : 1) * (V[p.toLowerCase()] + 0.08 * (3.5 - Math.max(Math.abs((i & 7) - 3.5), Math.abs((i >> 3) - 3.5)))) : 0), 0);
/** the opponent: looks one move ahead for each side */
export function reply(b: Board, w = false): Move | null { let best: Move | null = null, bs = -1e9; const s = w ? -1 : 1; for (const m of all(b, w)) { const n = play(b, m), back = all(n, !w); let v = back.length ? Infinity : inCheck(n, !w) ? 1e6 : 0; for (const r of back) v = Math.min(v, s * val(play(n, r))); if (v > bs) { bs = v; best = m; } } return best; }
export const state = (b: Board, w: boolean): 'play' | 'check' | 'mate' | 'draw' => { const m = all(b, w).length > 0, c = inCheck(b, w); return m ? (c ? 'check' : 'play') : c ? 'mate' : 'draw'; };
export const PIECE: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
export const square = (i: number) => 'abcdefgh'[i & 7] + (8 - (i >> 3));

// ---- the whole game: castling, en passant, promotion, and every way a game can end
/** how a game ends on the board. All but the first are a draw */
export type End = 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material';
/** One move in one number: from, to, the new piece (2 to 5) and what is special about it (1 two steps, 2 en passant, 3 castling) */
export type M = number;
export const mFrom = (m: M) => m & 63, mTo = (m: M) => (m >> 6) & 63, mPro = (m: M) => (m >> 12) & 7, mKind = (m: M) => m >> 15;
const mk = (f: number, t: number, p = 0, k = 0): M => f | (t << 6) | (p << 12) | (k << 15), L = ' PNBRQK';
/** for every square: where a knight and a king can go, and the eight straight lines (first four like a rook, last four like a bishop) */
const [KN, KG, RAY] = (() => { const step = (i: number, d: number[][]) => d.map(([a, b]) => [(i & 7) + a, (i >> 3) + b]).filter(([x, y]) => x >= 0 && x < 8 && y >= 0 && y < 8).map(([x, y]) => y * 8 + x), sq = [...Array(64).keys()], king = [...D.r, ...D.b];
  return [sq.map((i) => step(i, D.n)), sq.map((i) => step(i, king)), sq.map((i) => king.map(([a, b]) => step(i, [1, 2, 3, 4, 5, 6, 7].map((n) => [a * n, b * n]))))]; })();
/** which castling is gone when something moves from or to a square */
const KEEP = new Uint8Array(64).fill(15); KEEP[60] = 12; KEEP[63] = 14; KEEP[56] = 13; KEEP[4] = 3; KEEP[7] = 11; KEEP[0] = 7;
/** random numbers that turn a position into a key, always the same ones */
const Z = (() => { let s = 0x2f6e2b1; const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) | 0; }; return Int32Array.from({ length: (13 * 64 + 16 + 8 + 1) * 2 }, r); })(), ZC = 13 * 64, ZE = ZC + 16, ZW = ZE + 8;

export class Chess {
  /** 64 squares, a8 first. 1 to 6 are pawn, knight, bishop, rook, queen, king. Below zero is black */
  b = new Int8Array(64); w = true; /** castling that is still possible: 1 and 2 white short and long, 4 and 8 black */ c = 15; /** the square a pawn just jumped over, if another pawn can take it there. -1 if none */ ep = -1; /** half moves since a pawn moved or something was taken */ half = 0; n = 1; k: [number, number] = [60, 4]; lo = 0; hi = 0;
  /** what is needed to take a move back */ private st: number[] = []; /** the keys of all positions before this one */ keys: number[] = [];
  constructor(fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    const [rows, side, castle, ep, half, n] = fen.split(' '); let i = 0; for (const ch of rows) { if (ch === '/') continue; if (ch >= '1' && ch <= '8') { i += Number(ch); continue; } const p = L.indexOf(ch.toUpperCase()); this.set(i, ch === ch.toUpperCase() ? p : -p); i++; }
    this.w = side !== 'b'; this.c = [...'KQkq'].reduce((s, q, j) => s | ((castle ?? '-').includes(q) ? 1 << j : 0), 0); this.ep = ep && ep !== '-' ? 'abcdefgh'.indexOf(ep[0]) + (8 - Number(ep[1])) * 8 : -1; this.half = Number(half ?? 0); this.n = Number(n ?? 1);
    if (this.ep >= 0 && !this.pawnNear(this.ep)) this.ep = -1; if (!this.w) this.flip(ZW); this.flip(ZC + this.c); if (this.ep >= 0) this.flip(ZE + (this.ep & 7));
  }
  private flip(i: number) { this.lo ^= Z[i * 2]; this.hi ^= Z[i * 2 + 1]; }
  private set(i: number, p: number) { const o = this.b[i]; if (o) this.flip((o + 6) * 64 + i); this.b[i] = p; if (p) { this.flip((p + 6) * 64 + i); if (p === 6) this.k[0] = i; else if (p === -6) this.k[1] = i; } }
  /** can a pawn of the side to move take on this empty square */
  private pawnNear(t: number) { const p = this.w ? 1 : -1, r = this.w ? t + 8 : t - 8, x = t & 7; return (x > 0 && this.b[r - 1] === p) || (x < 7 && this.b[r + 1] === p); }
  clone() { const q = new Chess('8/8/8/8/8/8/8/8 w - - 0 1'); q.b.set(this.b); q.w = this.w; q.c = this.c; q.ep = this.ep; q.half = this.half; q.n = this.n; q.k = [...this.k]; q.lo = this.lo; q.hi = this.hi; q.st = this.st.slice(); q.keys = this.keys.slice(); return q; }
  /** is this square attacked by white (or by black) */
  hit(i: number, white: boolean) {
    const b = this.b, s = white ? 1 : -1, x = i & 7, r = i + 8 * s; if (r >= 0 && r < 64 && ((x > 0 && b[r - 1] === s) || (x < 7 && b[r + 1] === s))) return true;
    for (const t of KN[i]) if (b[t] === 2 * s) return true; for (const t of KG[i]) if (b[t] === 6 * s) return true;
    for (let d = 0; d < 8; d++) for (const t of RAY[i][d]) { const p = b[t] * s; if (!b[t]) continue; if (p === 5 || p === (d < 4 ? 4 : 3)) return true; break; } return false;
  }
  check() { return this.hit(this.k[this.w ? 0 : 1], !this.w); }
  /** every move a piece can make, before we look at the king. caps: only the ones that take something or make a new queen */
  gen(o: M[] = [], caps = false): M[] {
    const { b, w } = this, s = w ? 1 : -1;
    for (let i = 0; i < 64; i++) { const p = b[i] * s; if (p <= 0) continue;
      if (p === 1) { const f = i - 8 * s, x = i & 7, last = w ? f < 8 : f > 55, put = (t: number) => { if (last) { o.push(mk(i, t, 5)); if (!caps) o.push(mk(i, t, 2), mk(i, t, 4), mk(i, t, 3)); } else o.push(mk(i, t)); };
        if (!b[f] && (!caps || last)) { put(f); if (!caps && i >> 3 === (w ? 6 : 1) && !b[f - 8 * s]) o.push(mk(i, f - 8 * s, 0, 1)); } for (const a of [-1, 1]) { if (a < 0 ? x === 0 : x === 7) continue; const t = f + a; if (b[t] * s < 0) put(t); else if (t === this.ep) o.push(mk(i, t, 0, 2)); } continue; }
      if (p === 2 || p === 6) for (const t of (p === 2 ? KN : KG)[i]) { const q = b[t] * s; if (q < 0 || (!q && !caps)) o.push(mk(i, t)); }
      if (p >= 3 && p <= 5) for (let d = p === 3 ? 4 : 0; d < (p === 4 ? 4 : 8); d++) for (const t of RAY[i][d]) { const q = b[t] * s; if (q > 0) break; if (q < 0 || !caps) o.push(mk(i, t)); if (q) break; }
      if (p === 6 && !caps && i === (w ? 60 : 4)) { const c = w ? this.c : this.c >> 2; if (c & 1 && !b[i + 1] && !b[i + 2] && !this.hit(i, !w) && !this.hit(i + 1, !w)) o.push(mk(i, i + 2, 0, 3)); if (c & 2 && !b[i - 1] && !b[i - 2] && !b[i - 3] && !this.hit(i, !w) && !this.hit(i - 1, !w)) o.push(mk(i, i - 2, 0, 3)); }
    } return o;
  }
  /** plays a move. False if it would leave the own king in check, then nothing has changed */
  make(m: M): boolean {
    const f = m & 63, t = (m >> 6) & 63, k = m >> 15, s = this.w ? 1 : -1, p = this.b[f], cap = k === 2 ? t + 8 * s : t; this.st.push(m, this.b[cap], this.c, this.ep, this.half); this.keys.push(this.lo, this.hi);
    this.half = p === s || this.b[cap] ? 0 : this.half + 1; if (this.b[cap]) this.set(cap, 0); this.set(f, 0); this.set(t, (m >> 12) & 7 ? ((m >> 12) & 7) * s : p); if (k === 3) { const r = t > f ? t + 1 : t - 2, q = t > f ? t - 1 : t + 1; this.set(q, this.b[r]); this.set(r, 0); }
    const c = this.c & KEEP[f] & KEEP[t]; if (c !== this.c) { this.flip(ZC + this.c); this.flip(ZC + c); this.c = c; } if (this.ep >= 0) this.flip(ZE + (this.ep & 7)); this.ep = -1; this.w = !this.w; this.flip(ZW); if (this.w) this.n++; if (k === 1) { const e = (f + t) >> 1; if (this.pawnNear(e)) { this.ep = e; this.flip(ZE + (e & 7)); } }
    if (this.hit(this.k[this.w ? 1 : 0], this.w)) { this.undo(); return false; } return true;
  }
  undo() {
    const st = this.st, half = st.pop()!, ep = st.pop()!, c = st.pop()!, cap = st.pop()!, m = st.pop()!, f = m & 63, t = (m >> 6) & 63, k = m >> 15; if (this.w) this.n--; this.w = !this.w; const s = this.w ? 1 : -1, p = (m >> 12) & 7 ? s : this.b[t];
    this.set(t, 0); this.set(f, p); if (cap) this.set(k === 2 ? t + 8 * s : t, cap); if (k === 3) { const r = t > f ? t + 1 : t - 2, q = t > f ? t - 1 : t + 1; this.set(r, this.b[q]); this.set(q, 0); } this.c = c; this.ep = ep; this.half = half; this.hi = this.keys.pop()!; this.lo = this.keys.pop()!; return m;
  }
  /** all legal moves, or only those of one square */
  moves(from = -1): M[] { return this.gen().filter((m) => { if (from >= 0 && (m & 63) !== from) return false; if (!this.make(m)) return false; this.undo(); return true; }); }
  private any() { for (const m of this.gen()) if (this.make(m)) { this.undo(); return true; } return false; }
  /** how often this exact position was on the board, with this time */
  seen() { let k = 1; for (let i = this.keys.length - 4, e = Math.max(0, this.keys.length - this.half * 2); i >= e; i -= 4) if (this.keys[i] === this.lo && this.keys[i + 1] === this.hi) k++; return k; }
  /** a lone king, a king with one knight or bishop, or bishops that all stand on one color: nobody can mate */
  bare() { let one = 0, bs = 0, col = -1; for (let i = 0; i < 64; i++) { const p = Math.abs(this.b[i]); if (!p || p === 6) continue; if (p === 1 || p > 3) return false; if (p === 2) { one++; continue; } bs++; const q = (i + (i >> 3)) & 1; if (col >= 0 && col !== q) return false; col = q; } return one + bs < 2 || one === 0; }
  end(): End | null { if (!this.any()) return this.check() ? 'mate' : 'stalemate'; if (this.bare()) return 'material'; if (this.half >= 100) return 'fifty'; return this.seen() > 2 ? 'repetition' : null; }
  /** the move in the usual notation: Nf3, exd5, O-O, e8=Q+ */
  san(m: M): string {
    const f = m & 63, t = (m >> 6) & 63, p = Math.abs(this.b[f]), cap = this.b[t] !== 0 || m >> 15 === 2; let s = '';
    if (m >> 15 === 3) s = t > f ? 'O-O' : 'O-O-O'; else if (p === 1) s = (cap ? 'abcdefgh'[f & 7] + 'x' : '') + square(t) + ((m >> 12) & 7 ? '=' + L[(m >> 12) & 7] : '');
    else { const same = this.gen().filter((q) => q !== m && ((q >> 6) & 63) === t && Math.abs(this.b[q & 63]) === p && this.make(q) && (this.undo(), true)).map((q) => q & 63), sq = square(f); s = L[p] + (!same.length ? '' : same.every((q) => (q & 7) !== (f & 7)) ? sq[0] : same.every((q) => q >> 3 !== f >> 3) ? sq[1] : sq) + (cap ? 'x' : '') + square(t); }
    if (!this.make(m)) return s; const c = this.check(); if (c) s += this.any() ? '+' : '#'; this.undo(); return s;
  }
  /** plays a move written in the usual notation. Returns it, or 0 if it is not legal here or not clear */
  read(s: string): M {
    const g = /^(?:(O-O-O|O-O)|([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=([NBRQ]))?)[+#]?$/.exec(s); if (!g) return 0; const [, castle, pc, file, rank, to, pro] = g, side = this.w ? 60 : 4, p = pc ? L.indexOf(pc) : 1, T = castle ? 0 : 'abcdefgh'.indexOf(to[0]) + (8 - Number(to[1])) * 8, want = pro ? L.indexOf(pro) : 0; let hit = 0;
    for (const m of this.gen()) { if (castle) { if (m >> 15 !== 3 || (m & 63) !== side || ((m >> 6) & 63) !== side + (castle === 'O-O' ? 2 : -2)) continue; } else { const f = m & 63; if (((m >> 6) & 63) !== T || Math.abs(this.b[f]) !== p || m >> 15 === 3 || ((m >> 12) & 7) !== want || (file && 'abcdefgh'[f & 7] !== file) || (rank && 8 - (f >> 3) !== Number(rank))) continue; } if (!this.make(m)) continue; this.undo(); if (hit) return 0; hit = m; }
    if (hit) this.make(hit); return hit;
  }
  /** the board the way the rest of the site knows it */
  get board(): Board { return Array.from(this.b, (p) => (p ? (p > 0 ? L[p] : L[-p].toLowerCase()) : '')); }
  fen() { let o = ''; for (let y = 0; y < 8; y++) { let e = 0; for (let x = 0; x < 8; x++) { const p = this.board[y * 8 + x]; if (!p) { e++; continue; } o += (e || '') + p; e = 0; } o += (e || '') + (y < 7 ? '/' : ''); } return `${o} ${this.w ? 'w' : 'b'} ${[...'KQkq'].filter((_, j) => this.c & (1 << j)).join('') || '-'} ${this.ep < 0 ? '-' : square(this.ep)} ${this.half} ${this.n}`; }
}
/** plays a whole move list. null if one move is not legal, or if somebody went on after the game was over */
export function replay(text: string): { g: Chess; moves: M[]; end: End | null } | null {
  const g = new Chess(), moves: M[] = [], l = text.split(' ').filter(Boolean); if (l.length > 1200) return null;
  for (const s of l) { if (g.half >= 100 || g.seen() > 2 || g.bare()) return null; const m = g.read(s); if (!m) return null; moves.push(m); } return { g, moves, end: g.end() };
}
