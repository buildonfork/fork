'use client';
import { begin } from '@/lib/chains';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'; import { createPortal } from 'react-dom';
import { useSite } from './site';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** ticks on a steady beat; 0 while the page is still being prepared on the server */
/** also starts the clock: only from inside a page that is already on screen, so server and browser agree on the first frame */
export function useTick(ms: number) { const [t, set] = useState(0); useEffect(() => { begin(); set(Date.now()); const i = setInterval(() => { if (!document.hidden) set(Date.now()); }, ms); return () => clearInterval(i); }, [ms]); return t; }
export const useMounted = () => useSyncExternalStore(() => () => {}, () => true, () => false);

export function Rail<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; t: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null), [b, set] = useState({ left: 3, width: 0 });
  const fit = useCallback(() => { const e = ref.current?.querySelector<HTMLElement>('[aria-pressed=true]'); set(e ? { left: e.offsetLeft, width: e.offsetWidth } : { left: 3, width: 0 }); }, []);
  useIso(() => { fit(); const r = new ResizeObserver(fit); if (ref.current) { r.observe(ref.current); /* the buttons can change without the row: a font that arrives, a phone turned */ ref.current.querySelectorAll('button').forEach((e) => r.observe(e)); } return () => r.disconnect(); }, [fit, value, options.length]);
  return <div className="rail" role="group" aria-label={label} ref={ref}><i style={b} />{options.map((o) => <button key={o.v} type="button" aria-pressed={o.v === value} onClick={(e) => { onChange(o.v); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>{o.t}</button>)}</div>;
}
/** numbers that turn like a mechanical counter */
export function Odo({ value }: { value: number | string }) {
  const s = String(value); return <span className="odo" aria-label={s} role="text">{[...s].map((c, i) => /\d/.test(c) ? <b key={s.length - i} aria-hidden style={{ transform: `translateY(${-1.2 * Number(c)}em)` }}>{Array.from({ length: 10 }, (_, d) => <span key={d}>{d}</span>)}</b> : <b key={s.length - i} aria-hidden><span>{c}</span></b>)}</span>;
}
export function Term({ children, is }: { children: ReactNode; is: string }) { const id = useId(); return <span className="term" tabIndex={0} aria-describedby={id}>{children}<span role="tooltip" id={id}>{is}</span></span>; }
export function Copy({ text, label = 'Copy' }: { text: string; label?: string }) { const [ok, set] = useState(false); return <button type="button" className="copy" onClick={async () => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); } set(true); setTimeout(() => set(false), 1400); }}>{ok ? 'Copied' : label}</button>; }

