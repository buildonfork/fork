'use client';
import './fuel.css'; import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'; import Link from 'next/link';
import { NoChain, useChain } from './kit'; import { OnSolana, coins } from './fuel-parts'; import { said } from './holder'; import { Engraving, State, useMounted, useTick } from './parts'; import { Wait, many, utc } from './real'; import { AskWallet, Bad, COMMUNITY, LastLook, MOST, NEVER, PER, Steps, Wallets, Who, costOf, pictureOf, sharers, shortly, type Held } from './split/ask'; import { ClaimBox } from './split/claim'; import { SplitForm } from './split/form';
import { BRAND } from '@/lib/brand'; import { me, num, type Chain } from '@/lib/chains'; import { CHAIN_URL } from '@/lib/config'; import { raydiumLink } from '@/lib/coin'; import { surelyNot } from '@/lib/holder'; import { canSplit, launchSplit, mySplit, readSplit, type CanSplit, type Mine, type Split, type SplitStep } from '@/lib/split'; import { unb58 } from '@/lib/wire';

export function SplitPage({ slug }: { slug: string }) { const x = useChain(slug); if (x === 'wait') return <Wait text={slug} />; if (!x) return <NoChain slug={slug} />; return <Room key={x.id} x={x} />; }
const Back = ({ x }: { x: Chain }) => <Link className="btn alt" href={`/c/${x.slug}`}>Back to {x.name}</Link>;

/** what the server says about this coin, looked at again every few seconds */
function useSplit(slug: string) {
  const [can, setCan] = useState<CanSplit | null | undefined>(undefined), [s, setS] = useState<Split | null>(null), [bad, setBad] = useState(''), id = useRef('');
  const take = useCallback((v: Split) => { id.current = v.id; setS(v); setBad(''); }, []);
  const look = useCallback(async () => { try { const c = await canSplit(slug), v = c?.now ?? (c && id.current ? await readSplit(id.current) : null); setCan(c); setBad(''); if (v) take(v); } catch (e) { setBad(said(e)); } }, [slug, take]);
  useEffect(() => { let t = 0, on = true; const go = async () => { if (!document.hidden) await look(); if (on) t = window.setTimeout(go, 4000); }; void go(); return () => { on = false; clearTimeout(t); }; }, [look]);
  return { can, s, bad, take, look, /** a split that is over makes room for the form */ clear: () => { id.current = ''; setS(null); } };
}
type Going = { step: SplitStep; sig: string };
function Room({ x }: { x: Chain }) {
  const { can, s, bad, take, look, clear } = useSplit(x.slug), [fresh, setFresh] = useState(false), [going, setGoing] = useState<Going | null>(null), [no, setNo] = useState(''), [unsure, setUnsure] = useState(''), busy = useRef(false);
  const launch = async (h: Held, v: Split) => {
    if (busy.current) return; busy.current = true; setNo(''); setGoing({ step: 'prepare', sig: '' }); let sig = '', out = false;
    try { take(await launchSplit(h.w, v, (step, q) => { if (q) sig = q; if (step !== 'prepare' && step !== 'wallet') out = true; setGoing({ step, sig }); })); }
    catch (e) { setNo(said(e)); if (out && !surelyNot(e)) setUnsure(sig || '-'); void look(); } finally { busy.current = false; setGoing(null); }
  };
  if (can === undefined) return <Frame x={x}>{bad ? <State kind="error" title="This can’t be read right now." text={bad} action={<button type="button" className="btn" onClick={() => void look()}>Try again</button>} /> : <Engraving text="hard fork" />}</Frame>;
  if (can === null) return <div className="wrap page sp"><div className="pagehead"><h1>Hard forks are in development.</h1><p className="lead">Nobody can split a coin here yet.</p></div><Back x={x} /></div>;
  const form = !s || fresh;
  return <Frame x={x} s={form ? null : s}>{bad && <Bad t={`The server does not answer right now. What you see may be old. ${bad}`} />}
    {going && s ? <Launching s={s} g={going} /> : form ? <Start x={x} can={can} done={(v) => { setFresh(false); setNo(''); setUnsure(''); take(v); }} />
      : s.state === 'count' ? <Count s={s} /> : s.state === 'ready' ? <Ready s={s} no={no} unsure={unsure} launch={launch} /> : s.state === 'write' ? <Writing s={s} no={no} /> : s.state === 'done' ? <Done s={s} />
      : <section className="sp-part"><h2>This hard fork was called off.</h2><p className="lead">{s.why || 'The server gave no reason.'}</p><p className="soft">No new coin was launched. {can.can ? 'A new hard fork can be announced now.' : can.next ? `A new one can be announced from ${utc(can.next)}.` : 'A new one can be announced later.'}</p></section>}
    {!form && !going && (s.state === 'off' || s.state === 'done') && can.can && <button type="button" className="btn alt" onClick={() => { clear(); setFresh(true); }}>Announce a new hard fork</button>}</Frame>;
}
/** the title and the sentence that always stands here */
const Frame = ({ x, s, children }: { x: Chain; s?: Split | null; children: ReactNode }) => <div className="wrap page sp"><div className="pagehead"><h1>Hard fork {x.name}</h1><p className="lead">{COMMUNITY}</p></div>
  {s && <div className="sp-two"><Who picture={pictureOf(s)} name={s.name} ticker={s.ticker} /><p className="soft">splits from {s.from.name} <span className="mono">${s.from.ticker}</span></p></div>}{children}<p className="sp-foot"><Link className="link" href={`/c/${x.slug}`}>Back to {x.name}</Link><Link className="link" href="/docs#hard-fork">Read how it works</Link></p></div>;

