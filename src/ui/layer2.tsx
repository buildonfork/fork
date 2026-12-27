'use client';
import './layer2.css'; import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'; import Link from 'next/link';
import { Arrow, Back, Check, Copy, Flip, Rail, Warn, useMounted, useTick } from './parts';
import { ago, cut, me, num } from '@/lib/chains'; import { GIFT, badAddress, friend, getCoins, giveCoins, hasOnChain, moveCoins, other, parse, refresh, show, useLayer, type Given, type Layer, type Move, type Side, type State } from '@/lib/layer-live'; import { sfx } from '@/lib/sound';
/** The page /layer2: a test coin goes from Solana onto its own chain and back. The picture never runs ahead of what is in the blocks: the coin leaves when it is locked, it waits until the signers agree, and it arrives when the other side has it. */
const LEG = 1500, SLOW = 10e3, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const plain = (v: bigint) => show(v).replaceAll(',', ''), least = (...l: bigint[]) => l.reduce((a, b) => (b < a ? b : a)), left = (d: Layer) => { const v = d.limit.most - d.limit.toChain; return v > 0n ? v : 0n; };

// ---- the coin
/** 60 notches, so a turn by one notch looks like no turn at all */
const RIM = Array.from({ length: 60 }, (_, i) => { const a = (i * Math.PI) / 30, c = Math.cos(a), s = Math.sin(a); return `M${(60 + 51 * c).toFixed(2)} ${(60 + 51 * s).toFixed(2)}L${(60 + 57 * c).toFixed(2)} ${(60 + 57 * s).toFixed(2)}`; }).join('');
const Face = ({ text }: { text: string }) => <><svg className="l2-rim" viewBox="0 0 120 120" aria-hidden><circle cx="60" cy="60" r="59.5" fill="var(--mint)" /><path d={RIM} stroke="var(--on-ink)" strokeOpacity=".5" strokeWidth="1.6" /></svg><svg className="l2-face" viewBox="0 0 120 120" aria-hidden>{[47, 44, 41].map((r, i) => <circle key={r} cx="60" cy="60" r={r} fill="none" stroke="var(--on-ink)" strokeOpacity={0.42 - i * 0.12} />)}<text x="60" y="61" textAnchor="middle" dominantBaseline="central" fontSize={Math.min(24, 126 / Math.max(4, text.length))}>{text}</text></svg></>;
type Fly = { side: Side; amount: bigint; /** the block it left in, 0 = not in one yet */ n: number; at: 'up' | 'gate' | 'over'; /** when it was in its first block */ since: number };
const spotOf = (f: Fly) => (f.at === 'gate' ? 'gate' : f.at === 'up' ? f.side : other(f.side));
/** the coin on its way. It lies on its new place at once, and the flight there is only a transform, so nothing on the page moves with it */
function Flyer({ fly }: { fly: Fly }) {
  const ref = useRef<HTMLDivElement>(null), at = spotOf(fly), was = useRef(at);
  useIso(() => {
    const e = ref.current!, from = was.current; was.current = at; if (from === at || calm() || !e.animate) return; const spot = (s: string) => { e.dataset.s = s; return [e.offsetLeft, e.offsetTop]; }, [ax, ay] = spot(from), [bx, by] = spot(at), flat = Math.abs(ax - bx) > Math.abs(ay - by), out = at === 'gate';
    // the way is a parabola with its top at the signers, the same one the lines draw. Heavy: slow to start, slow to stop
    const turn = Math.round(((Math.hypot(ax - bx, ay - by) / (e.offsetWidth / 2)) * 180) / Math.PI / 6) * 6 * (bx > ax ? 1 : -1), steps = Array.from({ length: 31 }, (_, i) => { const t = i / 30, s = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, bend = (a: number, b: number) => (out ? (a - b) * (1 - s) ** 2 : (a - b) * (1 - s ** 2)), line = (a: number, b: number) => (a - b) * (1 - s); return { s, x: flat ? line(ax, bx) : bend(ax, bx), y: flat ? bend(ay, by) : line(ay, by), k: 1 + 0.05 * (1 - s) * (out ? 1 : 0) + 0.07 * Math.sin(Math.PI * s) }; });
    e.animate(steps.map((q) => ({ transform: `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${q.k.toFixed(3)})` })), { duration: LEG }); e.querySelector('.l2-rim')?.animate(steps.map((q) => ({ transform: `rotate(${(turn * (q.s - 1)).toFixed(1)}deg)` })), { duration: LEG }); sfx.slide();
  }, [at]);
  return <div className="l2-coin fly" ref={ref} data-s={at} data-up={fly.at === 'up' || undefined}><Face text={show(fly.amount)} /></div>;
}
/** a number that counts to its new value */
function Count({ v }: { v: bigint | null }) {
  const ref = useRef<HTMLSpanElement>(null), was = useRef(v);
  useIso(() => { const e = ref.current!, a = was.current; was.current = v; if (a === null || v === null || a === v || calm()) return; const from = Number(a) / 1e6, to = Number(v) / 1e6, t0 = performance.now(); let id = 0; const step = (t: number) => { const s = Math.min(1, Math.max(0, (t - t0) / 800)), q = 1 - (1 - s) ** 3; e.textContent = s < 1 ? num(Math.round(from + (to - from) * q)) : show(v); if (s < 1) id = requestAnimationFrame(step); }; step(t0); return () => { cancelAnimationFrame(id); e.textContent = show(v); }; }, [v]);
  return <span ref={ref}>{v === null ? '–' : show(v)}</span>;
}
const Lock = ({ closed, just }: { closed: boolean; just: boolean }) => <span className="l2-lock" data-closed={closed || undefined} data-just={just || undefined} role="img" aria-label={closed ? 'The lock is closed' : 'The lock is open'}><svg viewBox="0 0 24 24" aria-hidden><path className="bow" d="M7.5 11.5V8a4.5 4.5 0 0 1 9 0v3.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M5 11h14v9H5z" fill="currentColor" /></svg></span>;

