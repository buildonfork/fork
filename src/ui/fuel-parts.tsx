'use client';
import './fuel.css'; import type { ReactNode } from 'react'; import Link from 'next/link';
import { BRAND } from '@/lib/brand'; import { ago, allTxs, loaded, num, timeOf, type Chain, type Tx } from '@/lib/chains'; import { solanaLink } from '@/lib/burn';
/** what other pages show about fuel. No wallet in here, so they stay light */
export const COIN = '$' + BRAND.ticker;
/** base units as whole coins, with decimals only where there are some */
export function coins(base: string | number | bigint, decimals = 6): string { const v = BigInt(base), d = 10n ** BigInt(decimals), rest = v % d; return (v / d).toLocaleString('en-US') + (rest ? '.' + rest.toString().padStart(decimals, '0').replace(/0+$/, '') : ''); }
/** the burn an action writes down, or null for every other action */
export const burnOf = (t: Tx): { sig: string; amount: string; key: string } | null => (t.app.startsWith('fuel-') && t.data.burn ? { sig: String(t.data.burn), amount: String(t.data.amount), key: String(t.data.key) } : null);
/** whose action it is: Fork writes a burn into a block, but the fuel is somebody else’s */
export const doerOf = (t: Tx) => burnOf(t)?.key ?? t.from;
export const OnSolana = ({ sig, children }: { sig: string; children: ReactNode }) => <a className="link" href={solanaLink(sig)} target="_blank" rel="noreferrer">{children}</a>;
/** "1,000 $FORK burned on Solana", as a link to the burn */
export const BurnLine = ({ x, t }: { x: Chain; t: Tx }) => { const b = burnOf(t); return b && <OnSolana sig={b.sig}>{coins(b.amount, x.gas?.decimals)} {COIN} burned on Solana</OnSolana>; };
/** everything that was burned. This browser adds it up from the blocks as soon as it has them all, before that it is the server's number */
export function burnedOn(x: Chain): { burned: bigint; burns: number } { if (!loaded(x)) return { burned: BigInt(x.gas?.burned ?? 0), burns: x.gas?.burns ?? 0 }; let burned = 0n, burns = 0; for (const t of allTxs(x)) { const b = burnOf(t); if (b) { burned += BigInt(b.amount); burns++; } } return { burned, burns }; }
export const Total = ({ x }: { x: Chain }) => (x.gas ? <>{coins(burnedOn(x).burned, x.gas.decimals)} {COIN} burned so far</> : null);
/** the locked part of the supply. The number leads to the lock itself */
export const Locked = () => <>Supply locked: <a className="link" href={`https://app.streamflow.finance/contract/solana/mainnet/${BRAND.lock.at}`} target="_blank" rel="noreferrer">{BRAND.lock.share}</a></>;
/** the total, how many burns, and the newest ones */
export function Burned({ x, k = 5, link = true }: { x: Chain; k?: number; link?: boolean }) {
  if (!x.gas) return null; const l = allTxs(x).filter(burnOf).slice(-k).reverse(), { burned, burns } = burnedOn(x);
  return <section className="burned" aria-label={link ? 'Locked supply and fuel' : `Burned ${COIN}`}><div className="bu-t"><h2>{link ? <Locked /> : <Total x={x} />}</h2><p className="soft">{link && burns > 0 && `Fuel used: ${coins(burned, x.gas.decimals)} ${COIN}. `}{burns ? `${num(burns)} ${burns === 1 ? 'burn' : 'burns'}, counted from the blocks. ` : ''}{coins(x.gas.price, x.gas.decimals)} {COIN} is one action.</p>{link && <Link className="btn alt" href="/fuel">Get fuel</Link>}</div>
    {l.length > 0 ? <ol className="bu-l">{l.map((t) => <li key={t.id}><BurnLine x={x} t={t} /><Link className="link mono" href={`/c/${x.slug}/block/${t.n}`}>block {num(t.n)}</Link><span className="soft" suppressHydrationWarning>{ago(timeOf(x, t.n))}</span></li>)}</ol> : <p className="soft bu-0">Every burn will stand here, with its block and its place on Solana.</p>}</section>;
}
