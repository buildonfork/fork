'use client';
import './home-coin.css'; import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'; import Link from 'next/link';
import { BRAND, SLUG } from '@/lib/brand'; import { ago, chain, cut, height, lastBlocks, makerName, me, net, num, useLive, type Chain, type SBlock } from '@/lib/chains'; import { useMakers, type Makers } from '@/lib/maker'; import { polls } from '@/lib/votes';
import { CoinBar } from './coin'; import { Locked } from './fuel-parts'; import { Unreachable } from './kit'; import { Odo, useMounted, useTick } from './parts'; import { Fill, lead, leftSay, open } from './vote-parts'; import { AskHere } from './build/news'; import { EnginesNow, enginesShort } from './engines';

const COIN = '$' + BRAND.ticker, SHOWN = 6;
const called = (p: { key: string; name: string }) => (p.key && p.key === me() ? 'you' : p.name || cut(p.key));
/** the hill in front of the moon: engraved ridges, the near ones cover the far ones */
function Hill() {
  const rows = useMemo(() => Array.from({ length: 19 }, (_, r) => { let d = ''; for (let x = 0; x <= 800; x += 10) { const u = (x - 400 - r * 9) / 800, top = 150 * Math.exp(-u * u * (15 - r * 0.45)) * (1 - r / 27), y = 176 + r * 9.5 - top - 9 * Math.sin(x / 74 + r * 0.32) - 5 * Math.sin(x / 31 + r * 0.5) * (r / 19); d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`; } return d; }), []);
  return <svg className="hill" viewBox="0 0 800 340" preserveAspectRatio="none" aria-hidden>{rows.map((d, i) => <g key={i}><path d={`${d}V340H0Z`} fill="var(--page)" /><path d={d} fill="none" stroke="var(--ink)" strokeWidth="1" vectorEffect="non-scaling-stroke" opacity={0.62 - i * 0.026} /></g>)}</svg>;
}
function Moon({ x, b }: { x: Chain; b?: SBlock }) {
  return <div className="moonbox"><div className="moon"><p>Newest block</p><strong className="mono"><Odo value={num(height(x))} /></strong><p className="moon-by">{b && <>made by <b key={makerName(x, b)} className="glide">{makerName(x, b)}</b></>}</p></div><Hill /></div>;
}
/** the last blocks. The place of a plate is only a transform, so a new block pushes the others along */
function Road({ x, l }: { x: Chain; l: SBlock[] }) {
  return <ol className="road" aria-label="The last blocks">{l.map((b, i) => <li key={b.n} style={{ '--i': i } as CSSProperties} data-new={i === 0 || undefined} data-gone={i >= SHOWN || undefined} aria-hidden={i >= SHOWN || undefined}><Link href={`/c/${x.slug}/block/${b.n}`} tabIndex={i >= SHOWN ? -1 : undefined}><b className="mono">{num(b.n)}</b><span className="r-by">{makerName(x, b)}</span><span className="r-say">{b.txs.length ? b.txs[0].say : 'nothing happened'}</span><span className="r-e">{enginesShort(x, b)}</span><span className="r-t">{ago(b.time)}</span></Link></li>)}</ol>;
}
/** one sentence instead of a wall of numbers */
function Now({ x, m }: { x: Chain; m: Makers | null }) {
  const on = m?.online.length ?? 0, kept = useRef<Makers['turn']>(null); if (m?.turn) kept.current = m.turn; /* between two turns the last one stays, so the sentence does not jump */ const turn = on ? kept.current : null;
  return <p className="nowsay">{m && <><span>{on ? <><b><Odo value={num(on)} /></b> {on === 1 ? 'holder is' : 'holders are'} online now.</> : 'No holder is online now, so Fork makes the blocks.'}</span>{' '}{turn && <span>Block <b><Odo value={num(turn.n)} /></b> is <b key={turn.key} className="glide">{called(turn) === 'you' ? 'your' : `${called(turn)}’s`}</b> turn.</span>}{' '}</>}<span><b><Odo value={num(x.actions)} /></b> {x.actions === 1 ? 'action' : 'actions'} by <b><Odo value={num(x.people)} /></b> {x.people === 1 ? 'person' : 'people'} so far.</span></p>;
}
function Teaser({ x }: { x: Chain }) {
  const p = polls(x)[0]; if (!p) return null; const t = Date.now(), on = open(p, t), top = lead(p), all = p.counts.reduce((a, b) => a + b, 0);
  return <Link href="/vote" className="teaser"><span className="t-q"><small>{on ? 'Holders are voting' : 'The last vote'}</small><b>{p.question}</b></span><span className="t-c"><span><b>{top.length ? top.map((i) => p.choices[i]).join(' and ') : 'No votes yet'}</b>{top.length > 0 && <span className="soft">{top.length > 1 ? 'tied' : on ? 'leads' : 'won'}, {num(p.counts[top[0]])} of {num(all)}</span>}</span><Fill part={top.length ? p.counts[top[0]] / all : 0} /></span><span className="t-t mono">{on ? leftSay(p.ends - t) : 'Over'}</span></Link>;
}
/** the opening screen: one live line that leads to the chain below */
export function CoinLive() {
  useLive(); const mounted = useMounted(), x = mounted ? chain(SLUG) : undefined, b = x ? lastBlocks(x, 1)[0] : undefined;
  return <a className="coinlive" href="#coin" data-on={!!b || undefined}><i aria-hidden /><span>{COIN} has its own chain</span>{x && b && <span className="cl-n">Block <b className="mono"><Odo value={num(b.n)} /></b> by {makerName(x, b)}</span>}</a>;
}
export function HomeCoin() {
  useLive(); useTick(1000); const mounted = useMounted(), makers = useMakers(SLUG), x = mounted ? chain(SLUG) : undefined, [calm, setCalm] = useState(true), l = x ? lastBlocks(x, SHOWN + 1) : [], has = l.length > 0;
  // the first plates simply stand there. Only blocks made while you watch slide in
  useEffect(() => { if (has) { const t = setTimeout(() => setCalm(false), 600); return () => clearTimeout(t); } }, [has]);
  return <section id="coin" className="coin" data-still={calm || undefined} aria-label={`The chain of ${COIN}`}><div className="wrap">
    <div className="coin-g"><div className="coin-t hang"><h2>{COIN} has its own chain.</h2><p className="lead">Its holders make the blocks, in their browsers. Fork picks whose turn it is, checks every block, and makes it when nobody is there.</p><CoinBar /><div className="row"><Link className="btn big" href="/make">Make blocks</Link><Link className="btn alt big" href="/vote">Vote</Link></div><p className="soft small">For wallets with at least {num(makers?.min || 10000)} {COIN}. Making blocks and voting earn nothing. <Link className="link" href={`/c/${SLUG}`}>Open the chain</Link></p></div>
      {x && <Moon x={x} b={l[0]} />}</div>
    {x ? <><Road x={x} l={l} /><Now x={x} m={makers} /><p className="nowsay eng"><EnginesNow x={x} /></p><p className="coin-burn"><b><Locked /></b></p><AskHere id="ask-home" /><Teaser x={x} /></> : mounted && net() === 'off' ? <Unreachable /> : <div className="road" aria-hidden />}
  </div></section>;
}
