'use client';
import { useCallback, useEffect, useRef, useState } from 'react'; import { OnSolana, coins } from '../fuel-parts'; import { said } from '../holder'; import { utc } from '../real';
import { claimFees, claimShare, claimable, readSplit, type Claimable, type Split } from '@/lib/split'; import { num } from '@/lib/chains'; import { Bad, MOST, NEVER, Wallets, shortly, type Held } from './ask';

/** the claim box of a new coin, by the id of its split */
export function ClaimOf({ id }: { id: string }) {
  const [s, setS] = useState<Split | null>(null), [bad, setBad] = useState(''), [k, again] = useState(0);
  useEffect(() => { let on = true; setBad(''); readSplit(id).then((v) => { if (on) setS(v); }, (e) => { if (on) setBad(said(e)); }); return () => { on = false; }; }, [id, k]);
  if (s) return <ClaimBox s={s} />; return bad ? <div className="sp-box sp"><h2>Your share</h2><Bad t={bad} /><button type="button" className="btn alt" onClick={() => again(k + 1)}>Try again</button></div> : null;
}
type Did = { what: string; sig: string };
export function ClaimBox({ s }: { s: Split }) {
  const [held, setHeld] = useState<Held | null>(null), /** undefined = still looking */ [c, setC] = useState<Claimable | null | undefined>(undefined), [bad, setBad] = useState(''), [no, setNo] = useState(''), [busy, setBusy] = useState<'' | 'share' | 'fees'>(''), [did, setDid] = useState<Did | null>(null), now = useRef(''), who = held?.address ?? '';
  const look = useCallback(async () => { if (!who) return; try { const v = await claimable(s, who); if (now.current === who) { setC(v); setNo(''); } } catch (e) { if (now.current === who) setNo(said(e)); } }, [s, who]);
  useEffect(() => { now.current = who; setC(undefined); setNo(''); setDid(null); setBad(''); }, [who]);
  useEffect(() => { if (!who) return; void look(); const i = setInterval(() => { if (!document.hidden) void look(); }, 15e3); return () => clearInterval(i); }, [who, look]);
  const run = async (what: 'share' | 'fees') => { if (!held || busy) return; setBusy(what); setBad(''); setDid(null); try { const sig = await (what === 'share' ? claimShare : claimFees)(held.w, s); setDid({ what: what === 'share' ? 'Claimed.' : 'It is in your wallet.', sig }); await look(); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  const open = c ? c.released - c.claimed : 0n, t = `$${s.ticker}`;
  const why = !c ? '' : c.start === null ? 'Nothing can be claimed yet. The new coin has not graduated.' : c.claimed >= c.share ? 'You have taken all of it.' : open <= 0n ? 'Nothing new is released yet. Come back a little later.' : '';
  return <section className="sp-box sp" aria-label="Your share"><h2>Your share of {t}</h2>
    {!held ? <><p className="soft">For wallets that held ${s.from.ticker} before the split. Connecting only shows your address.</p><Wallets found={setHeld} /></>
      : <><p className="soft"><span className="mono">{shortly(who)}</span> in {held.w.name}</p>
        {c === undefined ? !no && <p role="status">Looking on Solana</p> : c === null ? <p role="status">This wallet has no share. Shares went to the {num(MOST)} wallets with the biggest averages before the split.</p>
          : <><dl className="sp-nums"><div><dt>Your share</dt><dd className="mono">{coins(c.share)}</dd></div><div><dt>Released so far</dt><dd className="mono">{coins(c.released)}</dd></div><div><dt>Taken</dt><dd className="mono">{coins(c.claimed)}</dd></div></dl>
            {c.start !== null && c.end !== null && <p className="soft small">Released bit by bit until {utc(c.end)}.</p>}
            {why ? <p role="status">{why}</p> : <button type="button" className="btn" disabled={!!busy} onClick={() => void run('share')}>{busy === 'share' ? 'Look at your wallet' : `Claim ${coins(open)} ${t}`}</button>}</>}
        <Bad t={no} />
        {who === s.wallet && <div className="sp-fees"><p>You started this hard fork, so the creator’s part of the trades is yours: 1% of each trade before graduation, about 2% after it.</p><button type="button" className="btn alt" disabled={!!busy} onClick={() => void run('fees')}>{busy === 'fees' ? 'Look at your wallet' : 'Take your part'}</button></div>}
        {did && <p role="status">{did.what} <OnSolana sig={did.sig}>See it on Solana</OnSolana></p>}<Bad t={bad} />
        <button type="button" className="btn alt" disabled={!!busy} onClick={() => setHeld(null)}>Use another wallet</button></>}
    <p className="sp-never">{NEVER}</p></section>;
}
