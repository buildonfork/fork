'use client';
import './pages.css'; import './split/split.css'; import './discover.css'; import { useCallback, useEffect, useState } from 'react'; import Link from 'next/link';
import { Copy, Rail, State, useMounted, useTick } from './parts'; import { Height, NoChain } from './kit'; import { Chart, Line } from './chart'; import { OnSolana } from './fuel-parts'; import { said } from './holder'; import { Bad, COMMUNITY, Wallets, shortly, type Held } from './split/ask'; import { ClaimOf } from './split/claim';
import { ago, begin, chain, useLive } from '@/lib/chains'; import { many } from './real'; import { BRAND } from '@/lib/brand'; import { raydiumLink } from '@/lib/coin'; import { claimLaunch, isOurs, money, percent, pictureOf, tiny, useCoin, useMarket, waiting, type CoinNow, type OneCoin, type Waiting } from '@/lib/market';

const START = <Link className="btn" href="/launch">Launch a coin</Link>;
const Pic = ({ c, size }: { c: CoinNow; size: number }) => /* eslint-disable-next-line @next/next/no-img-element */ <img className="dpic" src={pictureOf(c)} alt="" width={size} height={size} loading="lazy" />;
const Official = ({ c }: { c: CoinNow }) => (isOurs(c) ? <span className="dofficial">Official</span> : null);
const Move = ({ c }: { c: CoinNow }) => (c.change === null ? null : <span className="mono dmove">{Math.abs(c.change) < 0.0005 ? '0%' : `${c.change > 0 ? '↑' : '↓'} ${percent(c.change)}`}<span className="sr">{c.change > 0 ? ' up' : ' down'}</span></span>);
const Off = () => <State kind="error" title="The prices can’t be reached." text="Our server or Solana does not answer right now. This page tries again by itself." />;

// ---- all coins
type Sort = 'big' | 'new' | 'move'; const BY: Record<Sort, (a: CoinNow, b: CoinNow) => number> = { big: (a, b) => b.cap - a.cap, new: (a, b) => b.born - a.born, move: (a, b) => (b.change ?? -9) - (a.change ?? -9) };
export function DiscoverPage() {
  const m = useMarket(), [sort, setSort] = useState<Sort>('big'), [q, setQ] = useState(''), data = m && typeof m === 'object' ? m : null, n = q.trim().toLowerCase().replace('$', ''), list = [...(data?.coins ?? [])].filter((c) => !n || c.name.toLowerCase().includes(n) || c.ticker.toLowerCase().includes(n) || c.mint === q.trim()).sort(BY[sort]), all = data?.coins.length ?? 0; useTick(15000);
  return <div className="wrap page discover"><div className="pagehead"><h1>Discover</h1><p className="lead">Coins with a chain of their own. Open one to see its chart.</p></div>
    {all > 2 && <div className="tools2"><input className="field" type="search" aria-label="Search coins" placeholder="Name, ticker or address" value={q} onChange={(e) => setQ(e.target.value)} /><Rail label="Order" value={sort} onChange={setSort} options={[{ v: 'big', t: 'Biggest' }, { v: 'new', t: 'Newest' }, { v: 'move', t: 'Most up' }]} /></div>}
    {m === null ? <State kind="loading" title="loading the coins" text="One moment." /> : !data ? <Off /> : !all ? <State kind="empty" title="No coins yet." text="The first one starts here." action={START} /> : !list.length ? <State kind="empty" title="No coin with that name." text="Try its ticker or its address." /> : <><ul className="dgrid">{list.map((c) => <li key={c.mint}><Link className="dcard" href={`/coin/${c.slug}`}><Pic c={c} size={320} /><div className="dtext"><h2>{c.name}<Official c={c} /></h2><p className="mono soft">${c.ticker}</p></div><div className="dnum"><p><b className="mono">{money(c.cap, data.usd)}</b><span className="soft small">market cap</span></p><p className="dright"><Move c={c} />{c.change !== null && <span className="soft small">{c.day ? 'today' : 'since launch'}</span>}</p></div><Line l={c.line} /></Link></li>)}</ul><div className="row dmore">{START}</div></>}
  </div>;
}

