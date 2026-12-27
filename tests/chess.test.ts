import { describe, expect, it } from 'vitest'; import { Chess, START, all, legal, mKind, mPro, play, reply, replay, square, state, type Board } from '../src/lib/chess';
it('knows the 20 first moves, and 400 pairs', () => { const a = all(START, true); expect(a.length).toBe(20); expect(a.reduce((s, m) => s + all(play(START, m), false).length, 0)).toBe(400); });
it('sees mate and does not leave the king in check', () => { let b: Board = START; for (const [f, t] of [[53, 45], [12, 28], [54, 38], [3, 39]]) b = play(b, { from: f, to: t }); expect(state(b, true)).toBe('mate'); expect(legal(START, 0)).toEqual([]); expect(reply(START)).not.toBeNull(); });

/** counts every possible game of d half moves. The right numbers are known, so one wrong rule shows at once */
const perft = (g: Chess, d: number): number => { let n = 0; for (const m of g.gen()) if (g.make(m)) { n += d > 1 ? perft(g, d - 1) : 1; g.undo(); } return n; };
describe('the whole game', () => {
  it.each([
    ['the start', undefined, [20, 400, 8902, 197281]],
    ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['an end game with en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['promotions and castling', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['checks and pins', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ])('perft: %s', (_, fen, want) => { const g = new Chess(fen), f = g.fen(), k = [g.lo, g.hi]; want.forEach((n, i) => expect(perft(g, i + 1)).toBe(n)); expect(g.fen()).toBe(f); expect([g.lo, g.hi]).toEqual(k); });
  const go = (l: string, fen?: string) => { const g = new Chess(fen); for (const s of l.split(' ')) expect(g.read(s), s).toBeGreaterThan(0); return g; };
  it('castles both ways, and not through check', () => {
    const g = go('e4 e5 Nf3 Nc6 Bc4 Nf6'); expect(g.moves(60).map((m) => g.san(m)).sort()).toEqual(['Ke2', 'Kf1', 'O-O']); g.read('O-O'); expect([g.b[62], g.b[61], g.b[63]]).toEqual([6, 4, 0]);
    const h = new Chess('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'); expect(h.read('O-O-O')).toBeGreaterThan(0); expect(h.fen()).toBe('2kr3r/8/8/8/8/8/8/R3K2R w KQ - 1 2');
    for (const f of ['4k3/8/8/8/8/5r2/8/4K2R w K - 0 1', '4k3/8/8/8/8/4r3/8/4K2R w K - 0 1', '4k3/8/8/8/8/6r1/8/4K2R w K - 0 1', '4k3/8/8/8/8/8/8/4K2R w - - 0 1', '4k3/8/8/8/8/8/8/4KB1R w K - 0 1']) expect(new Chess(f).read('O-O'), f).toBe(0);
    expect(new Chess('1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1').read('O-O-O')).toBeGreaterThan(0); /* the rook may pass an attacked square, the king may not */
    const r = go('Rh7 Rg8 Rh1 Rh8', '4k2r/8/8/8/8/8/8/4K2R w Kk - 0 1'); expect(r.read('O-O')).toBe(0);
  });
  it('takes en passant, only at once, and only if the king stays covered', () => {
    const g = go('e4 a6 e5 d5'); const m = g.read('exd6'); expect(mKind(m)).toBe(2); expect(g.b[27]).toBe(0); expect(g.b[19]).toBe(1); g.undo(); expect(g.b[27]).toBe(-1);
    expect(go('e4 a6 e5 d5 a3 a5').read('exd6')).toBe(0); const p = new Chess('8/8/8/K2pP2q/8/8/8/7k w - d6 0 2'); expect(p.ep).toBe(19); expect(p.read('exd6')).toBe(0);
  });
  it('promotes to the piece you choose', () => { const g = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1'), l = g.moves(8); expect(l.map((m) => g.san(m)).sort()).toEqual(['a8=B', 'a8=N', 'a8=Q', 'a8=R']); const m = g.read('a8=N'); expect(mPro(m)).toBe(2); expect(g.b[0]).toBe(2); expect(new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1').read('a8')).toBe(0); });
  it('knows every end', () => {
    expect(go('f3 e5 g4 Qh4#').end()).toBe('mate'); expect(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').end()).toBe('stalemate');
    expect(go('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1').end()).toBeNull(); expect(go('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8').end()).toBe('repetition');
    expect(new Chess('8/8/4k3/8/8/4K3/8/R7 w - - 99 90').end()).toBeNull(); expect(go('Ra2', '8/8/4k3/8/8/4K3/8/R7 w - - 99 90').end()).toBe('fifty'); expect(go('Ra8#', '7k/8/6K1/8/8/8/8/R7 w - - 99 90').end()).toBe('mate');
    for (const [f, e] of [['8/8/4k3/8/8/4K3/8/8', 'material'], ['8/8/4k3/8/8/4K1N1/8/8', 'material'], ['8/8/4kb2/8/8/4K1B1/8/8', 'material'], ['8/8/4k1b1/8/8/4K1B1/8/8', null], ['8/8/4kn2/8/8/4K1N1/8/8', null], ['8/8/4k3/8/8/4K1P1/8/8', null]]) expect(new Chess(f + ' w - - 0 1').end(), f!).toBe(e);
  });
  it('castling rights and en passant count for repetition', () => { const g = go('e4 e5 Ke2 Ke7 Ke1 Ke8 Ke2 Ke7 Ke1 Ke8'); expect(g.seen()).toBe(2); expect(g.end()).toBeNull(); });
  it('writes and reads the usual notation', () => {
    const g = new Chess('4k3/8/8/8/R6R/8/8/4K3 w - - 0 1'); expect(g.moves().map((m) => g.san(m))).toEqual(expect.arrayContaining(['Rad4', 'Rhd4', 'Ra8+', 'Rh8+'])); expect(g.read('Rd4')).toBe(0);
    const v = new Chess('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1'); expect(v.moves().map((m) => v.san(m))).toEqual(expect.arrayContaining(['R1a3', 'R5a3'])); const q = new Chess('8/7k/8/8/Q2Q4/8/8/Q3K3 w - - 0 1'); expect(q.moves().map((m) => q.san(m))).toEqual(expect.arrayContaining(['Qa4d1', 'Q1d1', 'Qdd1']));
    // two hundred random half moves: what is written can be read again, and gives the same place
    let s = 7; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, h = new Chess(); for (let i = 0; i < 200 && !h.end(); i++) { const l = h.moves(), m = l[Math.floor(r() * l.length)], t = h.san(m), c = h.clone(); expect(c.read(t), t).toBe(m); h.make(m); expect(c.fen()).toBe(h.fen()); expect(new Chess(h.fen()).fen()).toBe(h.fen()); }
  });
  it('replays a list, and refuses one that is not legal or goes on after the end', () => { expect(replay('f3 e5 g4 Qh4#')?.end).toBe('mate'); expect(replay('e4 e5')?.end).toBeNull(); expect(replay('e4 e5 Ke3')).toBeNull(); expect(replay('f3 e5 g4 Qh4# a3')).toBeNull(); expect(replay('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8 e4')).toBeNull(); expect(replay('<b>')).toBeNull(); });
  it('gives the plain board back', () => { const g = new Chess(); expect(g.board).toEqual(START); g.read('e4'); expect(g.board).toEqual(play(START, { from: 52, to: 36 })); expect(square(36)).toBe('e4'); });
});
