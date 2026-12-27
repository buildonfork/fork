'use client';
import { useEffect, useRef, useState } from 'react'; import { height, useLive, watch, type Chain } from '@/lib/chains';
/** the newest block. The component draws again only when a new block lands */
export function useHeight(x: Chain) { useLive(); useEffect(() => { watch(x); const i = setInterval(() => watch(x), 2000); return () => clearInterval(i); }, [x]); return height(x); }
/** changes when something happened on a chain, or was sent by the visitor */
export const useActs = useLive;
export function useCalm() { const [c, set] = useState(false); useEffect(() => { const m = matchMedia('(prefers-reduced-motion: reduce)'), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return c; }
/** a clock for quiet motion, in seconds. Stops when the tab is hidden */
export function useFrame(fn: (dt: number, t: number) => void, on = true) { const now = useRef(fn); now.current = fn; useEffect(() => { if (!on) return; let r = 0, last = 0, t = 0; const f = (n: number) => { r = requestAnimationFrame(f); if (document.hidden) { last = 0; return; } const dt = last ? Math.min(0.1, (n - last) / 1000) : 0; last = n; t += dt; now.current(dt, t); }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r); }, [on]); }
