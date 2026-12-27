'use client';
import './pages.css'; import './makers.css'; import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'; import { flushSync } from 'react-dom'; import Link from 'next/link';
import { SignIn } from './holder'; import { Unreachable, useChain } from './kit'; import { Warn, useMounted, useTick } from './parts'; import { many } from './real';
import { ago, cut, height, lastBlocks, makerName, me, nameOf, now, num, useLive, watch, type Chain } from '@/lib/chains'; import { useHolder } from '@/lib/holder'; import { startMaking, stopMaking, useMaker, useMakers, type MakerState, type Makers } from '@/lib/maker'; import { SLUG } from '@/lib/brand';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const calmNow = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** true a little longer than the thing itself, so a turn of 80 ms can still be seen */
function useHeld(on: boolean, ms: number) { const [v, set] = useState(false); useEffect(() => { if (on) { set(true); return; } const t = setTimeout(() => set(false), ms); return () => clearTimeout(t); }, [on, ms]); return on || v; }
/** whose turn it is, or was a moment ago: between two turns the server names nobody, and the moon should not run home each time */
function useTurn(k: Makers | null): Makers['turn'] { const was = useRef<Makers['turn']>(null); if (k?.turn) was.current = k.turn; const t = was.current; return t && k?.online.some((o) => o.key === t.key) ? t : null; }
const called = (o: { key: string; name: string }, mine: string) => (o.key === mine ? 'you' : o.name || cut(o.key));