function Start({ x, can, done }: { x: Chain; can: CanSplit; done: (s: Split) => void }) {
  const what = <section className="sp-part"><h2>One coin becomes two.</h2><ol className="osteps"><li>Somebody announces it, with a picture, a name and a ticker for the new coin.</li><li>For 24 hours, {BRAND.name} counts how much of ${x.ticker} each wallet holds. The average counts.</li><li>The chain splits at one exact block. The starter launches the new coin on Raydium LaunchLab.</li><li>20% of the new coin is locked for the old holders. They claim it over 7 days after the new coin graduates.</li></ol><p className="soft">{NEVER} The old coin and its chain just go on.</p></section>;
  if (!x.coin) return <section className="sp-part"><h2>This chain has no coin.</h2><p className="soft">Only a coin that was launched on {BRAND.name} can be split. You can still fork the chain on its own page.</p></section>;
  return <>{what}{can.can ? <SplitForm x={x} done={done} /> : <p className="sp-box" role="status">{can.why || 'A hard fork of this coin can’t be announced right now.'}{can.next ? ` The next one can be announced from ${utc(can.next)}.` : ''}</p>}</>;
}

/** what is left, as a clock. A screen reader reads the date next to it instead */
function Clock({ to, big }: { to: number; big?: boolean }) {
  const t = useTick(1000), on = useMounted(), left = Math.max(0, Math.ceil((to - (t || to)) / 1000)), two = (n: number) => String(n).padStart(2, '0');
  return <p className={'sp-clock mono' + (big ? ' big' : '')} role="timer" aria-live="off">{on && t ? `${two(Math.floor(left / 3600))}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}` : '–'}</p>;
}
function Count({ s }: { s: Split }) {
  const t = useTick(1000), over = t > 0 && t >= s.at;
  return <><section className="sp-part"><h2>{over ? 'The time is over. The last count is added up.' : 'The chain splits in'}</h2>{!over && <Clock to={s.at} big />}<p className="soft">{utc(s.at)}</p>
    <dl className="sp-nums"><div><dt>Holders so far</dt><dd className="mono">{s.counts.good ? num(s.holders) : '–'}</dd></div><div><dt>Counts so far</dt><dd className="mono">{num(s.counts.good)}</dd></div>{s.counts.missed > 0 && <div><dt>Counts missed</dt><dd className="mono">{num(s.counts.missed)}</dd></div>}</dl></section>
    <section className="sp-part"><h2>How your share is counted</h2><p>Your share follows the average you held over the 24 hours, so buying in the last minute hardly helps.</p><p className="soft">Pools and burn addresses are left out. The {num(MOST)} biggest averages get a share. If too many counts fail, the hard fork is called off.</p></section><LookUp s={s} /></>;
}
/** the average of a wallet, connected or typed in */
function LookUp({ s }: { s: Split }) {
  const [a, setA] = useState(''), [got, setGot] = useState<{ a: string; m: Mine } | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false), last = useRef(0), final = s.state !== 'count';
  const find = async (v: string) => { const q = v.trim(), k = ++last.current; setA(q); setGot(null); setBad(''); if (unb58(q)?.length !== 32) { setBusy(false); setBad('This is not a Solana address.'); return; } setBusy(true); try { const m = await mySplit(s.id, q); if (k === last.current) setGot({ a: q, m }); } catch (e) { if (k === last.current) setBad(said(e)); } finally { if (k === last.current) setBusy(false); } };
  return <section className="sp-box"><h2>Look up my share</h2><form noValidate onSubmit={(e) => { e.preventDefault(); void find(a); }}><label className="label" htmlFor="sp-a">Address of a wallet</label><div className="row"><input id="sp-a" className="field mono" value={a} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={!!bad} onChange={(e) => { setA(e.target.value); setBad(''); }} /><button className="btn" disabled={busy}>{busy ? 'Looking' : 'Look'}</button></div></form><Bad t={bad} />
    {got && <div role="status"><p className="soft mono">{shortly(got.a)}</p><dl className="sp-nums"><div><dt>{final ? 'Average' : 'Average so far'}, ${s.from.ticker}</dt><dd className="mono">{coins(got.m.average)}</dd></div><div><dt>{final ? 'Share' : 'Share, if it ended now'}, ${s.ticker}</dt><dd className="mono">{coins(got.m.share)}</dd></div></dl>{BigInt(got.m.share) === 0n && <p className="soft">No share for this wallet{final ? '' : ' so far'}.</p>}</div>}
    <p className="soft">Or connect a wallet. It only shows its address, nothing is signed.</p><Wallets found={(h) => void find(h.address)} /><p className="sp-never">{NEVER}</p></section>;
}
const TheBlock = ({ s }: { s: Split }) => <dl className="kv">{s.block !== undefined && <><dt>Split at</dt><dd><Link className="link" href={`/c/${s.from.slug}/block/${s.block}`}>block {num(s.block)}</Link> of {s.from.name}</dd></>}<dt>Shares</dt><dd>{many(sharers(s), 'wallet')}, <a className="link" href={`${CHAIN_URL}/split/${s.id}/list.json`} target="_blank" rel="noreferrer">see the public list</a></dd>{s.list && <><dt>Fingerprint of the list</dt><dd className="mono">{s.list}</dd></>}</dl>;

