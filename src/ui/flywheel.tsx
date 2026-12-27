import Link from 'next/link'; import type { ReactNode } from 'react'; import { BRAND } from '@/lib/brand'; import './flywheel.css';
/** The page /flywheel: it only explains, nothing on it runs */
const ONE = '0.5 SOL', COIN = `$${BRAND.ticker}`;
const f = (n: number) => n.toFixed(1), at = (r: number, a: number) => `${f(300 + r * Math.cos(a))} ${f(300 + r * Math.sin(a))}`;
/** the blades of the wheel: fine curved lines, like the engraving of the banner */
const BLADES = Array.from({ length: 144 }, (_, i) => { const a = (i / 144) * Math.PI * 2; return `M${at(128, a)}Q${at(176, a + 0.1)} ${at(212, a + 0.42)}`; }).join(''), RINGS = [118, 122, 126, 214, 218, 222, 226];
const Wheel = () => <div className="fw-pic" role="img" aria-label={`People trade, fees come in, the bot buys for ${ONE}, and that buy is a new trade.`}>
  <svg viewBox="0 0 600 600" aria-hidden="true"><g fill="none" stroke="currentColor">{RINGS.map((r) => <circle key={r} cx="300" cy="300" r={r} strokeOpacity=".26" />)}</g><path className="fw-turn" d={BLADES} fill="none" stroke="currentColor" strokeOpacity=".5" /><g className="fw-run"><circle cx="300" cy="80" r="7" fill="var(--moon)" /></g><circle cx="300" cy="300" r="106" fill="var(--moon)" /></svg>
  <p className="fw-mid"><b>{ONE}</b><span>at a time</span></p>{['People trade', 'Fees come in', 'The bot buys', 'A new trade'].map((t, i) => <span key={t} className={`fw-l l${i}`}>{t}</span>)}
</div>;
const STEPS: [string, ReactNode][] = [
  ['People trade.', <>Every trade of {COIN} and of the coins launched on {BRAND.name} has a small fee in it.</>],
  ['Fees come in.', <>A part of each fee belongs to {BRAND.name}. That part is what drives the wheel.</>],
  ['The bot buys.', <>It spends 100% of those fees on buybacks, {ONE} at a time.</>],
  ['It goes around again.', <>A buyback is a trade too, so a small part of it can come back as a fee and pay for the next one.</>],
];
const RULES: [string, ReactNode][] = [
  ['What it spends', <>100% of the fees {BRAND.name} earns</>],
  ['What it buys', <>{COIN} and the <Link className="link" href="/discover">top coins launched on {BRAND.name}</Link></>],
  ['One buy', ONE], ['When it buys', 'On dips, and when a coin pumps'], ['How fast', 'Slowly, one small buy after another'], ['Hours', '24 hours a day, 7 days a week'],
];
const FEES: [string, string, ReactNode][] = [
  [`Coins launched on ${BRAND.name}`, '2%', 'of each trade, until the coin graduates'],
  [COIN, 'About 2%', 'of each trade on Raydium'],
];
const ASKED: [string, ReactNode][] = [
  ['Do I have to do anything?', 'No. There is nothing to sign up for, nothing to lock and nothing to claim.'],
  ['Does it touch my wallet?', 'No. The bot trades with its own wallet. This page never asks you to connect yours.'],
  ['Why not one big buy?', 'Small buys spread the same fees over a longer time. The bot can be there on a quiet night as well as on a busy day.'],
  ['Which coins can it buy?', <>{COIN}, and the top coins that were launched on {BRAND.name}. Coins from other launchpads are not part of it.</>],
  ['Does it always have something to spend?', 'It only spends fees that came in. More trades mean more buybacks, and fewer trades mean fewer.'],
  ['Does the launcher of a coin lose anything?', <>No. The 1% for the person who launched stays theirs. The bot only uses the part that belongs to {BRAND.name}.</>],
  ['Will the price go up?', 'Nobody can promise that. A buyback is a buy like any other, and you can lose what you pay for a coin.'],
];
export const FlywheelPage = () => <div className="wrap page fw">
  <section className="fw-top"><div><h1>The {BRAND.name} flywheel.</h1><p className="lead">100% of the fees {BRAND.name} earns go into buybacks. A bot buys {COIN} and the top coins launched on {BRAND.name}, day and night.</p>
    <div className="row"><Link className="btn big" href="/discover">See the coins</Link><Link className="btn alt big" href="/launch">Launch a coin</Link></div></div><Wheel /></section>
  <section><h2>How it turns</h2><ol className="fw-steps">{STEPS.map(([t, d], i) => <li key={t}><span className="mono">{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}</ol></section>
  <section className="fw-two"><div><h2>The rules of the bot</h2><p className="lead">Small, slow and always on.</p></div><dl>{RULES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
  <section className="fw-two"><div><h2>Where the fees come from</h2><p className="lead">Only from trades. The parts of Raydium and of the people who launch their coin here are not touched.</p></div><dl>{FEES.map(([t, n, d]) => <div key={t}><dt>{t}</dt><dd><b>{n}</b> {d}</dd></div>)}</dl></section>
  <section className="fw-two"><h2>Good to know</h2><div className="fw-asked">{ASKED.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div></section>
</div>;