// ---- the picture
const WAY = Array.from({ length: 9 }, (_, i) => (i - 4) * 5), key = (m: { side: string; n: number; amount: bigint }) => `${m.side} ${m.n} ${m.amount}`;
type Landed = { side: Side; amount: bigint; n: number; k: number };
function Stage({ d, fly, m, landed, gone, fresh, words }: { d: Layer | null; fly: Fly | null; /** the same move in the answer of the server, also just after it arrived */ m?: Move; landed: Landed | null; gone: number; fresh: boolean; words: ReactNode }) {
  const late = (s: Side) => (fly && m?.done && fly.side !== s ? fly.amount : 0n), have = (s: Side) => (d ? (d.mine ? d.mine[s] - late(s) : 0n) : null), a = have('solana'), b = have('chain'), away = fly && fly.at !== 'up', signed = Math.max(m?.signed ?? 0, m?.done ? (d?.need ?? 2) : 0);
  // the lock is closed while coins of this person are on the chain. When coins come back it opens for them
  const opens = (fly?.side === 'chain' && fly.at === 'over') || landed?.side === 'chain', closed = !opens && (fly?.side === 'solana' ? !!away || !!b : !!b || !!fly), place = (s: Side, v: bigint | null, name: ReactNode) => <div className="l2-place" data-side={s} data-just={(landed && landed.side !== s) || (fresh && s === 'solana') || undefined}><h2><span>{name}</span></h2><p className="l2-n mono"><b><Count v={v} /></b></p><p className="l2-c"><span>test coins you have here</span></p><i className="l2-seat" aria-hidden /></div>;
  // what lies in the seat: everything that is not on its way
  const rest = (s: Side, v: bigint | null) => !!v && v - (fly?.at === 'up' && fly.side === s ? fly.amount : 0n) > 0n;
  return <section className="l2-stage" aria-label="Where your test coins are">
    <svg className="l2-way" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden>{WAY.map((y) => <path key={y} d={`M0 ${162 + y}Q500 ${94 + y} 1000 ${162 + y}`} opacity={0.62 - Math.abs(y) * 0.024} vectorEffect="non-scaling-stroke" />)}</svg><i className="l2-down" aria-hidden />
    {place('solana', a, <>Solana <small>a test copy</small></>)}{place('chain', b, 'The coin’s own chain')}
    <i className="l2-stop" aria-hidden /><ol className="l2-lamps" aria-label="The signers">{(d?.signers.length ? d.signers : [null, null, null]).map((s, i) => <li key={i} style={{ '--i': i } as CSSProperties} data-lit={i < signed || undefined} data-off={(s && !s.up && !d?.resting) || undefined} data-wait={(fly?.at === 'gate' && i >= signed) || undefined}><span className="sr">{i < signed ? 'agrees' : d?.resting ? 'rests' : s && !s.up ? 'does not answer' : 'waits'}</span></li>)}</ol>
    <p className="l2-words" role="status">{words}</p>
    {rest('solana', a) && <div className="l2-coin" data-s="solana" data-new={fresh || undefined}><Face text={d!.coin.ticker} /></div>}{rest('chain', b) && <div className="l2-coin" data-s="chain"><Face text={d!.coin.ticker} /></div>}
    {gone > 0 && <div key={gone} className="l2-coin gone" data-s="chain" aria-hidden><Face text={d?.coin.ticker ?? ''} /></div>}
    {fly && <Flyer fly={fly} />}<Lock closed={closed} just={(fly?.side === 'solana' && fly.at === 'gate') || opens} />
  </section>;
}
/** what happens right now, in words */
function wordsOf(d: Layer | null, fly: Fly | null, m: Move | undefined, landed: Landed | null, note: string, slow: boolean): string {
  const all = d?.signers.length || 3, need = d?.need ?? 2, up = !d || d.resting ? all : d.signers.filter((s) => s.up).length, signed = m?.signed ?? 0;
  if (fly) { const to = fly.side === 'solana';
    if (fly.at === 'up') return `Waiting for the next block on ${to ? 'Solana' : 'the chain'}.`; if (fly.at === 'over') return to ? `They are in block ${num(m?.done ?? 0)} of the chain.` : `Block ${num(m?.done ?? 0)} opened the lock on Solana.`;
    if (signed >= need) return `${signed} of ${all} signers agree. That is enough.`; if (slow && up < need) return `Only ${up} of ${all} signers ${up === 1 ? 'answers' : 'answer'} right now. Your coins wait here until ${need} do.`; if (slow) return 'This takes longer than usual. Your coins wait here, also when you close the page.';
    return signed ? `${signed} of ${all} signers agrees. ${need - signed === 1 ? 'One more is' : `${need - signed} more are`} needed.` : `${to ? 'Locked' : 'Gone from the chain'} in block ${num(fly.n)}. Now the signers look at it.`; }
  if (landed) return landed.side === 'solana' ? `Done. ${show(landed.amount)} are on the chain.` : `Done. ${show(landed.amount)} are back on Solana.`; if (note) return note;
  if (d?.resting) return 'The signers are resting, because nobody moves coins right now. They start again with the next move.';
  return up < all ? `${up} of ${all} signers ${up === 1 ? 'answers' : 'answer'} right now. ${need} have to agree.` : `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][all] ?? all} signers watch both sides. ${['None', 'One', 'Two', 'Three', 'Four', 'Five'][need] ?? need} have to agree before a coin goes over.`;
}

