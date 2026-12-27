'use client';
import './coin.css'; import { useState } from 'react'; import { BRAND, GITHUB_URL, X_URL } from '@/lib/brand';
/** the X logo, as a link to our account */
export const XLogo = () => <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>;
export const XLink = () => (X_URL ? <a className="icon xlink" href={X_URL} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X, @${BRAND.x}`} title={`@${BRAND.x}`}><XLogo /></a> : null);
/** the GitHub logo, as a link to our code */
export const GitHubLogo = () => <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" /></svg>;
export const GitHubLink = () => (GITHUB_URL ? <a className="icon xlink" href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label={`The code of ${BRAND.name} on GitHub`} title="The code on GitHub"><GitHubLogo /></a> : null);
async function copy(t: string) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } }
/** the address of the coin on Solana, copied with one press, and our X account */
export function CoinBar() {
  const [ok, set] = useState(false), ca = BRAND.mint;
  return <div className="coinbar">
    <button type="button" className="ca" aria-label={`Copy the address of $${BRAND.ticker}: ${ca}`} onClick={() => { void copy(ca); set(true); setTimeout(() => set(false), 1600); }}><b>${BRAND.ticker}</b><span className="mono ca-l">{ca}</span><span className="mono ca-s">{ca.slice(0, 8)}…{ca.slice(-8)}</span><i data-ok={ok || undefined}>{ok ? 'Copied' : 'Copy CA'}</i></button>
    {X_URL && <a className="ca-x" href={X_URL} target="_blank" rel="noreferrer" aria-label={`@${BRAND.x} on X`}><XLogo /><span>@{BRAND.x}</span></a>}
  </div>;
}
