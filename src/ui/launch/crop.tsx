'use client';
import { useEffect, useMemo, useRef, useState } from 'react'; import { Dialog } from '../parts'; import { SIDE, artCanvas, type Art } from '@/star/art'; import { cutPicture, inside, least, middle, type Cut, type Source } from './read-picture';
/** Choose the part of a picture: drag to move, slide, pinch or scroll to zoom. The small one next to it shows the real tiles */
export function Crop({ src, start, onDone, onClose }: { src: Source; start: Cut | null; onDone: (art: Art, cut: Cut) => void; onClose: () => void }) {
  const [cut, setCut] = useState<Cut>(() => inside(src, start ?? middle(src))), box = useRef<HTMLCanvasElement>(null), mini = useRef<HTMLCanvasElement>(null), art = useRef<Art | null>(null), hands = useRef(new Map<number, { x: number; y: number }>()), whole = Math.min(src.width, src.height), min = least(src), /** 0 = all of it, 1 = as close as it goes */ zoom = min < whole ? Math.log(whole / cut.size) / Math.log(whole / min) : 0;
  const side = () => box.current?.getBoundingClientRect().width || 1;
  /** a new size, and the point under (fx, fy), 0 to 1, stays where it is */
  const scale = (size: number, fx = 0.5, fy = 0.5) => setCut((c) => { const n = Math.max(min, Math.min(whole, size)); return inside(src, { size: n, x: c.x + (c.size - n) * fx, y: c.y + (c.size - n) * fy }); });
  const move = (dx: number, dy: number) => setCut((c) => inside(src, { ...c, x: c.x + dx * c.size, y: c.y + dy * c.size }));
  useEffect(() => { const id = requestAnimationFrame(() => { const c = box.current, m = mini.current; if (!c || !m) return; const n = Math.round(Math.min(900, side() * Math.min(2, devicePixelRatio || 1))); if (c.width !== n) c.width = c.height = n; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, n, n); g.drawImage(src, cut.x, cut.y, cut.size, cut.size, 0, 0, n, n); art.current = cutPicture(src, cut); m.getContext('2d')!.drawImage(artCanvas(art.current), 0, 0); }); return () => cancelAnimationFrame(id); }, [src, cut]);
  // the page must not scroll while somebody zooms with the wheel
  const live = useRef(scale); live.current = scale; const now = useRef(cut); now.current = cut;
  useEffect(() => { const c = box.current; if (!c) return; const wheel = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); live.current(now.current.size * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) / 260), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }; c.addEventListener('wheel', wheel, { passive: false }); return () => c.removeEventListener('wheel', wheel); }, []);
  const drag = (e: React.PointerEvent) => {
    const h = hands.current, was = h.get(e.pointerId); if (!was) return; const s = side(), others = [...h].filter(([k]) => k !== e.pointerId).map(([, v]) => v), next = { x: e.clientX, y: e.clientY }; h.set(e.pointerId, next);
    if (!others.length) { move(-(next.x - was.x) / s, -(next.y - was.y) / s); return; }
    // two fingers: the distance is the zoom, the middle between them stays
    const o = others[0], a = Math.hypot(was.x - o.x, was.y - o.y), b = Math.hypot(next.x - o.x, next.y - o.y), r = box.current!.getBoundingClientRect(); if (a > 8 && b > 8) scale(now.current.size * (a / b), ((next.x + o.x) / 2 - r.left) / s, ((next.y + o.y) / 2 - r.top) / s);
  };
  const up = (e: React.PointerEvent) => { hands.current.delete(e.pointerId); };
  const keys = (e: React.KeyboardEvent) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); move(d[0] * 0.04, d[1] * 0.04); } else if (e.key === '+' || e.key === '=') scale(cut.size / 1.15); else if (e.key === '-') scale(cut.size * 1.15); };
  const done = () => onDone(cutPicture(src, cut), cut), small = useMemo(() => whole < SIDE, [whole]);
  return <Dialog title="Crop your picture" onClose={onClose}><div className="crop"><canvas ref={box} className="crop-box" tabIndex={0} data-first role="application" aria-label="Your picture. Drag to move it, or use the arrow keys. Plus and minus zoom." onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} />
    <div className="crop-side"><figure><canvas ref={mini} width={SIDE} height={SIDE} aria-hidden /><figcaption>On your chain: 64 by 64 tiles, up to 8 colors</figcaption></figure>
      <label className="crop-zoom"><span className="label">Zoom</span><input type="range" min={0} max={100} step={1} value={Math.round(zoom * 100)} disabled={min >= whole} onChange={(e) => scale(whole * (min / whole) ** (Number(e.target.value) / 100))} /></label>{small && <p className="help">This picture is very small, so it can’t be zoomed.</p>}
      <div className="crop-do"><button type="button" className="btn" onClick={done}>Use this picture</button><button type="button" className="btn alt" onClick={() => setCut(inside(src, middle(src)))}>Reset</button></div></div></div></Dialog>;
}
