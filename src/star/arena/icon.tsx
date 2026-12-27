'use client';
import { useEffect, useRef } from 'react'; import { CROWN } from './model'; import { manPic, ready } from './flat'; import type { Pal } from '../art';
/** the crown of whoever leads a ladder, in the color of the text around it */
export function CrownIcon({ size = 16, title }: { size?: number; title?: string }) { return <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} style={{ flex: 'none' }}><path d={CROWN} /></svg>; }
/** one chess man as a small picture */
export function ManIcon({ p, pal, size }: { p: number; pal: Pal; size: number }) { const c = useRef<HTMLCanvasElement>(null); useEffect(() => { let on = true; void ready().then(() => { const e = c.current; if (!e || !on) return; const d = Math.min(3, devicePixelRatio || 1); e.width = e.height = Math.round(size * d); e.getContext('2d')!.drawImage(manPic(pal, p, size * d), 0, 0); }); return () => { on = false; }; }, [p, pal, size]); return <canvas ref={c} style={{ width: size, height: size }} aria-hidden />; }
