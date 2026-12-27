'use client';
import './makers.css'; import './fuel.css'; import { useEffect, useRef, useState } from 'react'; import Link from 'next/link';
import { inside, said } from './holder'; import { COIN, Burned, OnSolana, coins } from './fuel-parts'; import { Unreachable, useChain } from './kit'; import { Check, Warn, useMounted, useTick } from './parts'; import { many } from './real';
import { SLUG } from '@/lib/brand'; import { ask, cut, me, num, useLive, usedToday, watch, type Chain } from '@/lib/chains'; import { MIN, MOST, OFFERS, burn, forget, lostBurns, pendingBurns, resume, useFuel, type OnStep, type Pending, type Step } from '@/lib/fuel'; import { useWallets, type Wallet } from '@/lib/holder'; import { sfx } from '@/lib/sound';

// ---- the picture: every band of lines that burns away stands as one line of light in the block
const BANDS = 8, W = 720, H = 126;
const hill = (x: number, d = 0) => { const u = (x - 522) / W; return 116 + d - 92 * Math.exp(-u * u * 17) - 7 * Math.sin(x / 71 + 1) - 3 * Math.sin(x / 29); };
const path = (d: number) => { let p = ''; for (let x = 0; x <= W; x += 10) p += `${x ? 'L' : 'M'}${x} ${hill(x, d).toFixed(1)}`; return p; };
const BAND = [0, 7.2, 14.4].map((d) => path(d)).join('');
/** what stays of the hill when its lines are gone */
const GHOST = Array.from({ length: 36 }, (_, i) => path(i * 7.2));
const Lines = ({ hot }: { hot?: boolean }) => <svg className={hot ? 'hot' : undefined} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><path d={BAND} strokeWidth={hot ? 2.6 : 1} opacity={hot ? 1 : 0.62} vectorEffect="non-scaling-stroke" /></svg>;
/** at: nothing = the quiet round, 0 = the lines wait, 1 = they burn once, 2 = the light stands in the block */
function Picture({ at }: { at?: 0 | 1 | 2 }) {
  return <div className="fu-pic" key={at === undefined ? 'round' : 'real'} data-at={at} aria-hidden><div className="fu-moon" /><svg viewBox="0 0 720 600" preserveAspectRatio="none"><path transform="translate(0 132)" d={`${path(0)}V${600 - 132}H0Z`} fill="var(--page)" />{GHOST.map((d, i) => <path key={i} transform="translate(0 132)" d={d} stroke="var(--ink)" strokeWidth="1" opacity={0.17 - i * 0.0035} vectorEffect="non-scaling-stroke" />)}</svg>
    {Array.from({ length: BANDS }, (_, i) => <div key={i} className="fu-line" data-early={i < 3 || undefined} style={{ '--i': i, top: `${22 + i * 3.6}%` } as React.CSSProperties}><Lines /><Lines hot /></div>)}
    <div className="fu-slab"><b />{Array.from({ length: BANDS }, (_, i) => <i key={i} data-early={i < 3 || undefined} style={{ '--i': i, top: `${((BANDS - i) / (BANDS + 1)) * 100}%` } as React.CSSProperties} />)}</div></div>;
}

// ---- the page
export function FuelPage() {
  const x = useChain(SLUG); useTick(2000);
  if (!x) return <div className="wrap page"><Unreachable top /></div>;
  const c = x === 'wait' ? null : x; if (c) watch(c); // the gas is set with the first visit
  if (!c?.gas) return <div className="wrap page fu"><section className="fu-top"><div className="fu-head"><Title />{c && <p className="lead">Fuel is not open yet. The {num(c.free)} free actions a day are there for everyone. <Link className="link" href={`/c/${SLUG}`}>Open the chain</Link></p>}</div><Picture /></section></div>;
  return <Room x={c} />;
}
const Title = () => <h1>{COIN} is the gas of its own chain.</h1>;
type Held = { w: Wallet; address: string; /** base units: the token account with the most, and all together */ amount: bigint; all: bigint };
/** the wallet, but only with the account whose balance was just shown */
const only = (h: Held): Wallet => ({ ...h.w, connect: async () => { if ((await h.w.connect()) !== h.address) throw new Error('Your wallet is on another account now. Nothing was burned. Go back and pick the wallet again.'); return h.address; } });
type Going = { step: Step; sig: string; coins: number; key: string };
type End = { n: number; actions: number; sig: string; key: string; coins: number };