// ---- the ring: raked sand around the pile of blocks
type Size = { w: number; h: number }; type Ring = { cx: number; cy: number; rx: number; ry: number; road: number; small: boolean };
const ringOf = ({ w, h }: Size): Ring => { const small = w < 560, rx = Math.min(w * (small ? 0.345 : 0.36), 480); return { cx: w / 2, cy: h * (small ? 0.57 : 0.585), rx, ry: Math.min(h * (small ? 0.255 : 0.275), rx * (small ? 0.86 : 0.44)), road: small ? 26 : 46, small }; };
/** a place on the road. a: 0 is in front, clockwise. k: 0 the inner edge, 1 the outer one, more is the sand around it */
const at = (r: Ring, a: number, k = 0.5): [number, number] => { const near = 0.62 + 0.38 * Math.cos(a), o = (k - 0.5) * r.road * near, far = Math.max(0, k - 1), wob = far ? Math.min(1, far / 3) * r.road * 0.34 * (Math.sin(3 * a + far * 0.5) + 0.6 * Math.sin(5 * a - far * 0.8)) : 0; return [r.cx - Math.sin(a) * (r.rx + (o + wob) * 1.25), r.cy + Math.cos(a) * (r.ry + (o + wob) * 0.8)]; };
const loop = (r: Ring, k: number) => { let d = ''; for (let i = 0; i < 132; i++) { const [x, y] = at(r, (i / 132) * Math.PI * 2, k); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); } return d + 'Z'; };
const Sand = memo(function Sand({ w, h }: Size) {
  const r = ringOf({ w, h }), n = r.small ? 7 : 11, road = Array.from({ length: n }, (_, i) => loop(r, i / (n - 1))), out = Array.from({ length: r.small ? 15 : 22 }, (_, i) => loop(r, 1.34 + i * 0.3 + i * i * 0.012));
  const svg = (c: string, l: string[], o: (i: number) => number) => <svg className={c} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>{l.map((d, i) => <path key={i} d={d} style={{ opacity: o(i) }} />)}</svg>;
  return <>{svg('mk-sand', out, (i) => 0.3 - i * 0.0085)}<svg className="mk-road" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><path className="bed" d={loop(r, 1) + loop(r, 0)} />{road.map((d, i) => <path key={i} d={d} style={{ opacity: i === 0 || i === n - 1 ? 0.85 : 0.42 }} />)}</svg><div className="mk-bright">{svg('mk-sand', out, (i) => 0.62 - i * 0.02)}{svg('mk-road', road, () => 0.95)}</div></>;
});
const SHOWN = 14;
/** the ring with everyone on it, the moon over whoever has the turn, and the newest blocks in the middle */
function Stage({ x, m, k, mine, lit }: { x: Chain; m: MakerState; k: Makers | null; mine: string; lit: boolean }) {
  const el = useRef<HTMLDivElement>(null), [s, setS] = useState<Size | null>(null);
  useIso(() => { const e = el.current!, f = () => setS({ w: e.clientWidth, h: e.clientHeight }), o = new ResizeObserver(f); f(); o.observe(e); return () => o.disconnect(); }, []);
  return <div className="mk-stage" ref={el} data-lit={lit || undefined}>{s && s.w > 0 && <><Sand {...s} /><Seats r={ringOf(s)} k={k} mine={mine} /><Pile x={x} r={ringOf(s)} last={m.lastMade} /></>}</div>;
}
function Seats({ r, k, mine }: { r: Ring; k: Makers | null; mine: string }) {
  const all = k?.online ?? [], turn = useTurn(k)?.key ?? '', my = all.findIndex((o) => o.key === mine), max = r.small ? 8 : SHOWN;
  // you sit in front. With many people the names thin out, the stones stay
  const l = my > 0 ? [...all.slice(my), ...all.slice(0, my)] : all, n = l.length, step = Math.ceil(n / max), i = l.findIndex((o) => o.key === turn), a = i < 0 ? Math.PI : (i / n) * Math.PI * 2;
  return <><ol className="mk-seats" aria-label="Online now">{l.slice(0, 120).map((o, j) => { const b = (j / n) * Math.PI * 2, [px, py] = at(r, b), near = 0.74 + 0.26 * Math.cos(b), up = Math.cos(b) < -0.3; return <li key={o.key} data-mine={o.key === mine || undefined} data-turn={o.key === turn || undefined} data-up={up || undefined} style={{ transform: `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`, zIndex: Math.round(py) }}><Stone s={near * (n > 40 ? 0.5 : r.small ? 0.78 : 1)} />{(j % step === 0 || o.key === turn) && <span className="mono">{called(o, mine)}</span>}</li>; })}</ol><Moon r={r} a={a} none={i < 0} /></>;
}
/** a small stone of stacked layers */
const Stone = ({ s }: { s: number }) => <svg className="mk-stone" width={46 * s} height={34 * s} viewBox="0 0 46 34" aria-hidden><path className="side" d="M2 12v10c0 5 9 10 21 10s21-5 21-10V12z" />{[4, 8, 12].map((y) => <path key={y} className="cut" d={`M2 ${12 + y - 1}c0 5 9 10 21 10s21-5 21-10`} />)}<ellipse className="top" cx="23" cy="12" rx="21" ry="10" /><ellipse className="ring" cx="23" cy="12" rx="13" ry="6" /></svg>;
/** walks along the road from one seat to the next */
function Moon({ r, a, none }: { r: Ring; a: number; none: boolean }) {
  const el = useRef<HTMLDivElement>(null), was = useRef(a), run = useRef<Animation | null>(null);
  const put = (q: number) => { const [x, y] = at(r, q), up = Math.max(0, -Math.cos(q) - 0.3) * 34; return `translate(${x.toFixed(1)}px,${(y - (r.small ? 36 : 52) - up).toFixed(1)}px)`; };
  useIso(() => {
    const e = el.current!, from = was.current, full = Math.PI * 2; let d = (((a - from) % full) + full) % full; if (d > Math.PI * 1.5) d -= full; was.current = a; const end = put(a); run.current?.cancel(); e.style.transform = end;
    if (Math.abs(d) < 0.001 || calmNow()) return; run.current = e.animate(Array.from({ length: 17 }, (_, i) => ({ transform: put(from + (d * i) / 16) })), { duration: 620, easing: 'cubic-bezier(.45,0,.15,1)' });
  }, [a, r.cx, r.cy, r.rx, r.ry]);
  return <div className="mk-moon" ref={el} data-none={none || undefined} aria-hidden><i /><b /></div>;
}
/** the newest blocks as slabs. A new one comes down from above and the pile sinks by one */
function Pile({ x, r, last }: { x: Chain; r: Ring; last: number }) {
  const h = height(x), k = r.ry < 140 ? 3 : 4, hi = r.small ? 27 : 35, y = r.cy + Math.min(hi * 1.7, r.ry - (r.small ? 64 : 88) - hi), w = Math.min(r.rx * (r.small ? 1.42 : 0.82), 340), first = useRef(h);
  const l = lastBlocks(x, k + 1).sort((a, b) => a.n - b.n);
  return <div className="mk-pile" style={{ transform: `translate(${(r.cx - w / 2).toFixed(1)}px,${y.toFixed(1)}px)`, width: w, '--hi': hi + 'px' } as CSSProperties} aria-hidden>{l.map((b) => { const i = b.n - (h - k + 1); return <div key={b.n} data-gone={i < 0 || undefined} style={{ transform: `translateY(${-i * hi}px)`, zIndex: i + 2 }}><div className="mk-slab" data-mine={(!!b.maker && b.maker === me()) || b.n === last || undefined} data-new={b.n > first.current || undefined}><span className="mono"><b>{num(b.n)}</b><em>{makerName(x, b)}</em></span></div></div>; })}</div>;
}

