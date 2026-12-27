'use client';
import { useEffect, useRef, useState } from 'react'; import { inside, said } from '../holder'; import { Dialog, Warn, useMounted } from '../parts'; import { Oops } from './fields'; import { chain, num } from '@/lib/chains'; import { solanaLink } from '@/lib/burn'; import { COIN, raydiumLink } from '@/lib/coin'; import { useWallets, type Wallet } from '@/lib/holder'; import { slugOf, type L } from './state'; import { PAIR_COST } from '@/lib/pair-coin'; import { PairWords } from '../pair/words';

type Held = { w: Wallet; address: string };
/** what each trade costs, in percent */
const FEE = COIN.toLauncher + COIN.toFork + COIN.toRaydium;
/** before a coin is launched: pick the wallet, then look at everything once more */
export function Ask({ l, onClose }: { l: L; onClose: () => void }) {
  const [held, setHeld] = useState<Held | null>(null);
  return <Dialog title={held ? 'Look at it once more' : 'Pick your wallet'} onClose={onClose}>{held ? <Sure l={l} held={held} back={() => setHeld(null)} go={() => { onClose(); scrollTo({ top: 0 }); void l.launchCoin(held.w); }} /> : <Pick found={setHeld} />}</Dialog>;
}
function Pick({ found }: { found: (h: Held) => void }) {
  const list = useWallets(), on = useMounted(), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [phone, setPhone] = useState(false); useEffect(() => { setPhone(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent)); }, []);
  const go = async (w: Wallet) => { if (busy) return; setBusy(w.name); setBad(''); try { found({ w, address: await w.connect() }); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  return <div className="lask"><p className="soft">It pays for the launch, and your part of each trade belongs to it. Nothing is launched yet.</p>
    {on && list.length > 0 && <ul className="si-list">{list.map((w, i) => <li key={w.name}><button type="button" data-first={!i || undefined} disabled={!!busy} data-busy={busy === w.name || undefined} onClick={() => void go(w)}>{/* eslint-disable-next-line @next/next/no-img-element */}{w.icon && <img src={w.icon} alt="" width={28} height={28} />}<b>{w.name}</b><span>{busy === w.name ? 'Open your wallet' : 'Continue'}</span></button></li>)}</ul>}
    {on && !list.length && (phone ? <><p className="si-none">You need a Solana wallet. Open this page in your wallet’s own browser. The form starts empty there.</p><ul className="si-list">{inside().map(([n, u]) => <li key={n}><a href={u}><b>{n}</b><span>Open there</span></a></li>)}</ul></> : <p className="si-none">You need a Solana wallet, and there is none in this browser. Add one, such as Phantom, Solflare or Backpack, then reload this page. Your form stays filled in.</p>)}
    {bad && <p className="si-bad" role="alert"><Warn /><span>{bad}</span></p>}</div>;
}
/** the last look. The button wakes up a moment later, so a double click on the wallet never launches */
function Sure({ l, held, back, go }: { l: L; held: Held; back: () => void; go: () => void }) {
  const [ready, setReady] = useState(false), top = useRef<HTMLDivElement>(null); useEffect(() => { top.current?.focus(); const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  return <div className="lask" ref={top} tabIndex={-1}>{/* eslint-disable-next-line @next/next/no-img-element */}
    <div className="lask-id">{l.photo && <img src={l.photo} alt="Your picture" width={72} height={72} />}<div><b>{l.f.name.trim()}</b><span className="mono">${l.ticker}</span></div></div>
    <dl className="kv"><dt>Coins</dt><dd>{num(COIN.supply)}. Nobody can make more.</dd>{l.pair ? <PairWords ticker={l.pair.ticker} level={l.pair.level} /> : <><dt>Each trade</dt><dd>costs {FEE}%: {COIN.toLauncher}% to you, {COIN.toFork}% to Fork, {COIN.toRaydium}% to Raydium</dd></>}<dt>The launch</dt><dd>costs about {l.pair ? PAIR_COST : COIN.cost} SOL, paid to Solana and Raydium for the accounts. Your wallet shows the exact amount.</dd><dt>Its chain</dt><dd><span className="mono">/c/{l.slug}</span>, started by Fork’s server</dd><dt>Your wallet</dt><dd><span className="mono">{held.address.slice(0, 6)}…{held.address.slice(-6)}</span> in {held.w.name}</dd></dl>
    <p className="lask-never">You can’t undo this. The name, the ticker and the number of coins can’t be changed after it. {l.pair ? 'Nobody can take the coins out of the pool, you neither.' : 'Fork could change its fee setting on Raydium, up to Raydium’s limit of 5%.'}</p>
    <div className="lask-do"><button type="button" className="btn" disabled={!ready} onClick={go}>Launch ${l.ticker} on Raydium</button><button type="button" className="btn alt" onClick={back}>Go back</button></div></div>;
}
/** the coin is there, its chain is not: the page was closed in between, or the server could not start it */
export function Waiting({ l }: { l: L }) {
  const w = l.waiting!, bad = l.no?.t ?? '', taken = /taken|already exists/i.test(bad), [own, setOwn] = useState(''), [sure, setSure] = useState(false), [tried, setTried] = useState(false), next = slugOf(own), wrong = !taken ? '' : next.length < 2 ? 'Use at least two letters from a to z, or digits.' : next === w.form.slug || chain(next) ? 'This one is taken too.' : '';
  const go = () => { if (wrong) { setTried(true); document.getElementById('lw-slug')?.focus(); return; } scrollTo({ top: 0 }); void l.finish(taken ? next : undefined); };
  return <form className="lwait" noValidate onSubmit={(e) => { e.preventDefault(); go(); }}><h2>Your coin is launched. Its chain is not started yet.</h2><p>{w.form.name} <span className="mono">${w.form.ticker}</span>. The chain is free, and you don’t sign anything again.</p>
    <p className="lwait-links"><a className="link" href={raydiumLink(w.mint)} target="_blank" rel="noreferrer">See it on Raydium</a>{w.sig && <a className="link" href={solanaLink(w.sig)} target="_blank" rel="noreferrer">The transaction on Solana</a>}</p>
    <Oops t={bad} />{taken && <div className="lf"><label className="label" htmlFor="lw-slug">Another address for the chain</label><input id="lw-slug" className="field mono" value={own} maxLength={20} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={w.form.slug.slice(0, 18) + '-2'} aria-invalid={tried && !!wrong} aria-describedby="h-lw-slug" onChange={(e) => setOwn(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} /><div className="lhelp" id="h-lw-slug">{tried && wrong ? <Oops t={wrong} /> : <p className="help">Its address: <b className="mono">/c/{next || '…'}</b>. The coin keeps its name.</p>}</div></div>}
    <button className="btn big">Start its chain</button>
    {bad && !taken && <button type="button" className="link lwait-no" onClick={() => setSure(true)}>Launch a different coin instead</button>}
    {sure && <Dialog title="Leave this coin without a chain?" onClose={() => setSure(false)}><div className="lask"><p>If the coin is on Solana, it stays there. But this page forgets it, and you can’t start its chain here any more.</p><div className="lask-do"><button type="button" className="btn" data-first onClick={() => setSure(false)}>Keep it</button><button type="button" className="btn alt" onClick={() => { setSure(false); l.forget(); }}>Forget it</button></div></div></Dialog>}</form>;
}