// ---- the page
export function LayerPage() {
  const l = useLayer(), d = l.d, tick = useTick(1000), [fly, setFly] = useState<Fly | null>(null), [landed, setLanded] = useState<Landed | null>(null), [gone, setGone] = useState(0), [note, setNote] = useState(''), [fresh, setFresh] = useState(false), [busy, setBusy] = useState<'' | View>(''), [bad, setBad] = useState(''), free = useRef(0), top = useRef<HTMLDivElement>(null);
  const find = (f: { side: Side; amount: bigint; n: number } | null) => (f?.n ? (d?.moves.find((q) => key(q) === key(f)) ?? d?.moves.find((q) => q.side === f.side && q.amount === f.amount && q.n > f.n)) : undefined), m = find(fly), open = fly || busy ? undefined : d?.moves.find((q) => !q.done), slow = fly?.at === 'gate' && tick - fly.since > SLOW;
  // a move from an earlier visit is still on its way: the coin stands where it really is
  useEffect(() => { if (open) { setLanded(null); setFly({ side: open.side, amount: open.amount, n: open.n, at: 'gate', since: open.time }); } }, [open && key(open)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fly?.at !== 'gate' || !m?.done) return; const t = setTimeout(() => { free.current = Date.now() + (calm() ? 0 : LEG); setFly({ ...fly, at: 'over' }); }, Math.max(0, free.current - Date.now())); return () => clearTimeout(t); }, [fly, !!m?.done]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fly?.at !== 'over') return; const t = setTimeout(() => { setLanded({ side: fly.side, amount: fly.amount, n: fly.n, k: Date.now() }); setFly(null); sfx.lock(); }, Math.max(0, free.current - Date.now())); return () => clearTimeout(t); }, [fly]);
  // "changed just now" is over after a moment, the words stay
  const [just, setJust] = useState(0); useEffect(() => { if (!landed) return; setJust(landed.k); const t = setTimeout(() => setJust(0), 2600); return () => clearTimeout(t); }, [landed]);
  const run = async (v: View, f: () => Promise<void>) => { if (busy) return; setBusy(v); setBad(''); /* the picture has to be on the screen, also on a small phone where the button was further down */ const e = top.current; if (e && e.getBoundingClientRect().top < 40) e.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); setNote(''); setLanded(null); try { await f(); } catch (e) { setFly((q) => (q?.at === 'up' ? null : q)); setBad((e as Error).message || 'That did not work. Please try again.'); } finally { setBusy(''); } };
  const go = (v: View, amount: bigint, to: string) => run(v, async () => {
    if (v === 'get') { setNote(`${show(GIFT)} test coins, in block ${num(await getCoins())}.`); setFresh(true); setTimeout(() => setFresh(false), 2600); }
    else if (v === 'send') { const n = await giveCoins(to, amount); setGone((k) => k + 1); setNote(`${show(amount)} sent to ${to === friend() ? 'your test friend' : cut(to)}, in block ${num(n)}.`); sfx.slip(); }
    else { const side: Side = v === 'move' ? 'solana' : 'chain'; setFly({ side, amount, n: 0, at: 'up', since: 0 }); const n = await moveCoins(side, amount); free.current = Date.now() + (calm() ? 0 : LEG); setFly({ side, amount, n, at: 'gate', since: Date.now() }); }
  });
  const shown = just ? landed : null;
  return <div className="wrap page l2"><header className="l2-head"><h1>Move a coin onto its own chain.</h1><p className="lead">A test with coins that have no value. They go from our copy of Solana onto the coin’s own chain, and back whenever you want.</p></header>
    <div className="l2-top" ref={top}><Stage d={d} fly={fly} m={m ?? find(shown)} landed={shown} gone={gone} fresh={fresh} words={l.s === 'closed' || l.s === 'off' ? '' : wordsOf(d, fly, m, landed, note, slow)} /></div>
    <div className="l2-do"><Do l={l} busy={busy} away={!!fly} going={!!fly && !slow} sent={l.given.length > 0} bad={bad} clear={() => setBad('')} go={go} />{l.s !== 'closed' && l.s !== 'off' && <Proof l={l} />}</div>
    <div className="l2-more">{d && <Moves d={d} given={l.given} />}<How /></div></div>;
}

