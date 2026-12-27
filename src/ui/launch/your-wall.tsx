'use client';
import '@/star/star.css'; import { useEffect, useRef, type CSSProperties } from 'react'; import { SIDE, TILES, artCanvas, palOfArt, palVars, rgb, type Art } from '@/star/art'; import type { L } from './state'; import { num } from '@/lib/chains';

const OFF = [31, 31, 29], ints = (h: string) => rgb(h).map((v) => Math.round(v * 255));
/** when a tile turns: a line runs over the wall from one corner to the other, not perfectly straight */
const WHEN = Float32Array.from({ length: TILES }, (_, i) => { const x = i % SIDE, y = Math.floor(i / SIDE); return ((x + y) / (2 * SIDE - 2)) * 0.8 + (((x * 73) ^ (y * 151)) % 16) / 170; });
/** The first tiles of the chain, before the chain runs. Every tile is one square, and they turn one by one when the picture changes */
export function Tiles({ art, on = true, slow }: { art: Art; on?: boolean; slow?: boolean }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), now = useRef<Uint8ClampedArray | null>(null), draw = useRef<(() => void) | null>(null), pal = palOfArt(art);
  useEffect(() => {
    const e = box.current!, c = cv.current!, small = document.createElement('canvas'); small.width = small.height = SIDE; const sg = small.getContext('2d')!, img = sg.createImageData(SIDE, SIDE);
    const cols = art.colors.map(ints), light = ints(pal.light), to = new Uint8ClampedArray(TILES * 3); for (let i = 0; i < TILES; i++) to.set(on ? (cols[art.px[i]] ?? cols[0]) : OFF, i * 3);
    const from = now.current ?? (slow ? to.map((_, i) => OFF[i % 3]) : to), cur = (now.current = from.slice()), dur = slow ? 900 : 420; let raf = 0, t0 = 0;
    const put = () => { const d = Math.min(3, devicePixelRatio || 1), t = Math.max(1, Math.floor((Math.min(e.clientWidth, e.clientHeight) * d) / SIDE)), n = t * SIDE; if (c.width !== n) { c.width = c.height = n; c.style.width = c.style.height = n / d + 'px'; } const g = c.getContext('2d')!; for (let i = 0; i < TILES; i++) { img.data[i * 4] = cur[i * 3]; img.data[i * 4 + 1] = cur[i * 3 + 1]; img.data[i * 4 + 2] = cur[i * 3 + 2]; img.data[i * 4 + 3] = 255; } sg.putImageData(img, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, n, n); if (t > 2) { g.fillStyle = pal.deep; g.globalAlpha = t > 6 ? 0.34 : 0.17; for (let i = 0; i <= SIDE; i++) { g.fillRect(i * t - (i === SIDE ? 1 : 0), 0, 1, n); g.fillRect(0, i * t - (i === SIDE ? 1 : 0), n, 1); } g.globalAlpha = 1; } };
    draw.current = put; const step = (T: number) => { t0 ||= T; const p = (T - t0) / dur; for (let i = 0; i < TILES; i++) { const q = (p - WHEN[i]) / 0.1; if (q < 0) continue; for (let k = 0; k < 3; k++) { const j = i * 3 + k; cur[j] = q >= 1 || from[j] === to[j] ? to[j] : to[j] + (light[k] - to[j]) * 0.75 * (1 - q); } } put(); if (p < 1.02) raf = requestAnimationFrame(step); else { cur.set(to); put(); } };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from.every((v, i) => v === to[i])) { cur.set(to); put(); } else raf = requestAnimationFrame(step);
    const r = new ResizeObserver(() => draw.current?.()); r.observe(e); return () => { cancelAnimationFrame(raf); r.disconnect(); };
  }, [art, on, slow, pal]);
  return <div className="lw-pic" ref={box}><canvas ref={cv} aria-hidden /></div>;
}
/** while you fill in the form: the name plate of the chain, and its wall */
export function Look({ l, over }: { l: L; over: boolean }) {
  const { f, art } = l, pic = useRef<HTMLCanvasElement>(null), title = f.name.trim(), links = [f.x && 'X', f.telegram && 'Telegram', f.discord && 'Discord', f.website.replace(/^https:\/\//, '')].filter(Boolean); useEffect(() => { pic.current?.getContext('2d')?.drawImage(artCanvas(art), 0, 0); }, [art]);
  return <section className="lwall llook dark" aria-label="Your chain"><div className="lw-bar"><b>Your chain</b><span className="sp" /><span className="soft">The Wall starts with your picture</span></div>
    <div className="star-win lw-win" style={palVars(palOfArt(art))} data-over={over || undefined}><div className="lw-in"><Tiles art={art} /><div className="lw-say">{over ? <><h2>Let go of it here.</h2><p>Your picture gives the whole chain its colors.</p></> : <><div className="ll-id"><canvas ref={pic} width={SIDE} height={SIDE} aria-hidden /><div><h2 style={{ '--n': Math.max(7, (title || 'Your chain').length) } as CSSProperties} data-none={!title || undefined}>{title || 'Your chain'}</h2><span className="mono">{l.ticker || 'TICKER'}</span></div></div><p data-none={!f.about || undefined}>{f.about || f.message || 'Your sentence stands here.'}</p>{links.length > 0 && <p className="ll-links">{links.map((t) => <span key={t}>{t}</span>)}</p>}<dl><div><dt>Starts</dt><dd>{l.par ? `as a fork of ${l.par.name}, at block ${num(Number(f.at) || 0)}` : 'new, with block 1'}</dd></div><div><dt>Blocks</dt><dd>every {f.speed} {f.speed === 1 ? 'second' : 'seconds'}</dd></div><div><dt>Apps</dt><dd>The Crown and The Wall</dd></div></dl></>}</div></div></div></section>;
}
/** the wall, dark until the chain runs */
export function YourWall({ l }: { l: L }) {
  const live = l.run === 'done' || l.log.length > 1;
  return <section className="lwall dark" aria-label="The Wall"><div className="lw-bar"><b>The Wall</b><span className="soft">on {l.f.name}</span><span className="sp" /><span className="mono soft nw lw-size">64 × 64</span></div><div className="star-win lw-win" style={palVars(palOfArt(l.art))} data-off={!live || undefined}><div className="lw-in"><Tiles art={l.art} on={live} slow /><div className="lw-say" role="status"><h2>{live ? 'Your wall is open.' : 'Still dark.'}</h2><p>{live ? 'Anyone can paint a tile now.' : 'It opens with your first block.'}</p></div></div></div></section>;
}