// ---- the page
type Phase = 'in' | 'ready' | 'make'; const phaseOf = (m: MakerState): Phase => (!m.on ? 'in' : m.step === 'engine' || m.step === 'blocks' ? 'ready' : 'make');
/** the layout glides from one state to the next where the browser can do it */
function useGlide<T>(v: T): T {
  const [s, set] = useState(v);
  useEffect(() => { if (s === v) return; const d = document as unknown as { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void> } }; if (!d.startViewTransition || document.hidden || calmNow()) { set(v); return; } const t = d.startViewTransition(() => flushSync(() => set(v))); t.ready.catch(() => {}); t.finished.catch(() => {}); }, [v, s]);
  return s;
}
export function MakePage() {
  const x = useChain(SLUG);
  if (x === 'wait') return <div className="wrap page mk"><div className="mk-head"><Intro /></div></div>;
  if (!x) return <div className="wrap page"><Unreachable top /></div>;
  if (!x.holders) return <div className="wrap page mk"><div className="mk-head"><Intro /><p>This is not open yet. Until it is, Fork makes the blocks.</p></div></div>;
  return <Room x={x} />;
}
const Intro = () => <><h1>Make blocks.</h1><p className="lead">Your browser takes its turn, runs what people did, builds the block and signs it.</p></>;
function Room({ x }: { x: Chain }) {
  useLive(); useTick(1000); watch(x); const m = useMaker(), k = useMakers(SLUG), h = useHolder(), mine = h?.key || me(), ph = useGlide(phaseOf(m)), [bad, setBad] = useState('');
  const [flash, setFlash] = useState(false), seen = useRef(m.lastMade); useEffect(() => { if (m.lastMade && m.lastMade !== seen.current) { seen.current = m.lastMade; setFlash(true); const t = setTimeout(() => setFlash(false), 1500); return () => clearTimeout(t); } }, [m.lastMade]);
  const turn = m.on && (m.step === 'turn' || (!!k?.turn && k.turn.key === mine)), lit = useHeld(turn || flash, 900);
  const go = () => { setBad(''); startMaking(SLUG).catch((e: Error) => setBad(e.message)); };
  return <div className="wrap page mk" data-phase={ph}><div className="mk-light" data-on={(ph === 'make' && lit) || undefined} aria-hidden />
    <section className="mk-top"><div className="mk-head">{ph === 'make' ? <Now m={m} k={k} mine={mine} lit={lit} flash={flash} go={go} /> : <><Intro />{ph === 'ready' ? <Ready m={m} /> : <><SignIn why="make" onDone={go} />{(bad || m.say) && <p className="si-bad" role="alert"><Warn /><span>{bad || m.say}</span></p>}</>}</>}</div>
      <Stage x={x} m={m} k={k} mine={mine} lit={ph === 'make' && lit} /></section>
    {ph !== 'make' && <p className="mk-rule">{online(k)} Fork picks whose turn it is and checks every block. When nobody is here, Fork makes it. Other people see your browser’s name, never your wallet. Close the tab and it simply ends.</p>}
    <Below x={x} m={m} k={k} mine={mine} /></div>;
}
const online = (k: Makers | null) => (!k ? '' : k.online.length ? `${many(k.online.length, 'person is', 'people are')} making blocks right now.` : 'Nobody is making blocks right now.');
function Ready({ m }: { m: MakerState }) {
  const blocks = m.step === 'blocks', p = blocks && m.of ? m.done / m.of : 0;
  return <div className="mk-ready" role="status"><h2>Getting ready</h2><p className="mono">{blocks ? `Blocks ${num(m.done)} of ${num(m.of)}` : 'Getting the engine'}</p><div className="mk-lines" role="progressbar" aria-label="Getting ready" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} style={{ transform: `scaleX(${p})`, transitionDelay: `${i * 40}ms` }} />)}</div><p className="help">Your browser runs every block from the first one, so it doesn’t have to believe anybody.</p><button className="btn alt sm" onClick={stopMaking}>Stop</button></div>;
}
function Now({ m, k, mine, lit, flash, go }: { m: MakerState; k: Makers | null; mine: string; lit: boolean; flash: boolean; go: () => void }) {
  const t = useTurn(k), others = Math.max(0, (k?.online.length ?? m.online) - 1), out = m.step === 'out';
  const h1 = out ? 'You are out for now.' : flash ? `Block ${num(m.lastMade)} is yours.` : lit ? 'Your turn.' : 'Making blocks.';
  const say = out ? m.say || 'Your seat was closed.' : flash ? 'Signed by your browser, checked by Fork.' : lit ? 'Running what people did, building the block, signing it.' : `${others ? `${many(others, 'other person is', 'other people are')} here with you.` : 'You are the only one here, so every turn is yours.'}${t && t.key !== mine ? ` It is ${called(t, mine)}’s turn.` : ''}`;
  return <><div><h1>{h1}</h1><p className="lead">{say}</p>{m.wrong && <p className="si-bad" role="alert"><Warn /><span>Your browser does not agree with block {num(m.wrong.n)}: {m.wrong.say}</span></p>}</div><div className="mk-do"><p><b className="mono">{num(m.made)}</b><span>made by you</span></p><p><b className="mono">{num(m.checked)}</b><span>checked by you</span></p>{out && <button className="btn" onClick={go}>Come back</button>}<button className="btn alt" onClick={stopMaking}>Stop</button></div></>;
}
function Below({ x, m, k, mine }: { x: Chain; m: MakerState; k: Makers | null; mine: string }) {
  const l = lastBlocks(x, 10), top = k?.top.find((o) => o.key === mine), of = new Map([...(k?.top ?? []), ...(k?.online ?? [])].map((o) => [o.key, o.name])), by = (key: string) => (!key ? 'Fork' : key === mine ? 'You' : of.get(key) || nameOf(x, key));
  const yours = lastBlocks(x, 400).filter((b) => b.maker && b.maker === mine).slice(0, 8), total = Math.max(top?.made ?? 0, k?.online.find((o) => o.key === mine)?.made ?? 0, m.made);
  return <div className="mk-below"><section><div className="h"><h2>Newest blocks</h2><Link className="link" href={`/c/${x.slug}?tab=blocks`}>All blocks</Link></div><ol className="rows dark mk-rows">{l.map((b) => <li key={b.n}><Link href={`/c/${x.slug}/block/${b.n}`}><b className="mono">{num(b.n)}</b><span className="say"><Maker x={x} b={b} /></span><span className="soft m0">{b.txs.length ? many(b.txs.length, 'action') : 'no actions'}</span><span className="soft" suppressHydrationWarning>{ago(b.time, now())}</span></Link></li>)}</ol>{k && <p className="help">{num(k.holders)} blocks made by holders so far, {num(k.fork)} by Fork.</p>}</section>
    <div className="stack">{(total > 0 || m.on) && <section><div className="h"><h2>Blocks you made</h2><span className="mono mk-n">{num(total)}</span></div>{yours.length ? <ul className="mk-yours">{yours.map((b) => <li key={b.n}><Link className="mono" href={`/c/${x.slug}/block/${b.n}`}>{num(b.n)}</Link></li>)}</ul> : <p className="soft">{total ? 'They are further back in the chain.' : 'None yet. Your turn is on its way.'}</p>}{yours.length > 0 && <p className="help">Open one to get a picture of it that you can share.</p>}</section>}
      <section><div className="h"><h2>Thrown away</h2></div>{k?.thrown.length ? <ul className="mk-thrown">{k.thrown.slice(0, 6).map((t) => <li key={`${t.n}${t.key}${t.time}`}><Warn /><p>Block {num(t.n)} by {called(t, mine)}: {t.why.replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase()).replace(/[.\s]*$/, '')}. {by(t.by)} made it instead.</p><span className="soft" suppressHydrationWarning>{ago(t.time, now())}</span></li>)}</ul> : <p className="soft">Nothing. Every block so far was right and in time.</p>}</section></div></div>;
}

