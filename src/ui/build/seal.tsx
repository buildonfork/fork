import { useMemo } from 'react';
/** The picture of an app: hills under a moon, drawn from its fingerprint. The same app always looks the same, no two look alike */
const W = 320, H = 200, ROWS = 17;
function dice(hash: string) { let s = 0x9e3779b9; for (let i = 0; i < hash.length; i += 8) s = Math.imul(s ^ parseInt(hash.slice(i, i + 8), 16), 0x85ebca6b) ^ (s >>> 13); return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function sealOf(id: string) {
  const r = dice(id || '5aXK'), pick = (a: number, z: number) => a + r() * (z - a), moon = { x: pick(70, 250), y: pick(50, 78), r: pick(24, 40) }, hills = Array.from({ length: 2 + Math.floor(r() * 2) }, () => ({ x: pick(20, 300), w: pick(38, 90), h: pick(34, 82) })), a = [pick(0, 7), pick(0, 7), pick(0, 7)], lean = pick(-7, 7);
  const rows = Array.from({ length: ROWS }, (_, k) => { const u = k / (ROWS - 1); let d = ''; for (let x = -8; x <= W + 8; x += 4) { let y = 122 + k * 7.4; for (const h of hills) y -= h.h * (1 - u * 0.86) * Math.exp(-(((x - h.x - lean * k) / h.w) ** 2) * (1.7 - u * 0.7)); y -= 5 * Math.sin(x / 41 + a[0] + k * 0.24) + 2.6 * Math.sin(x / 17 + a[1] + k * 0.4) * u + 3 * Math.sin(x / 90 + a[2]); d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`; } return d; });
  return { moon, rows };
}
export function Seal({ id, className = '' }: { id: string; className?: string }) {
  const { moon, rows } = useMemo(() => sealOf(id), [id]);
  return <svg className={'seal ' + className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden><path className="seal-sky" d={`M0 0H${W}V${H}H0Z`} /><circle cx={moon.x} cy={moon.y} r={moon.r} />{rows.map((d, i) => <g key={i} style={{ opacity: 0.94 - i * 0.036 }}><path className="seal-body" d={`${d}V${H + 20}H-8Z`} /><path className="seal-line" d={d} /></g>)}</svg>;
}