// ---- one coin
export function CoinPage({ slug }: { slug: string }) {
  const m = useCoin(slug); if (m === null) return <div className="wrap page"><State kind="loading" title={`loading ${slug}`} text="One moment." /></div>; if (m === 'off') return <div className="wrap page"><Off /></div>; if (m === 'none') return <NoCoin slug={slug} />; return <Room m={m} />;
}
function NoCoin({ slug }: { slug: string }) { useLive(); const on = useMounted(); useEffect(() => { begin(); }, []); const x = on ? chain(slug) : undefined; if (!x) return <NoChain slug={slug} />; return <div className="wrap page"><State top kind="empty" title={x.coin ? 'The price is not known yet.' : `${x.name} has no coin.`} text={x.coin ? 'The coin is very new. Look again in a minute.' : 'It is only a chain.'} action={<div className="row"><Link className="btn" href={`/c/${slug}`}>Open the chain</Link><Link className="btn alt" href="/discover">See all coins</Link></div>} /></div>; }
function Room({ m }: { m: OneCoin }) {
  const c = m.coin, on = useMounted(); useLive(); useTick(5000); useEffect(() => { begin(); }, []); const x = on ? chain(c.slug) : undefined, part = Math.min(1, c.raised / c.goal), split = x?.split?.from ? x.split : null;
  return <div className="wrap page coinp2"><header className="chead"><Pic c={c} size={88} /><div className="cname"><h1>{c.name}<Official c={c} /></h1><p className="cca"><span className="mono">${c.ticker}</span><span className="mono soft" title={c.mint} aria-label={`Address of the coin: ${c.mint}`}>{shortly(c.mint)}</span><Copy text={c.mint} /></p></div>
    <div className="cprice"><p className="mono big">{money(c.cap, m.usd)}</p><p><span className="soft">market cap</span> <Move c={c} />{c.change !== null && <span className="soft"> {c.day ? 'today' : 'since launch'}</span>}</p></div></header>
    <div className="cbody"><Chart m={m} /><aside className="cside">
      <a className="btn big" href={raydiumLink(c.mint)} target="_blank" rel="noreferrer">Buy or sell on Raydium</a>
      <dl className="cnums"><div><dt>One coin</dt><dd className="mono">{tiny(c.price, m.usd)}</dd></div>{x && <div><dt>People on its chain today</dt><dd className="mono">{x.today}</dd></div>}<div><dt>Chain started</dt><dd className="mono">{ago(c.born)}</dd></div></dl>
      {c.graduated ? <p className="soft small">Graduated. It trades in Raydium’s normal pool.</p> : <div className="cgrad"><p><span>On the way to graduation</span><span className="mono">{(part * 100).toFixed(part < 0.1 ? 1 : 0)}%</span></p><div className="gradbar" role="progressbar" aria-label="On the way to graduation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${Math.max(0.5, part * 100)}%` }} /></div><p className="soft small mono">{c.raised.toFixed(2)} of {c.goal} SOL</p></div>}
      {x && <Link className="cchain" href={`/c/${c.slug}`}><span><b>Its own chain</b><span className="soft small">{many(x.people, 'person', 'people')} so far</span></span><span className="mono">block <Height x={x} /></span></Link>}
      {!split && c.wallet && <Launcher c={c} />}</aside></div>
    {x?.about && <p className="lead cabout">{x.about}</p>}{split && <><p className="soft cabout">{COMMUNITY}</p><ClaimOf id={split.id} /></>}
  </div>;
}
/** never rounded up */
const sol = (n: bigint) => (Math.floor(Number(n) / 1e5) / 1e4).toFixed(4) + ' SOL';
/** the part of the trades that belongs to the wallet that launched the coin */
function Launcher({ c }: { c: CoinNow }) {
  const [open, setOpen] = useState(false), [held, setHeld] = useState<Held | null>(null), [w, setW] = useState<Waiting | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false), [sig, setSig] = useState(''), mine = held?.address === c.wallet, sum = w ? w.early + w.late : 0n;
  const look = useCallback(async () => { try { setW(await waiting(c.wallet, c.mint)); setBad(''); } catch (e) { setBad(said(e)); } }, [c.wallet, c.mint]); useEffect(() => { if (!mine) return; void look(); const i = setInterval(() => { if (!document.hidden) void look(); }, 15e3); return () => clearInterval(i); }, [mine, look]);
  const take = async () => { if (!held || busy) return; setBusy(true); setBad(''); setSig(''); try { setSig(await claimLaunch(held.w, held.address, c.mint)); await look(); } catch (e) { setBad(said(e)); } finally { setBusy(false); } };
  if (!open) return <button type="button" className="clink link" onClick={() => setOpen(true)}>Did you launch it? Claim your fees</button>;
  return <section className="cclaim sp" aria-label="Your fees"><h2>Your fees</h2>{!held ? <><p className="soft small">For the wallet that launched ${c.ticker}: 1% of each trade before graduation, about 2% after it. Connecting only shows your address.</p><Wallets found={setHeld} first /></>
    : <><p className="soft small"><span className="mono">{shortly(held.address)}</span> in {held.w.name}</p>{!mine ? <p role="status">This wallet didn’t launch ${c.ticker}. It was <span className="mono">{shortly(c.wallet)}</span>.</p> : !w ? !bad && <p role="status">Looking on Solana</p> : sum > 0n ? <><p className="mono cwait">{sol(sum)}</p>{w.early > 0n && <p className="soft small">This also takes the fees of your other coins that have not graduated.</p>}{w.deposit > 0n && <p className="soft small">The first time, Solana keeps {(Number(w.deposit) / 1e9).toFixed(4)} SOL for a coin account in your wallet. It is already taken off.</p>}<button type="button" className="btn" disabled={busy} onClick={() => void take()}>{busy ? 'Look at your wallet' : `Claim ${sol(sum)}`}</button></> : !sig && <p role="status">Nothing is waiting right now.</p>}
      {sig && <p role="status">It is in your wallet. <OnSolana sig={sig}>See it on Solana</OnSolana></p>}<Bad t={bad} /><button type="button" className="btn alt sm" disabled={busy} onClick={() => { setHeld(null); setW(null); setSig(''); setBad(''); }}>Use another wallet</button></>}</section>;
}
export const DISCOVER = `Coins with a chain of their own on ${BRAND.name}, with live charts.`;
