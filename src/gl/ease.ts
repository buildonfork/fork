export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** machined metal on a rail: strong start, long smooth braking, exact stop */
export const heavy = (x: number) => { x = clamp(x); const a = x * x * (3 - 2 * x), b = 1 - (1 - x) ** 4; return a + (b - a) * 0.72; };
/** falls and stops dead */
export const drop = (x: number) => { x = clamp(x); return x * x * x; };
export const seg = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
/** same speed at any frame rate */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