export type Lang = 'toml' | 'json' | 'ts' | 'rust' | 'sh' | 'text';
function paint(l: string): ReactNode {
  const m = l.match(/^(\s*)(#|\/\/)(.*)$/); if (m) return <span className="c">{l}</span>;
  return l.split(/("(?:[^"\\]|\\.)*")/g).map((p, i) => (i % 2 ? <span className="s" key={i}>{p}</span> : <span className="k" key={i}>{p}</span>));
}
/** marks: line text or index → 'new' | 'old' */
export function Code({ code, title, lang = 'text', mark, bar = true, max, children }: { code: string; title?: ReactNode; lang?: Lang; mark?: (l: string, i: number) => 'new' | 'old' | undefined; bar?: boolean; max?: number; children?: ReactNode }) {
  const lines = code.replace(/\n$/, '').split('\n');
  return <div className="code dark" data-lang={lang}>{bar && <div className="bar"><span>{title}</span><span className="sp" /><Copy text={code} />{children}</div>}<pre tabIndex={0} aria-label={typeof title === 'string' ? title : 'code'} style={max ? { maxHeight: max } : undefined}>{lines.map((l, i) => <span key={i} className={'ln ' + (mark?.(l, i) ?? '')}>{paint(l) || ' '}</span>)}</pre></div>;
}
export type Source = { title: string; lang: Lang; code: string };
/** “Show the code”: turns its part of the page around and shows what is behind it */
export function Flip({ source, children, className = '', min = 180 }: { source: () => Source; children: ReactNode; className?: string; min?: number }) {
  const { source: on } = useSite(), [back, setBack] = useState(false), [s, setS] = useState('set'), ref = useRef<HTMLDivElement>(null), [h, setH] = useState(0), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; if (!on) return; } if (on === back) return; if (on) setH(ref.current?.offsetHeight ?? 0); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (calm) { setBack(on); return; } setS('out'); const a = setTimeout(() => { setBack(on); setS('in'); requestAnimationFrame(() => requestAnimationFrame(() => setS('set'))); }, 210); return () => { clearTimeout(a); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const src = back ? source() : null, H = Math.max(min, h);
  return <div className={'flip ' + className} data-s={s} ref={ref}><div>{src ? <div style={{ minHeight: H }}><Code {...src} max={Math.max(260, H - 42)} /></div> : children}</div></div>;
}
/** open windows, the newest last. Only the newest one listens to keys, and the page behind them stands still */
const open: HTMLElement[] = []; let was0 = ''; export const windowOpen = () => open.length > 0;
/** makes an element a window: above everything (also above an app in full screen), keys stay inside, Escape closes it, and the focus goes back to where it was */
export function useWindow(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => { const d = ref.current!, was = document.activeElement as HTMLElement | null, root = document.documentElement, f = () => [...d.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter((e) => e.getClientRects().length > 0);
    if (!open.length) { was0 = root.style.overflow; root.style.overflow = 'hidden'; } open.push(d); if ('showPopover' in d) { d.setAttribute('popover', 'manual'); d.showPopover(); }
    (d.querySelector<HTMLElement>('[data-first]') ?? f()[0])?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (open[open.length - 1] !== d) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current(); } if (e.key === 'Tab') { const l = f(), a = l[0], z = l[l.length - 1], at = document.activeElement; if (!d.contains(at)) { e.preventDefault(); a?.focus(); } else if (e.shiftKey && at === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && at === z) { e.preventDefault(); a.focus(); } } };
    document.addEventListener('keydown', k, true);
    return () => { document.removeEventListener('keydown', k, true); open.splice(open.indexOf(d), 1); if (!open.length) root.style.overflow = was0; if (d.isConnected && d.hasAttribute('popover')) { d.hidePopover(); d.removeAttribute('popover'); } if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true }); };
  }, [ref]);
}
export function Dialog(p: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) { return typeof document === 'undefined' ? null : createPortal(<Window {...p} />, document.body); }
function Window({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), id = useId(); useWindow(ref, onClose);
  return <div className="veil" ref={ref} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={'dlg' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby={id}><header><h3 id={id}>{title}</h3><button className="icon" onClick={onClose} aria-label="Close"><X /></button></header><div className="in">{children}</div></div></div>;
}
const I = ({ d, size = 18 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden><path d={d} /></svg>;
export const X = () => <I d="M4 4l10 10M14 4L4 14" />, Down = () => <I d="M9 3v12M4 10l5 5 5-5" />, Search = () => <I d="M8 13A5 5 0 1 0 8 3a5 5 0 0 0 0 10zM12 12l3.5 3.5" />, Menu = () => <I d="M2 6h14M2 12h14" />, Warn = () => <I d="M9 2.5L16 15H2zM9 7v4M9 12.4v1" />, Check = () => <I d="M3 9.5l4 4 8-9" />, Arrow = () => <I d="M3 9h12M10 4l5 5-5 5" size={16} />, Back = () => <I d="M15 9H3M8 4L3 9l5 5" size={16} />, SoundOn = () => <I d="M3 7v4h3l4 3V4L6 7zM12.5 6.5a4 4 0 0 1 0 5M14.5 4.5a7 7 0 0 1 0 9" />, SoundOff = () => <I d="M3 7v4h3l4 3V4L6 7zM12.5 7l4 4M16.5 7l-4 4" />, Again = () => <I d="M14.5 6.5A6 6 0 1 0 15 10M15 3v4h-4" />;
/** one place for empty, loading and error, so they look the same everywhere */
export function State({ kind, title, text, action, dark, top }: { top?: boolean; kind: 'empty' | 'error' | 'loading'; title: string; text: string; action?: ReactNode; dark?: boolean }) {
  return <div className={'state' + (dark ? ' dark' : '')} role={kind === 'error' ? 'alert' : 'status'}>{kind === 'error' && <Warn />}{kind === 'loading' ? <Engraving text={title} /> : top ? <h1>{title}</h1> : <h3>{title}</h3>}<p className="soft" style={{ maxWidth: '34em' }}>{text}</p>{action}</div>;
}
/** loading: a plate being engraved */
export function Engraving({ text }: { text: string }) { return <div className="engr mono" aria-label={text} style={{ background: 'var(--ink)', color: 'var(--on-ink)', padding: '14px 18px', borderRadius: 2, fontSize: 15, width: 'min(340px,100%)' }}><span style={{ display: 'inline-block', animation: 'engrave 1.5s steps(24) infinite', overflow: 'hidden', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>{text}</span><style>{'@keyframes engrave{0%{width:0}75%,100%{width:100%}}'}</style></div>; }
