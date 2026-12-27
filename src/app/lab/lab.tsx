'use client';
import { useEffect, useRef } from 'react';
export default function Lab() {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { (async () => {
    const q = new URLSearchParams(location.search), { Engine } = await import('@/gl/engine'), { Home } = await import('@/gl/home');
    const e = await Engine.create(c.current!, { webgl: q.has('gl') }); e.resize(innerWidth, innerHeight); if (q.has('core')) { const { CoreScene } = await import('@/gl/portrait'), k = new CoreScene({ wide: q.has('wide') }); k.set(q.get('core') ?? '', q.has('mine')); e.current = k; e.frozen = 0; for (let i = 0; i < 90; i++) k.update(e, 0, 1 / 30); k.t = 0; e.draw(0); Object.assign(window, { E: e, ready: true }); return; } const h = new Home(e, { phone: innerWidth < 760, skip: q.has('skip') }); h.name = q.get('n') ?? ''; if (q.has('live')) { e.setScene(h); } else { e.current = h; e.frozen = 0; }
    addEventListener('pointermove', (v) => { h.px = v.clientX; h.py = v.clientY; h.over = true; }); Object.assign(window, { E: e, H: h, ready: true });
  })().catch((x) => { console.error(x); Object.assign(window, { ready: true }); }); }, []);
  return <canvas ref={c} style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh' }} />;
}