function Room({ x }: { x: Chain }) {
  useLive(); useTick(2000); watch(x);
  const gas = x.gas!, unit = 10n ** BigInt(gas.decimals), per = Number(BigInt(gas.price) / unit) || MIN, on = useMounted(), fuel = useFuel(x), free = Math.max(0, x.free - usedToday(x));
  const [want, setWant] = useState(0), [own, setOwn] = useState(''), [held, setHeld] = useState<Held | null>(null), [going, setGoing] = useState<Going | null>(null), [end, setEnd] = useState<End | null>(null), [bad, setBad] = useState(''), [stuck, setStuck] = useState<Pending | null>(null), [, look] = useState(0), busy = useRef(false), form = useRef<HTMLDivElement>(null);
  /** a burn that is on its way or was refused for good. Read again after every change */
  const refused = on ? pendingBurns().filter((p) => p.slug === x.slug && p.error) : [];
  const waiting = () => pendingBurns().find((p) => p.slug === x.slug && !p.error) ?? null;
  const run = async (g: Going, f: (s: OnStep) => Promise<{ n: number; actions: number }>, old: boolean) => {
    if (busy.current) return; busy.current = true; setBad(''); setStuck(null); setEnd(null); setGoing(g); let sig = g.sig;
    try { const r = await f((step, s) => { if (s) sig = s; setGoing((q) => q && { ...q, step, sig }); }); setEnd({ ...r, sig, key: g.key, coins: g.coins }); setHeld(null); setWant(0); setOwn(''); sfx.lock(); }
    catch (e) { const p = waiting(); setStuck(p); setBad(p || old ? (e as Error).message || 'That did not work. Please try again.' : said(e)); }
    finally { busy.current = false; setGoing(null); look((n) => n + 1); }
  };
  const go = (p: Pending) => run({ step: p.sig ? 'solana' : 'ready', sig: p.sig, coins: p.coins, key: p.key }, (s) => resume(x, p.sig, s), true);
  // a burn from an earlier visit comes first
  useEffect(() => { const p = waiting(); if (p) void go(p); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const view = going ? 'going' : end ? 'end' : stuck ? 'stuck' : held ? 'sure' : 'pick', was = useRef(view);
  // the next step stands where the last one was, also on a phone. The heading gets the focus, never the button that burns
  useEffect(() => { if (was.current === view) return; was.current = view; const e = form.current; if (!e) return; const top = e.getBoundingClientRect().top; if (top < 0 || top > innerHeight * 0.6) e.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); e.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); }, [view]);
  const found = async (w: Wallet) => {
    setBad(''); const address = await w.connect(), [r, lost] = await Promise.all([ask(`/c/${x.slug}/burn?wallet=${address}`).then((q) => q.json()) as Promise<{ amount: string; all: string }>, lostBurns(x, address).catch(() => [] as Pending[])]);
    const p = lost.find((q) => !q.error); if (p) { void go(p); return; }
    const amount = BigInt(r.amount || 0), all = BigInt(r.all || 0), need = BigInt(want) * unit;
    if (amount < need) throw new Error(all < need ? `This wallet holds ${coins(all, gas.decimals)} ${COIN}. You chose ${num(want)}. Nothing was burned.` : `The ${COIN} of this wallet are in more than one place. The most it can burn at once is ${coins(amount, gas.decimals)}. Choose less, or put them together first.`);
    setHeld({ w, address, amount, all });
  };
  const at = going ? (going.step === 'solana' ? 1 : going.step === 'block' || going.step === 'done' ? 2 : 0) : end ? 2 : held || stuck ? 0 : undefined;
  return <div className="wrap page fu"><section className="fu-top"><div className="fu-head"><Title /><p className="lead">Everyone has {num(x.free)} free actions a day. After those, fuel pays: you burn {COIN} on Solana, and {num(per)} {COIN} become one action here.</p>
      <dl className="fu-have"><div><dt>{fuel?.actions === 1 ? 'action of fuel in this browser' : 'actions of fuel in this browser'}</dt><dd className="mono">{on && fuel ? num(fuel.actions) : on && !me() ? '0' : '–'}</dd></div><div><dt>of {num(x.free)} free ones left today</dt><dd className="mono">{on ? num(free) : '–'}</dd></div></dl></div><Picture at={at} /></section>
    <div className="fu-do" ref={form}><div className="fu-form">
      {refused.map((p) => <div className="fu-back" key={p.sig + p.at}><p className="fu-bad" style={{ margin: 0 }}><Warn /><span>An earlier burn{p.coins > 0 && ` of ${num(p.coins)} ${COIN}`} gave no fuel. {p.error}</span></p><div className="row">{p.sig && <OnSolana sig={p.sig}>See it on Solana</OnSolana>}<button className="link" onClick={() => { forget(p.sig); look((n) => n + 1); }}>Hide this</button></div></div>)}
      {view === 'going' ? <Steps g={going!} /> : view === 'end' ? <Finished x={x} e={end!} again={() => setEnd(null)} /> : view === 'stuck' ? <Stuck p={stuck!} bad={bad} again={() => void go(stuck!)} />
        : view === 'sure' ? <Sure x={x} held={held!} want={want} per={per} bad={bad} back={() => { setHeld(null); setBad(''); }} go={() => void run({ step: 'ready', sig: '', coins: want, key: me() }, (s) => burn(x, only(held!), want, s), false)} />
        : <><Pick per={per} want={want} own={own} set={(n, t) => { setWant(n); setOwn(t); setBad(''); }} /><Wallets want={want} found={found} bad={bad} setBad={setBad} /></>}
    </div><Know x={x} per={per} /></div>
    <Burned x={x} k={8} link={false} /></div>;
}

