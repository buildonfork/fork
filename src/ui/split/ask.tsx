'use client';
import '../makers.css'; import '../launch/launch.css'; import './split.css'; import { useEffect, useRef, useState, type ReactNode } from 'react';
import { inside, said } from '../holder'; import { Check, Dialog, Warn, useMounted } from '../parts'; import { CHAIN_URL } from '@/lib/config'; import { COIN } from '@/lib/coin'; import { useWallets, type Wallet } from '@/lib/holder'; import type { Split } from '@/lib/split';

export const COMMUNITY = 'Started by the community. Not made by the old coin’s team.', NEVER = 'Nothing is released if the new coin never graduates.';
/** at most this many wallets get a share */
export const MOST = 500;
/** about, in SOL: what the record of one holder costs on Solana */
export const PER = 0.00075;
/** what the starter pays for the launch, about, in SOL */
export const costOf = (holders: number) => Number((COIN.cost + PER * Math.min(MOST, holders)).toFixed(3));
export const sharers = (s: Split) => Math.min(MOST, s.holders);
export const pictureOf = (s: Split) => (s.image.startsWith('/') ? CHAIN_URL + s.image : s.image);
export const shortly = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;
export type Held = { w: Wallet; address: string };
export const Bad = ({ t }: { t: string }) => (t ? <p className="si-bad" role="alert"><Warn /><span>{t}</span></p> : null);

/** the wallets of this browser. Connecting only tells the address */
export function Wallets({ found, first }: { found: (h: Held) => void; /** the first one gets the focus of a window */ first?: boolean }) {
  const list = useWallets(), on = useMounted(), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [phone, setPhone] = useState(false); useEffect(() => { setPhone(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent)); }, []);
  const go = async (w: Wallet) => { if (busy) return; setBusy(w.name); setBad(''); try { found({ w, address: await w.connect() }); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  if (!on) return null;
  return <div className="sp-wallets">{list.length > 0 ? <ul className="si-list">{list.map((w, i) => <li key={w.name}><button type="button" data-first={(first && !i) || undefined} disabled={!!busy} data-busy={busy === w.name || undefined} onClick={() => void go(w)}>{/* eslint-disable-next-line @next/next/no-img-element */}{w.icon && <img src={w.icon} alt="" width={28} height={28} />}<b>{w.name}</b><span>{busy === w.name ? 'Open your wallet' : 'Connect'}</span></button></li>)}</ul>
    : phone ? <><p className="si-none">There is no wallet in this browser. Open this page in your wallet’s own browser.</p><ul className="si-list">{inside().map(([n, u]) => <li key={n}><a href={u}><b>{n}</b><span>Open there</span></a></li>)}</ul></> : <p className="si-none">There is no Solana wallet in this browser. Add one, such as Phantom, Solflare or Backpack, then reload this page.</p>}<Bad t={bad} /></div>;
}
/** a window that asks for the wallet first, then shows everything once more */
export function AskWallet({ why, sure, check, onClose, children }: { why: string; /** title of the last look */ sure: string; /** a sentence if this wallet can't be used */ check?: (address: string) => string; onClose: () => void; children: (h: Held, back: () => void) => ReactNode }) {
  const [held, setHeld] = useState<Held | null>(null), [bad, setBad] = useState('');
  return <Dialog title={held ? sure : 'Pick your wallet'} onClose={onClose}>{held ? children(held, () => setHeld(null)) : <div className="lask sp"><p className="soft">{why}</p><Wallets first found={(h) => { const no = check?.(h.address) ?? ''; setBad(no); if (!no) setHeld(h); }} /><Bad t={bad} /></div>}</Dialog>;
}
/** the last look. The button wakes up a moment later, so a double click on the wallet never signs */
export function LastLook({ picture, name, ticker, rows, never, go, busy, bad, label, back }: { picture: string; name: string; ticker: string; rows: [string, ReactNode][]; never: string; go: () => void; busy?: string; bad?: string; label: string; back: () => void }) {
  const [ready, setReady] = useState(false), top = useRef<HTMLDivElement>(null); useEffect(() => { top.current?.focus(); const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  return <div className="lask" ref={top} tabIndex={-1}><Who picture={picture} name={name} ticker={ticker} /><dl className="kv">{rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="lask-never">{never}</p><Bad t={bad ?? ''} />
    <div className="lask-do"><button type="button" className="btn" disabled={!ready || !!busy} onClick={go}>{busy || label}</button><button type="button" className="btn alt" disabled={!!busy} onClick={back}>Go back</button></div></div>;
}
/** picture, name and ticker of a coin */
export const Who = ({ picture, name, ticker }: { picture: string; name: string; ticker: string }) => <div className="lask-id">{/* eslint-disable-next-line @next/next/no-img-element */}{picture && <img src={picture} alt="" width={72} height={72} />}<div><b>{name}</b><span className="mono">${ticker}</span></div></div>;
/** where something is, step by step */
export const Steps = ({ l, at }: { l: [string, ReactNode][]; at: number }) => <ol className="fu-steps" aria-live="polite">{l.map(([t, d], i) => <li key={t} data-s={i < at ? 'done' : i === at ? 'now' : undefined} aria-current={i === at ? 'step' : undefined}>{i < at ? <Check /> : <i aria-hidden />}<b>{t}</b>{i === at && <span>{d}</span>}</li>)}</ol>;