function Ready({ s, no, unsure, launch }: { s: Split; no: string; unsure: string; launch: (h: Held, s: Split) => Promise<void> }) {
  const [ask, setAsk] = useState(false), t = useTick(1000), n = sharers(s), mine = useMounted() && !!me() && s.by === me(), late = t > 0 && t >= s.until;
  return <><section className="sp-part"><h2>{s.block === undefined ? 'The chain is split.' : `Split at block ${num(s.block)}.`}</h2><TheBlock s={s} /></section>
    <section className="sp-box"><h2>{mine ? 'Now launch the new coin' : 'The starter has to launch the new coin now'}</h2>{late ? <p>The time is over.</p> : <><p className="soft">Time left, until {utc(s.until)}</p><Clock to={s.until} /></>}<p className="soft">If it isn’t launched by then, the hard fork is called off.</p>
      {unsure ? <><Bad t={no} /><p>The launch may already be on Solana, so don’t launch again. This page looks by itself.</p>{unsure !== '-' && <p><OnSolana sig={unsure}>See the transaction on Solana</OnSolana></p>}</>
        : mine ? <><p>About {costOf(n)} SOL: the launch, and a record on Solana for {many(n, 'holder')}.</p><Bad t={no} /><button type="button" className="btn big" disabled={late} onClick={() => setAsk(true)}>Launch the new coin</button></>
        : <p className="soft">Did you announce it? Open this page in the browser you used then.</p>}</section><LookUp s={s} />
    {ask && <AskWallet why={`Pick the wallet you announced with: ${shortly(s.wallet)}. Nothing is launched yet.`} sure="Look at it once more" check={(a) => (a === s.wallet ? '' : `This is another wallet. The hard fork was announced with ${shortly(s.wallet)}.`)} onClose={() => setAsk(false)}>{(h, back) => <LastLook picture={pictureOf(s)} name={s.name} ticker={s.ticker} back={back} go={() => { setAsk(false); scrollTo({ top: 0 }); void launch(h, s); }} label={`Launch $${s.ticker} on Raydium`} never="You can’t undo this. The name, the ticker and the number of coins can’t be changed after it. Fork could change its fee setting on Raydium, up to Raydium’s limit of 5%."
      rows={[['It costs', `about ${costOf(n)} SOL. Your wallet shows the exact amount.`], ['In that', `${PER} SOL for each of ${many(n, 'holder')}. What is left over comes back to your wallet.`], ['Old holders', `20% of the new coins, locked. ${NEVER}`], ['For you', '1% of each trade before graduation, about 2% after it. You take it on the page of the new coin.'], ['Your wallet', <span key="w"><span className="mono">{shortly(h.address)}</span> in {h.w.name}</span>]]} />}</AskWallet>}</>;
}
const AT: Record<SplitStep, number> = { prepare: 0, wallet: 1, solana: 2, shares: 3, chain: 4, done: 5 };
const Progress = ({ s }: { s: Split }) => { const m = sharers(s), n = Math.min(m, s.written ?? 0); return <><p className="sp-clock mono">{s.written === undefined ? '–' : num(n)} <small>of {num(m)}</small></p><div className="meter" role="progressbar" aria-label="Shares written" aria-valuemin={0} aria-valuemax={m} aria-valuenow={n}><i style={{ width: `${m ? (n / m) * 100 : 0}%` }} /></div></>; };
function Launching({ s, g }: { s: Split; g: Going }) {
  const at = AT[g.step];
  return <section className="sp-part"><h2>Launching {s.name}</h2><Steps at={at} l={[['Getting ready', 'The server prepares the new coin.'], ['Your wallet', 'Look at your wallet and sign there.'], ['Solana', <>Waiting for Solana. {g.sig && <OnSolana sig={g.sig}>See it on Solana</OnSolana>}</>], ['The shares', s.written === undefined ? 'The server writes the shares of the old holders.' : `${num(s.written)} of ${num(sharers(s))} shares are written.`], ['The new chain', 'It starts from the block of the split.']]} /><p className="help">{at < 2 ? 'Nothing is launched until you sign.' : 'You can close this page. The server goes on by itself.'}</p></section>;
}
const Writing = ({ s, no }: { s: Split; no: string }) => <><section className="sp-part"><h2>Shares are being written</h2><Bad t={no} /><Progress s={s} /><p className="soft">The new coin is on Solana. {BRAND.name}’s server writes one record for each holder, the biggest shares first. Then the new chain starts.</p>{s.mint && <p><a className="btn alt" href={raydiumLink(s.mint)} target="_blank" rel="noreferrer">Trade on Raydium</a></p>}<TheBlock s={s} /></section><p className="sp-never">{NEVER}</p></>;
function Done({ s }: { s: Split }) {
  const m = sharers(s), short = s.written !== undefined && s.written < m;
  return <><section className="sp-part"><h2>{s.name} has its own coin and chain.</h2><div className="row"><Link className="btn" href={`/c/${s.slug}`}>Open the new chain</Link>{s.mint && <a className="btn alt" href={raydiumLink(s.mint)} target="_blank" rel="noreferrer">Trade on Raydium</a>}</div><TheBlock s={s} />{short && <p>{num(s.written!)} of {num(m)} shares were written. The coin graduated before the last ones, and nobody can add them later.</p>}</section><ClaimBox s={s} /></>;
}
