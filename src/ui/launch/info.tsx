'use client';
import './info.css'; import Link from 'next/link'; import { BRAND, SLUG } from '@/lib/brand'; import { AppShot } from './fields'; import { soon, templateInfo, type Star } from '@/lib/chains'; import { COIN } from '@/lib/coin'; import type { Art } from '@/star/art';

/** all parts of the fee of one trade before graduation, in percent */
const FEE = COIN.toLauncher + COIN.toFork + COIN.toRaydium;

/** What happens after you press the button. The drawing is the one of the whole site: one line, and a second one that leaves it */
const WAY: [string, string][] = [
  ['You fill in the form.', 'A coin needs a picture, a name and a ticker. A sentence and links if you want.'],
  ['Your wallet signs.', `You see the cost and the fees first. Then Raydium’s program makes the coin on Solana. It costs about ${COIN.cost} SOL.`],
  [`${BRAND.name} starts its chain.`, 'Our server sees the coin on Solana and starts the chain. The Crown and The Wall are on it, in the colors of your picture.'],
  ['You send the link.', 'People trade the coin on Raydium and play on the chain, for free. The blocks remember who did what.'],
];
export function HowLaunch({ className = '' }: { className?: string }) {
  return <ol className={'lway ' + className}>{WAY.map(([t, d], i) => <li key={t} data-own={i > 1 || undefined}>{i === 2 && <svg viewBox="0 0 28 48" width="28" height="48" aria-hidden><path d="M1 0V8L26 33V48" /></svg>}<i aria-hidden /><h3>{t}</h3><p>{d}</p></li>)}</ol>;
}
const GETS: [string, string, string, string][] = [
  ['A chain of its own', 'It makes its own blocks and has its own settings.', `/c/${SLUG}`, 'See one running'],
  ['A block explorer', 'Anyone can open every block and see who did what, in plain words.', `/c/${SLUG}?tab=blocks`, 'Open some blocks'],
  ['A page for checking', 'Your browser runs the blocks again with the same engine. If one is wrong, you see it.', `/check/${SLUG}`, 'Check the blocks'],
];
const PLAY: [Star, string][] = [['crown', 'One crown. Anyone can take it.'], ['wall', 'Your picture in 4,096 tiles. Everyone repaints a few.'], ['island', 'Claim a field and build on it.'], ['arena', 'Chess with a ladder.']];
const COSTS: [string, string, string][] = [
  ['The launch', `About ${COIN.cost} SOL`, `It goes to Solana and Raydium for the accounts of the coin. ${BRAND.name} takes nothing for it. Your wallet shows the exact amount before you sign.`],
  ['Each trade at the start', `${FEE}%`, `${COIN.toLauncher}% goes to you, ${COIN.toFork}% to ${BRAND.name} and ${COIN.toRaydium}% to Raydium. The person who trades pays it.`],
  [`After ${COIN.target} SOL`, '2.3%', 'The coin moves to a normal pool on Raydium: 0.2% pool fee and 2.1% creator fee. Raydium keeps 5% of the creator fee, and the rest goes to you.'],
  ['Only a chain', 'Free', 'A chain without a coin costs nothing and needs no wallet.'],
];
const ASK: [string, string][] = [
  ['Do I need to write code?', 'No. You fill in a form, and your wallet signs once.'],
  [`What happens at ${COIN.target} SOL?`, `When ${COIN.target} SOL have been collected, the coin graduates. Raydium opens a normal pool for it and burns the liquidity, so nobody can take it out. Many coins never get that far.`],
  ['How do I collect my part?', `Open your coin on Discover and press “Did you launch it?”. Your wallet takes it straight from Raydium. Use the wallet you launched with. Before graduation it is ${COIN.toLauncher}% of each trade. ${BRAND.name} never holds it for you.`],
  ['What can I still change afterwards?', `You can’t change anything. The name, the ticker and the number of coins are fixed on Solana, and the chain keeps its settings. ${BRAND.name} could change its fee setting on Raydium, up to Raydium’s limit of 5%. Look at everything once more before you sign.`],
  ['Is my coin on my chain?', 'No. The coin stays on Solana. The chain is the place where its people play. Nothing on the chain has a price or can be sold.'],
  ['What if the page closes in between?', 'The coin may be there already, and its chain is not. This browser remembers it. Come back to this page, and it offers to start the chain. You don’t pay for the coin twice.'],
  ['Can I start only a chain?', 'Yes. It is free and needs no wallet. Everybody has a number of free actions a day, and you choose how many.'],
  ['What if nobody uses my chain?', 'It goes to sleep one minute after the last visitor leaves, or ten minutes after the last action, and makes no blocks. It wakes up when somebody comes.'],
  ['What if I clear my browser?', 'Then the key is gone, and nobody can bring it back. The chain goes on, but your new key is a new person on it.'],
  ['Who runs it?', `${BRAND.name} makes the blocks on its own server. Anyone can check them in a browser.`],
];
/** everything somebody wants to know before they start, under the form */
export function LaunchInfo({ start, art }: { start: () => void; /** the picture in the form above: everything here wears its colors */ art: Art }) {
  return <div className="linfo">
    <section className="wrap sec lsplit"><div className="hang"><h2>A coin, and its own chain.</h2><p className="lead">You launch the coin with your own wallet. {BRAND.name} never sees its key.</p></div><HowLaunch /></section>
    <section className="wrap sec lsplit"><div className="hang"><h2>What it costs.</h2><p className="lead">Nobody can promise you a price or a buyer.</p></div><dl className="lcosts">{COSTS.map(([t, b, d]) => <div key={t}><dt>{t}</dt><dd><b>{b}</b><p>{d}</p></dd></div>)}</dl></section>
    <section className="wrap sec"><div className="hang"><h2>What comes with your chain.</h2><p className="lead">The Crown and The Wall run from the first block. People pick one name and keep it in both.</p></div>
      <ul className="lplay">{PLAY.map(([t, d]) => <li key={t}>{soon(t) ? <div><span className="lshot"><AppShot t={t} art={art} /></span><h3>{templateInfo(t)[0]}</h3><p>{d} In development.</p></div> : <Link href={`/apps/${t}-${SLUG}`}><span className="lshot"><AppShot t={t} art={art} /></span><h3>{templateInfo(t)[0]}</h3><p>{d}</p></Link>}</li>)}</ul><ul className="lgets">{GETS.map(([t, d, to, a]) => <li key={t}><h3>{t}</h3><p>{d}</p><Link className="link" href={to}>{a}</Link></li>)}</ul></section>
    <section className="wrap sec lsplit"><div className="hang"><h2>Good to know.</h2><p className="lead"><Link className="link" href="/docs#coin">Read all of it in the docs</Link></p></div><div className="lask">{ASK.map(([q, a]) => <details key={q}><summary>{q}<i aria-hidden /></summary><p>{a}</p></details>)}</div></section>
    <section className="wrap sec lend"><h2>Ready when you are.</h2><button type="button" className="btn big" onClick={start}>Start with a name</button></section></div>;
}
