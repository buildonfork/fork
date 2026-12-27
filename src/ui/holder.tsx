'use client';
import './makers.css'; import { useEffect, useState } from 'react';
import { Warn, useMounted } from './parts'; import { num } from '@/lib/chains'; import { signIn, signOut, useHolder, useWallets, type Holder, type Wallet } from '@/lib/holder'; import { useMakers } from '@/lib/maker'; import { SLUG } from '@/lib/brand';

const WHY = { make: { t: 'Sign in with your wallet', go: 'Make blocks', there: 'make blocks there' }, vote: { t: 'Sign in to vote', go: 'Continue', there: 'vote there' } };
/** opens this very page in the browser inside a wallet app. */
export const inside = (): [string, string][] => { const u = encodeURIComponent(location.origin + location.pathname), r = encodeURIComponent(location.origin); return [['Phantom', `https://phantom.com/ul/browse/${u}?ref=${r}`], ['Solflare', `https://solflare.com/ul/v1/browse/${u}?ref=${r}`], ['Backpack', `https://backpack.app/ul/v1/browse/${u}?ref=${r}`]]; };
export const said = (e: unknown) => { const s = e instanceof Error ? e.message : ''; return /reject|denied|declin|cancel/i.test(s) ? 'You said no in the wallet. Nothing happened. You can try again.' : s || 'That did not work. Please try again.'; };

/** the holder check, the same everywhere. onDone gets the holder, also when somebody was signed in already and presses the button */
export function SignIn({ why, onDone }: { why: 'vote' | 'make'; onDone: (h: Holder) => void }) {
  const wallets = useWallets(), h = useHolder(), makers = useMakers(SLUG), on = useMounted(), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [phone, setPhone] = useState(false), w = WHY[why];
  useEffect(() => { setPhone(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent)); }, []);
  const go = async (x: Wallet) => { if (busy) return; setBusy(x.name); setBad(''); try { onDone(await signIn(x)); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  if (h) return <div className="signin"><button className="btn big" onClick={() => onDone(h)}>{w.go}</button><p className="help">Signed in. Your wallet holds {num(Math.floor(h.amount))} $FORK. <button className="link" onClick={signOut}>Sign out</button></p></div>;
  return <div className="signin"><h2>{w.t}</h2><p className="soft">You need {makers ? num(makers.min) : 'some'} $FORK or more in your wallet.</p>
    {on && wallets.length > 0 && <ul className="si-list">{wallets.map((x) => <li key={x.name}><button disabled={!!busy} data-busy={busy === x.name || undefined} onClick={() => void go(x)}>{/* eslint-disable-next-line @next/next/no-img-element */}{x.icon && <img src={x.icon} alt="" width={28} height={28} />}<b>{x.name}</b><span>{busy === x.name ? 'Look at your wallet' : 'Sign in'}</span></button></li>)}</ul>}
    {on && !wallets.length && (phone ? <><p className="si-none">Open this page in your wallet app and {w.there}.</p><ul className="si-list">{inside().map(([n, u]) => <li key={n}><a href={u}><b>{n}</b><span>Open there</span></a></li>)}</ul></> : <p className="si-none">No wallet found in this browser. Add a Solana wallet such as Phantom, Solflare or Backpack, then reload this page. On a phone, open this page in your wallet app.</p>)}
    {bad && <p className="si-bad" role="alert"><Warn /><span>{bad}</span></p>}
    <p className="help">Only a signature. It moves nothing and costs nothing.</p></div>;
}
