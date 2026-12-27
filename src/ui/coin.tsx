'use client';
import './coin.css'; import { useState } from 'react'; import { BRAND, X_URL } from '@/lib/brand';
/** the X logo, as a link to our account */
export const XLogo = () => <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>;
export const XLink = () => (X_URL ? <a className="icon xlink" href={X_URL} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X, @${BRAND.x}`} title={`@${BRAND.x}`}><XLogo /></a> : null);
async function copy(t: string) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } }
/** the address of the coin on Solana, copied with one press, and our X account */
export function CoinBar() {
  const [ok, set] = useState(false), ca = BRAND.mint;
  return <div className="coinbar">
    <button type="button" className="ca" aria-label={`Copy the address of $${BRAND.ticker}: ${ca}`} onClick={() => { void copy(ca); set(true); setTimeout(() => set(false), 1600); }}><b>${BRAND.ticker}</b><span className="mono ca-l">{ca}</span><span className="mono ca-s">{ca.slice(0, 8)}…{ca.slice(-8)}</span><i data-ok={ok || undefined}>{ok ? 'Copied' : 'Copy CA'}</i></button>
    {X_URL && <a className="ca-x" href={X_URL} target="_blank" rel="noreferrer" aria-label={`@${BRAND.x} on X`}><XLogo /><span>@{BRAND.x}</span></a>}
  </div>;
}
