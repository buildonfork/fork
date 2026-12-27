import './vote.css'; import type { Poll } from '@/lib/votes';
/** what the front page and the vote page share. No sign in here, so the front page stays light */
const W = 1200, H = 40;
/** the same fine lines as the road in the banner */
const LINES = Array.from({ length: 8 }, (_, r) => { let d = ''; for (let x = 0; x <= W; x += 12) d += `${x ? 'L' : 'M'}${x} ${(3 + r * 4.85 + 1.9 * Math.sin(x / 92 + r * 0.42) + 1.1 * Math.sin(x / 37 + r * 0.8)).toFixed(1)}`; return d; }).join('');
const Rake = () => <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden><path d={LINES} vectorEffect="non-scaling-stroke" /></svg>;
/** a row of cream lines. Two layers move against each other, so the lines stand still and only their end moves */
export function Fill({ part }: { part: number }) { const p = Math.max(0, Math.min(1, part || 0)) * 100; return <span className="rake" aria-hidden><Rake /><span style={{ transform: `translateX(${p - 100}%)` }}><span style={{ transform: `translateX(${100 - p}%)` }}><Rake /></span></span></span>; }

export const open = (p: Poll, t: number) => t < p.ends;
/** the choices with the most votes, none if nobody voted */
export const lead = (p: Poll): number[] => { const top = Math.max(0, ...p.counts); return top ? p.choices.flatMap((_, i) => (p.counts[i] === top ? [i] : [])) : []; };
const two = (n: number) => String(n).padStart(2, '0');
export const leftSay = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return d ? `${d} ${d === 1 ? 'day' : 'days'} ${h} h left` : h ? `${h} h ${two(m)} min left` : `${m}:${two(s % 60)} left`; };