type View = 'get' | 'move' | 'send' | 'back';
/** one big button: always the next thing that makes sense */
function Do({ l, busy, away, going, sent, bad, clear, go }: { l: State; busy: '' | View; /** coins are on their way */ away: boolean; /** and it is worth waiting for them */ going: boolean; sent: boolean; bad: string; clear: () => void; go: (v: View, amount: bigint, to: string) => void }) {
  const d = l.d, [pick, setPick] = useState<View | null>(null), [text, setText] = useState<string | null>(null), [to, setTo] = useState(''), a = d?.mine?.solana ?? 0n, b = d?.mine?.chain ?? 0n, was = useRef('');
  // the choice of the person counts until something has moved. While coins are on their way the form stands still
  const still = !busy && !going, now: View[] = [...(b ? (['send', 'back'] as const) : []), ...(a ? (['move'] as const) : [])], fit: { view: View; can: View[] } = { can: now, view: pick && now.includes(pick) ? pick : b ? (sent ? 'back' : 'send') : a ? 'move' : 'get' }, kept = useRef(fit), { view, can } = still ? fit : kept.current, state = `${a} ${b}`;
  useEffect(() => { if (!still) return; kept.current = fit; if (was.current !== state) { was.current = state; setPick(null); setText(null); } });
  if (l.s === 'closed') return <section className="l2-form"><p className="l2-say">The test is closed right now. Come back later.</p></section>; if (l.s === 'off') return <section className="l2-form"><p className="l2-say">The test can’t be reached right now. This page keeps trying.</p><button className="btn big" onClick={() => void refresh()}>Try again</button></section>;
  const have = view === 'move' ? a : b, max = view === 'move' && d ? least(have, left(d)) : have, first = view === 'send' ? least(have, 100n * 1_000_000n) : max, shownText = text ?? (d ? plain(first) : ''), amount = parse(shownText), full = !!d && view === 'move' && !left(d), shut = view === 'move' && !!d?.paused;
  const no = !d || !still || view === 'get' || shut ? '' : full ? 'Today’s limit is reached. Come back tomorrow.' : !amount ? 'Type an amount, like 100.' : amount > have ? `You have ${show(have)} here.` : amount > max ? `Only ${show(max)} more fit into today’s limit.` : '', noTo = still && view === 'send' && to ? badAddress(to) : '', none = still && view === 'get' && !!d?.mine?.got;
  const say = busy ? (busy === 'get' ? 'Getting your coins' : busy === 'send' ? 'Sending' : 'Waiting for the block') : going ? 'On the way' : !d ? 'One moment' : view === 'get' ? `Get ${show(GIFT)} test coins` : view === 'move' ? `Move ${amount ? show(amount) : 'them'} to the chain` : view === 'send' ? `Send ${amount ? show(amount) : ''}` : `Bring ${amount ? show(amount) : 'them'} back to Solana`;
  const set = (v: bigint) => { setText(plain(v)); clear(); }, half = have / 2n;
  return <section className="l2-form" aria-label="What you can do">
    {can.length > 1 && <Rail<View> label="What do you want to do?" value={view} onChange={(v) => { if (!still) return; setPick(v); setText(null); clear(); }} options={can.map((v) => ({ v, t: v === 'send' ? 'Send some' : v === 'back' ? 'Bring them back' : 'Move more' }))} />}
    {shut && <p className="l2-bad"><Warn /><span>Moving coins onto the chain is closed right now. Bringing them back still works.</span></p>}
    {view === 'send' && <Whom to={to} set={(t) => { setTo(t); clear(); }} no={noTo} n={l.given.length} />}
    {none ? <p className="l2-say">{away ? 'Your coins are on the way. There is nothing you have to do.' : 'You had your test coins for today. Come back tomorrow for new ones.'}</p> : <>
      {view !== 'get' && <div className="l2-amt"><label className="sr" htmlFor="l2-amt">How many</label><input id="l2-amt" className="field mono" inputMode="decimal" autoComplete="off" value={shownText} aria-invalid={!!no} aria-describedby="l2-no" onChange={(e) => { setText(e.target.value.replace(/[^\d.,]/g, '').slice(0, 19)); clear(); }} /><button type="button" onClick={() => set(least(half, max))}>Half</button><button type="button" onClick={() => set(max)}>All</button></div>}
      <button type="button" className="btn big l2-go" disabled={!d || !!busy || going || !!no || shut || (view === 'send' && (!to || !!noTo))} onClick={() => { setText(shownText); go(view, amount ?? 0n, to); }}>{say}</button>
      <p className="help" id="l2-no" role={no ? 'status' : undefined}>{no || (view === 'get' ? 'Free, once a day. They belong to this browser and have no value.' : view === 'move' ? 'This takes a few seconds.' : view === 'send' ? (to ? 'This takes about a second.' : 'First say who gets them.') : 'This takes a few seconds. Then the lock on Solana opens.')}</p></>}
    {bad && <p className="l2-bad" role="alert"><Warn /><span>{bad}</span></p>}{l.late && <p className="l2-bad" role="status"><Warn /><span>The server does not answer right now. What you see here may be a bit old.</span></p>}
    {d && view !== 'get' && !a && !d.mine?.got && still && <p className="help"><button type="button" className="link l2-link" onClick={() => go('get', 0n, '')}>Get {show(GIFT)} more test coins</button></p>}
  </section>;
}
/** the address of somebody else, or one that is made up on the spot */
function Whom({ to, set, no, n }: { to: string; set: (t: string) => void; no: string; n: number }) {
  const on = useMounted(), pal = on && to !== '' && to === friend(), [has, setHas] = useState<bigint | null>(null); useEffect(() => { if (!pal) return; let off = false; void hasOnChain(to).then((v) => { if (!off) setHas(v); }).catch(() => {}); return () => { off = true; }; }, [pal, to, n]);
  return <div className="l2-to"><label className="label" htmlFor="l2-to">Who gets them?</label><div><input id="l2-to" className="field mono" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="An address on the chain" value={to} aria-invalid={!!no} aria-describedby="l2-pal" onChange={(e) => set(e.target.value.trim())} />{!pal && <button type="button" className="btn alt" onClick={() => set(friend())}>Use a test friend</button>}</div>
    {(no || pal) && <p className="help" id="l2-pal" role="status">{no || `Your test friend has ${has === null ? '–' : show(has)}. This address is made up, so coins you send there stay there.`}</p>}</div>;
}

