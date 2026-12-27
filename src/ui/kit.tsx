'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react'; import Link from 'next/link';
import { stage } from '@/gl/stage'; import type { CoreScene } from '@/gl/portrait'; import { Flip, State, useMounted, useTick } from './parts'; import { useSite } from './site';
import { allChains, begin, chain, height, hold, net, noSuch, num, retry, useLive, usedToday, type Chain } from '@/lib/chains'; import { useFuel } from '@/lib/fuel'; import { sfx } from '@/lib/sound';

export const useLaunched = useLive;
/** a chain by its name. "wait" until the server has answered */
export function useChain(slug: string): Chain | 'wait' | null { useLive(); const m = useMounted(); useEffect(() => { begin(); return hold(slug); }, [slug]); const c = m ? chain(slug) : undefined; return c ?? (m && (net() === 'off' || (net() === 'on' && noSuch(slug))) ? null : 'wait'); }

/** the chain server can't be reached, with a way to ask again */
export function Unreachable({ top, dark }: { top?: boolean; dark?: boolean }) { return <State top={top} dark={dark} kind="error" title="The chain server can’t be reached." text="Nothing is lost, the blocks are kept there. Try again in a moment." action={<button className="btn" onClick={() => retry()}>Try again</button>} />; }
/** real data, or a calm word about why there is none. none: the server answered, and there is nothing yet */
export function Gate({ what, empty, none, children, dark, top }: { what: string; top?: boolean; none?: boolean; empty: { title: string; text: string; action?: ReactNode }; children: ReactNode; dark?: boolean }) {
  useLive(); const m = useMounted(), s = m ? net() : 'wait', have = m && allChains().length > 0; useEffect(() => { begin(); }, []);
  if (s === 'off' && !have) return <Unreachable top={top} dark={dark} />;
  if (s === 'wait' && !have) return <State kind="loading" title={`loading ${what}`} text="One moment." dark={dark} />;
  if (none || !have) return <State top={top} dark={dark} kind="empty" title={empty.title} text={empty.text} action={empty.action} />;
  return <>{children}</>;
}
export const Height = ({ x }: { x: Chain }) => { useTick(x.blockTime * 500); return <>{num(height(x))}</>; };
export function NoChain({ slug }: { slug: string }) { useLive(); if (net() === 'off') return <div className="wrap page"><Unreachable top /></div>; return <div className="wrap page"><Flip source={() => ({ title: `GET /c/${slug}`, lang: 'json', code: JSON.stringify({ error: 'no such chain' }, null, 2) })}><State top kind="empty" title={`There is no chain called ${slug}.`} text="The name is still free. You can start it now." action={<div className="row"><Link className="btn" href={`/launch?name=${encodeURIComponent(slug)}`}>Start {slug}</Link><Link className="btn alt" href="/chains">See all chains</Link></div>} /></Flip></div>; }

/** a Core in its own small place on the page. The one 3D canvas visits it when it is in view, a picture stands in when it isn’t */
export function CoreView({ name, mine = false, typing, step = -1, className = '', onScene, wide }: { name: string; mine?: boolean; typing?: boolean; step?: number; className?: string; onScene?: (s: CoreScene) => void; wide?: boolean }) {
  const el = useRef<HTMLDivElement>(null), sc = useRef<CoreScene | null>(null), now = useRef({ name, mine, step }); now.current = { name, mine, step };
  useEffect(() => { let off = () => {}, gone = false; void import('@/gl/portrait').then(({ CoreScene }) => { if (gone || !el.current) return; off = stage.mount({ el: el.current, ratio: 0, weight: 1, make: () => { const s = new CoreScene({ typing, wide }); s.set(now.current.name, now.current.mine); s.step = now.current.step; sc.current = s; onScene?.(s); return s; } }); });
    const move = (e: PointerEvent) => { const r = el.current?.getBoundingClientRect(); if (r && sc.current) sc.current.px = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (innerWidth / 2))); }; addEventListener('pointermove', move, { passive: true }); return () => { gone = true; off(); removeEventListener('pointermove', move); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { sc.current?.set(name, mine); }, [name, mine]); useEffect(() => { if (sc.current) sc.current.step = step; }, [step]);
  return <div className={'corev ' + className} ref={el} role="img" aria-label={name ? `A block of black metal with ${name} engraved in it` : 'A block of black metal'}><div className="still" data-wide={wide || undefined}><span className="mono" style={{ color: mine ? 'var(--moon)' : 'var(--on)', fontSize: `min(1em, ${15 / Math.max(6, name.length + 1.4)}em)` }}>{name}</span></div></div>;
}
export const Meter = ({ v, label }: { v: number; label: string }) => <div className="meter" role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></div>;
export const Diff = ({ k, from, to }: { k: string; from: string; to: string }) => <div className="code dark diff"><pre><span className="ln old">{`${k} = ${from}`}</span><span className="ln new">{`${k} = ${to}`}</span></pre></div>;
/** free actions on one chain, per key and UTC day, and the fuel after them. Counted from the blocks, the engine counts the same way */
export function useAllowance(x: Chain) {
  useLive(); const { note } = useSite(), [last, setLast] = useState<{ say: string; n: number } | null>(null), of = x.free, free = Math.max(0, of - usedToday(x)), fuel = useFuel(x)?.actions ?? 0, left = free + fuel;
  /** asks for one action, without a sound. The server and the engine count it */ const use = (say: string) => { if (left <= 0) { note(`No free actions left today. They come back at midnight UTC.${x.gas ? ' You can get fuel on the page Fuel.' : ''}`); return false; } setLast({ say, n: height(x) + 1 }); return true; };
  const act = (say: string) => { const ok = use(say); if (ok) sfx.plate(); return ok; };
  return { left, free, fuel, of, act, use, last };
}
export const ChainName = ({ x, link = true }: { x: Chain; link?: boolean }) => { const t = x.mine ? <span className="mark mono">{x.name}</span> : <span className="mono">{x.name}</span>; return link ? <Link href={`/c/${x.slug}`} className="cn">{t}</Link> : t; };