function Pick({ per, want, own, set }: { per: number; want: number; own: string; set: (n: number, text: string) => void }) {
  const why = (n: number) => (!Number.isInteger(n) || n < MIN ? `The least is ${num(MIN)}.` : n > MOST ? `At most ${num(MOST)} at once.` : n % per ? `Only whole actions: ${num(Math.floor(n / per) * per)} or ${num(Math.ceil(n / per) * per)}.` : ''), typed = own ? Number(own) : 0, no = own ? why(typed) : '';
  return <section><h2 tabIndex={-1}>How much do you want to burn?</h2><div className="fu-pick" role="group" aria-label="Amount">{OFFERS.map((n) => <button key={n} type="button" aria-pressed={!own && want === n} onClick={() => set(n, '')}><b>{num(n)}</b><span>{many(n / per, 'action')}</span></button>)}</div>
    <div className="fu-own"><label className="label" htmlFor="fu-own">Or your own amount</label><div><input id="fu-own" className="field mono" inputMode="numeric" autoComplete="off" value={own} aria-invalid={!!no} aria-describedby="fu-say" onChange={(e) => { const t = e.target.value.replace(/\D/g, '').slice(0, 7), n = Number(t); set(t && !why(n) ? n : 0, t); }} /><span>{COIN}</span></div><p className="help" id="fu-say" role="status">{no || (own ? `That is ${many(typed / per, 'action')}.` : `In steps of ${num(per)}, up to ${num(MOST)}.`)}</p></div></section>;
}
function Wallets({ want, found, bad, setBad }: { want: number; found: (w: Wallet) => Promise<void>; bad: string; setBad: (t: string) => void }) {
  const l = useWallets(), on = useMounted(), [busy, setBusy] = useState(''), [phone, setPhone] = useState(false); useEffect(() => { setPhone(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent)); }, []);
  const go = async (w: Wallet) => { if (busy) return; if (!want) { setBad('Choose an amount first.'); return; } setBusy(w.name); try { await found(w); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  return <section className="signin"><h2>Pick your wallet</h2><p className="soft">This only looks at the balance. Nothing is burned yet.</p>
    {on && l.length > 0 && <ul className="si-list">{l.map((w) => <li key={w.name}><button disabled={!!busy} data-busy={busy === w.name || undefined} onClick={() => void go(w)}>{/* eslint-disable-next-line @next/next/no-img-element */}{w.icon && <img src={w.icon} alt="" width={28} height={28} />}<b>{w.name}</b><span>{busy === w.name ? 'Looking' : want ? 'Continue' : 'Choose an amount first'}</span></button></li>)}</ul>}
    {on && !l.length && (phone ? <><p className="si-none">Open this page in your wallet app. The fuel then belongs to the browser inside that app, so use the chain there too.</p><ul className="si-list">{inside().map(([n, u]) => <li key={n}><a href={u}><b>{n}</b><span>Open there</span></a></li>)}</ul></> : <p className="si-none">No wallet found in this browser. Add a Solana wallet such as Phantom, Solflare or Backpack, then reload this page.</p>)}
    {bad && <p className="si-bad" role="alert"><Warn /><span>{bad}</span></p>}</section>;
}
/** the one clear last step. The button wakes up a moment later, so a double click on the wallet can never burn */
function Sure({ x, held, want, per, bad, back, go }: { x: Chain; held: Held; want: number; per: number; bad: string; back: () => void; go: () => void }) {
  const [ready, setReady] = useState(false), d = x.gas!.decimals; useEffect(() => { const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  return <section className="fu-sure enter"><h2 tabIndex={-1}>You are about to burn</h2><p className="fu-big mono">{num(want)}<small>{COIN}</small></p>
    <dl className="kv"><dt>You get</dt><dd>{many(want / per, 'action')} on {x.name}</dd><dt>Wallet</dt><dd><span className="mono">{cut(held.address, 6)}</span> in {held.w.name}</dd><dt>It holds now</dt><dd className="mono">{coins(held.all, d)} {COIN}</dd><dt>After the burn</dt><dd className="mono">{coins(held.all - BigInt(want) * 10n ** BigInt(d), d)} {COIN}</dd></dl>
    <p className="fu-never">This can’t be undone. The coins are gone forever.</p>
    <ul><li>Fuel only works on this chain. It can’t be sold, moved or turned back into {COIN}.</li><li>It belongs to this browser. If you clear this site’s data and did not <Link className="link" href="/me">save your key</Link>, the fuel is lost.</li><li>The burn is public, so people can see which wallet fueled this key.</li><li>Solana takes its own small fee in SOL. Your wallet shows it.</li></ul>
    {bad && <p className="fu-bad" role="alert"><Warn /><span>{bad}</span></p>}
    <div className="row"><button type="button" className="btn big" disabled={!ready} onClick={go}>Burn {num(want)} {COIN}</button><button type="button" className="btn alt big" onClick={back}>Go back</button></div><p className="help">Your wallet opens next and asks you once more.</p></section>;
}
const AT: Record<Step, number> = { ready: 0, wallet: 0, solana: 1, block: 2, done: 3 };
function Steps({ g }: { g: Going }) {
  const at = AT[g.step], l: [string, string][] = [['Your wallet', g.step === 'ready' ? 'Getting the burn ready.' : 'Look at your wallet and sign there.'], ['Solana', 'Waiting until the burn is final. That often takes about 15 seconds.'], ['The block', 'The chain checks the burn and writes it down.'], ['Done', 'The fuel is on your key.']];
  return <section><h2 tabIndex={-1}>{g.coins > 0 ? `Burning ${num(g.coins)} ${COIN}` : 'Your burn is on its way'}</h2><ol className="fu-steps" aria-live="polite">{l.map(([t, d], i) => <li key={t} data-s={i < at ? 'done' : i === at ? 'now' : undefined} aria-current={i === at ? 'step' : undefined}>{i < at ? <Check /> : <i aria-hidden />}<b>{t}</b>{i === at && <span>{d}{i === 1 && g.sig && <> <OnSolana sig={g.sig}>See it on Solana</OnSolana></>}</span>}</li>)}</ol><p className="help">{at === 0 ? 'Nothing is burned until you sign.' : 'You can close this page. The burn is on Solana, and it is taken up again when you come back in this browser.'}</p></section>;
}
function Finished({ x, e, again }: { x: Chain; e: End; again: () => void }) {
  const mine = !e.key || e.key === me();
  return <section><h2 tabIndex={-1}>{e.coins > 0 ? `${num(e.coins)} ${COIN} burned.` : 'Your burn is in a block.'}</h2><div className="fu-end enter"><p className="lead">{many(e.actions, 'action')} of fuel {mine ? 'for this browser' : <>for the browser key <span className="mono">{cut(e.key, 6)}</span>, which the burn names</>}. After your free actions, fuel is used by itself.</p><dl className="kv" style={{ marginTop: 20 }}><dt>Written in</dt><dd><Link className="link" href={`/c/${x.slug}/block/${e.n}`}>block {num(e.n)}</Link></dd>{e.sig && <><dt>The burn</dt><dd><OnSolana sig={e.sig}>See it on Solana</OnSolana></dd></>}</dl><div className="row"><Link className="btn" href={`/c/${x.slug}`}>Use the chain</Link><button className="btn alt" onClick={again}>Burn more</button></div></div></section>;
}
/** the burn may be out there, but it is not in a block yet */
function Stuck({ p, bad, again }: { p: Pending; bad: string; again: () => void }) {
  return <section><h2 tabIndex={-1}>{p.sig ? 'Your burn is not in a block yet.' : 'It is not clear yet if the burn went out.'}</h2><p className="fu-bad" role="alert"><Warn /><span>{bad}</span></p><p className="help" style={{ maxWidth: '38em' }}>{p.sig ? 'If the burn went through on Solana, it is not lost: it says which key gets the fuel. Don’t burn again. Look again in a moment, or come back later in this browser.' : 'Don’t burn again before this is clear. Looking again asks Solana what happened.'}</p><div className="row" style={{ marginTop: 20, alignItems: 'center', gap: 18 }}><button className="btn" onClick={again}>Look again</button>{p.sig && <OnSolana sig={p.sig}>See it on Solana</OnSolana>}</div></section>;
}
const Know = ({ x, per }: { x: Chain; per: number }) => <aside className="fu-know"><h2>How it works</h2><ul><li>You burn {COIN} from your own wallet. Nobody receives it, also not Fork.</li><li>The chain checks the burn on Solana: the right coin, final, and never counted twice.</li><li>{num(per)} {COIN} is one action. This stands in a block and can’t change.</li><li>Your {num(x.free)} free actions a day stay, and they are always used first.</li></ul><p className="soft small">Our server sees the burn first and writes it into a block. It could be late or leave one out. It can’t invent one without <Link className="link" href={`/check/${x.slug}`}>the check in your browser</Link> seeing it. <Link className="link" href="/docs#fuel">Read more</Link></p></aside>;