/** locked on one side, there on the other. Always the numbers of the server, and this page adds them up again */
function Proof({ l }: { l: State }) {
  const d = l.d, way = d ? d.coming + d.going : 0n, right = !!d && d.match && d.locked === d.supply + way, bar = (t: string, v: bigint) => <div><dt>{t}</dt><dd className="mono">{d ? `${show(v)} of ${show(d.limit.most)}` : '–'}</dd><dd className="l2-bar" role="meter" aria-label={t} aria-valuemin={0} aria-valuemax={100} aria-valuenow={d ? pct(v, d.limit.most) : 0}><i style={{ transform: `scaleX(${d ? pct(v, d.limit.most) / 100 : 0})` }} /></dd></div>;
  return <Flip className="l2-proof" source={() => ({ title: 'GET /l2', lang: 'json', code: l.raw ? JSON.stringify(JSON.parse(l.raw), null, 2) : '' })}><section aria-label="Do the two sides match?"><dl className="l2-sum"><div><dt>Locked on Solana</dt><dd className="mono"><Count v={d ? d.locked : null} /></dd></div><i aria-hidden>{!d || right ? '=' : '≠'}</i><div><dt>On the chain</dt><dd className="mono"><Count v={d ? d.supply : null} /></dd></div>{way > 0n && <><i aria-hidden>+</i><div><dt>On the way</dt><dd className="mono">{show(way)}</dd></div></>}</dl>
    <p className="l2-match">{!d ? 'Counting.' : right ? <><Check /><span>They match. Every coin on the chain has one locked on Solana.</span></> : <><Warn /><span>These numbers do not match right now.</span></>}</p>
    <dl className="l2-limit">{bar('Onto the chain today', d?.limit.toChain ?? 0n)}{bar('Back to Solana today', d?.limit.toSolana ?? 0n)}</dl><p className="help">This counts the coins of everybody. More than the limit can’t move in one day.</p></section></Flip>;
}
const pct = (v: bigint, of: bigint) => (of > 0n ? Math.min(100, Number((v * 1000n) / of) / 10) : 0);