// ---- for other pages
/** who made this block, marked when it was you */
export const Maker = ({ x, b }: { x: Chain; b: { maker: string } }) => { const n = makerName(x, b); return b.maker && b.maker === me() ? <span className="mark">{n}</span> : <>{n}</>; };
/** the strip on the page of a chain whose blocks are made by holders */
export function MadeBy({ x }: { x: Chain }) {
  const k = useMakers(x.slug), m = useMaker(), on = useMounted(), l = k?.online.slice(0, 24) ?? [], turn = useTurn(k), i = l.findIndex((o) => o.key === turn?.key), t = turn;
  return <section className="wrap" aria-label="Who makes the blocks"><div className="mk-strip"><p><b>Made by $FORK holders</b><span className="soft">{!on || !k ? 'One moment' : k.online.length ? `Right now ${num(k.online.length)} online${t ? `, it is ${t.key === me() ? 'your' : called(t, '') + '’s'} turn` : ''}` : 'Nobody is here right now, so Fork makes them'}</span></p><div className="mk-dots" aria-hidden>{l.map((o) => <i key={o.key} />)}{i >= 0 && <b style={{ transform: `translateX(${i * 18}px)` }} />}</div><Link className="btn alt" href="/make">{m.on ? 'See your blocks' : 'Make blocks'}</Link></div></section>;
}
