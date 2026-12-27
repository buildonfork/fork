import type { Tx } from '@/lib/chains';
/** One crown, one holder. Time is counted by the chain: every block you hold it adds the seconds of that block. */
export type Reign = { who: string; from: string; /** the block it was taken in */ n: number; /** the block it was taken away in, or null */ end: number | null };
/** all reigns, oldest first */
export function reigns(list: Tx[]): Reign[] { const o: Reign[] = []; for (const t of list) { if (!t.data.take) continue; const l = o[o.length - 1]; if (l && l.from === t.from) continue; if (l) l.end = t.n; o.push({ who: t.who, from: t.from, n: t.n, end: null }); } return o; }
/** seconds of one reign, counted only from block a on */
export const secs = (r: Reign, h: number, bt: number, a = 0) => Math.max(0, (r.end ?? h) - Math.max(r.n, a)) * bt;
export type Row = { who: string; from: string; s: number; times: number };
/** everybody who ever had it, longest first */
export function ladder(rs: Reign[], h: number, bt: number, a = 0): Row[] { const m = new Map<string, Row>(); for (const r of rs) { const s = secs(r, h, bt, a); if (s === 0 && (r.end ?? h) < a) continue; const q = m.get(r.from) ?? { who: r.who, from: r.from, s: 0, times: 0 }; q.s += s; if (r.n >= a) q.times++; m.set(r.from, q); } return [...m.values()].filter((q) => q.s > 0 || q.times > 0).sort((p, q) => q.s - p.s || (p.who < q.who ? -1 : 1)); }
/** the first block of today, UTC. timeOf only goes up, so we can search by halves */
export function firstToday(h: number, first: number, timeOf: (n: number) => number, now: number) { const day = Math.floor(now / 864e5) * 864e5; let a = first, b = h; while (a < b) { const m = (a + b) >> 1; if (timeOf(m) >= day) b = m; else a = m + 1; } return a; }
/** 31 becomes 0:31, 3700 becomes 1:01:40 */
export const clockOf = (s: number) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`; };
/** the same in words, for sentences */
export const words = (s: number) => { s = Math.floor(s); if (s < 60) return s === 1 ? '1 second' : `${s} seconds`; const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h${m ? ` ${m} min` : ''}` : s % 60 ? `${m} min ${s % 60} s` : `${m} min`; };