type Row = { k: string; time: number; from: Side | null; amount: string; what: string; blocks: [string, string, number][]; wait?: string };
function Moves({ d, given }: { d: Layer; given: Given[] }) {
  useTick(5000); const on = useMounted(), pal = on && given.length ? friend() : '', at = (s: Side): [string, string] => [d[s].slug, s === 'solana' ? 'Solana' : 'the chain'], rows: Row[] = [...d.moves.map((m) => ({ k: `${m.side}${m.nonce}`, time: m.time, from: m.side, amount: show(m.amount), what: m.side === 'solana' ? 'to the chain' : 'back to Solana', blocks: [[...at(m.side), m.n], ...(m.done ? [[...at(other(m.side)), m.done]] : [])] as Row['blocks'], wait: m.done ? undefined : `${m.signed} of ${d.signers.length || 3} signers` })), ...given.map((g) => ({ k: `g${g.n}${g.time}`, time: g.time, from: null, amount: show(BigInt(g.amount)), what: `sent to ${g.to === pal ? 'your test friend' : cut(g.to)}`, blocks: [[...at('chain'), g.n]] as Row['blocks'] }))].sort((p, q) => q.time - p.time).slice(0, 8);
  return <section className="l2-moves"><h2>Your last moves</h2>{rows.length ? <ul>{rows.map((r) => <li key={r.k}>{r.from === 'chain' ? <Back /> : <Arrow />}<p><b>{r.amount}</b> {r.what}</p><p className="l2-blocks">{r.blocks.map(([slug, name, n], i) => <span key={i}>{i > 0 && 'then '}<Link className="link" href={`/c/${slug}/block/${n}`}>block {num(n)}</Link> on {name}</span>)}{r.wait && <span>{r.wait}</span>}</p><time className="soft">{ago(r.time)}</time></li>)}</ul> : <p className="soft">Nothing yet. Every move shows up here, with its two blocks.</p>}
    {on && me() && <p className="l2-me"><span className="soft">Your address, if somebody wants to send you some:</span> <span className="mono">{cut(me(), 6)}</span><Copy text={me()} /></p>}</section>;
}
const How = () => <aside className="l2-how"><section><h2>How it works</h2><ol><li>Your coins go into a lock on Solana.</li><li>Three signers look at that block, each one for itself. Two have to agree.</li><li>Then the same number of coins appears on the coin’s own chain.</li><li>There you can send them to anybody.</li><li>On the way back they disappear from the chain, and the lock opens.</li><li>The programs that do this are Hyperlane’s open source ones, unchanged, the same files that run on Solana.</li></ol></section>
  <section><h2>What is not real yet</h2><ul><li>These are test coins. They have no value.</li><li>The Solana side here is a copy of Solana on our server, not Solana itself.</li><li>All three signers are run by Fork in this test. For real coins they have to be other people.</li><li>Nobody from outside has checked this yet. It is not audited.</li></ul></section></aside>;
