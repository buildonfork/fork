'use client';
import { useEffect, useMemo, useRef } from 'react';
import { contour } from './contour';
/** Fine flowing lines behind a section. Put it first inside an element with position: relative. They draw themselves once, when they come into view, then stand still. Styles: .lines in globals.css */
export function Lines({ className = '', rows = 26, seed = 0 }: { className?: string; rows?: number; seed?: number }) {
  const ref = useRef<SVGSVGElement>(null), paths = useMemo(() => contour(rows, seed), [rows, seed]);
  useEffect(() => { const e = ref.current!, o = new IntersectionObserver(([x]) => { if (x.isIntersecting) { e.dataset.in = ''; o.disconnect(); } }, { threshold: 0.15 }); o.observe(e); return () => o.disconnect(); }, []);
  return <svg ref={ref} className={`lines ${className}`} viewBox="0 0 1600 600" preserveAspectRatio="xMidYMid slice" aria-hidden>{paths.map((d, i) => <path key={i} d={d} pathLength={1} style={{ transitionDelay: `${i * 35}ms` }} />)}</svg>;
}
