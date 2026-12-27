'use client';
import './pair.css'; import Link from 'next/link'; import { Dot } from './pick'; import { num, type Chain } from '@/lib/chains'; import { money, useMarket } from '@/lib/market'; import { usePairs } from '@/lib/pair-coin';
/** the coins that were launched on this chain, and the way to launch the next one */
export function CoinsHere({ x }: { x: Chain }) {
  const p = usePairs(), l = x.coins ?? []; if (!l.length && !p?.coins.some((c) => c.slug === x.slug)) return null; return <List x={x} l={l} can={!!p?.coins.some((c) => c.slug === x.slug)} />;
}
function List({ x, l, can }: { x: Chain; l: NonNullable<Chain['coins']>; can: boolean }) {
  const m = useMarket(), d = m && typeof m === 'object' ? m : null, at = (mint: string) => d?.coins.find((c) => c.mint === mint);
  return <section className="wrap pcoins" aria-label={`Coins launched on ${x.name}`}><div className="pc-top"><h2>{l.length ? `${num(l.length)} ${l.length === 1 ? 'coin' : 'coins'} launched here` : 'No coin launched here yet'}</h2>{can && <Link className="btn alt" href={`/launch?pair=${x.slug}`}>Launch a coin on {x.name}</Link>}</div>
    {l.length > 0 && <ul>{l.slice(0, 60).map((c) => { const k = at(c.mint); return <li key={c.mint}><Link href={`/coin/${c.slug}`}>{k ? <Dot c={k} /> : <i className="ppic" />}<b>{c.name}</b><span className="mono soft">${c.ticker}</span><span className="mono pc-cap">{k ? money(k.cap, d!.usd) : '…'}</span></Link></li>; })}</ul>}</section>;
}
