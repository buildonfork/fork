'use client';
import './launch/launch.css'; import { useEffect, useRef, useState } from 'react'; import Link from 'next/link'; import { flushSync } from 'react-dom';
import { CoreView } from './kit'; import { Arrow, Copy, Rail, Warn, useMounted } from './parts'; import { useSite } from './site'; import { allChains, firstOwn, height, net, num, retry, useLive } from '@/lib/chains';
import { cleanTicker, dcLink, tgName, OUR_SITE, useLaunch, webLink, xName, type L } from './launch/state'; import { Input, Oops, Picture } from './launch/fields'; import { Crop } from './launch/crop'; import { Look, YourWall } from './launch/your-wall'; import { Ask, Waiting } from './launch/coin-ask'; import { raydiumLink, type CoinStep } from '@/lib/coin'; import { solanaLink } from '@/lib/burn'; import { LaunchInfo } from './launch/info'; import { PairLeft, PairPick } from './pair/pick'; import { PAIR_COST } from '@/lib/pair-coin';

export function Launch() {
  useLive(); const l = useLaunch(), { note } = useSite(), m = useMounted(), coin = l.way === 'coin', [ask, setAsk] = useState(false), [tried, setTried] = useState(false), [open, setOpen] = useState(false), over = useFiles(l, note), view = l.run === 'no' ? 'fill' : 'build', stays = view === 'fill' && !!l.waiting, off = m && net() === 'off', go = useRef<HTMLAnchorElement>(null);
  const show = (k: string) => { flushSync(() => { setTried(true); if (['free', 'from', 'at', 'discord'].includes(k)) setOpen(true); }); document.getElementById('f-' + k)?.focus(); };
  const start = () => { const k = l.stuck(); if (k) return show(k); if (coin) return setAsk(true); scrollTo({ top: 0 }); void l.launch(); };
  // the server said no to one field: go there
  useEffect(() => { const k = l.no?.k; if (k) queueMicrotask(() => show(k)); }, [l.no]); // eslint-disable-line react-hooks/exhaustive-deps
  // a link that starts a fork opens the part where that is chosen
  useEffect(() => { if (l.f.from && !coin) setOpen(true); }, [l.f.from, coin]);
  // the cursor waits in the name field. Not on a phone, there it would open the keyboard over the page
  useEffect(() => { const t = setTimeout(() => { if (matchMedia('(pointer: fine)').matches && document.activeElement === document.body) document.getElementById('f-name')?.focus({ preventScroll: true }); }, 40); return () => clearTimeout(t); }, []);
  useEffect(() => { if (l.run === 'done') go.current?.focus({ preventScroll: true }); }, [l.run]);
  const link = l.made ? `${typeof location === 'undefined' ? '' : location.origin}/c/${l.made.slug}` : '';
  return <div className="lpage" data-way="quick"><div className="wrap"><header className="ltop"><div><h1>{coin ? 'Launch a coin.' : 'Start a chain.'}</h1><p>{view === 'build' ? (coin ? 'Every line below is something that just happened.' : 'Every line below is something that just happened on the server.') : coin ? 'It launches on Raydium, and it gets its own chain.' : 'It really runs, it is free, and you need no account. Only the name is needed.'}</p></div>
    {view === 'fill' && !stays && <Rail label="What do you want to launch?" value={l.way} onChange={(v) => { setTried(false); l.setWay(v); }} options={[{ v: 'coin', t: 'Coin and chain' }, { v: 'chain', t: 'Only a chain' }]} />}</header>
    {off && <p className="ferr" role="alert" style={{ marginBottom: 16, flexWrap: 'wrap' }}><Warn />The chain server can’t be reached right now, so nothing can start. <button type="button" className="link" onClick={() => retry()}>Try again</button></p>}
    {view === 'fill' && !stays && l.no && !l.no.k && <p className="ferr lfail" role="alert"><Warn />{l.no.t}</p>}
    {l.pairs && <PairLeft quiet={l.run !== 'no'} />}
    <div className="lbody" data-view={view} data-run={l.run}>
      <div className="lmain"><div className="lpart">{stays ? <Waiting l={l} /> : view === 'fill' ? <Fill l={l} over={over} tried={tried} open={open} setOpen={setOpen} go={start} /> : <Build l={l} />}</div>
        {stays ? null : view === 'fill' ? <div className="lnav"><button type="button" className="btn big lgo" onClick={start}><span>{coin ? 'Launch' : 'Start'} {l.f.name.trim() || 'it'}</span><Arrow /></button><div className="help lnote">{coin ? `About ${l.pair ? PAIR_COST : 0.02} SOL, paid from your own wallet. You see everything once more before you sign.` : 'Free, and you need no wallet.'}</div></div>
          : l.made && <div className="lnav" data-coin={!!l.coin || undefined}><Link ref={go} className="btn big" href={`/c/${l.made.slug}`}>Open your chain<Arrow /></Link>{l.coin ? <a className="btn alt big" href={raydiumLink(l.coin.mint, l.coin.paired)} target="_blank" rel="noreferrer">See it on Raydium</a> : <button type="button" className="btn alt big" onClick={async () => { try { await navigator.clipboard.writeText(link); note('Link copied.'); } catch { note('Copying is blocked in this browser.'); } }}>Copy the link</button>}</div>}</div>
      <div className="lside"><CoreView name={l.slug} mine typing wide onScene={(s) => { l.core.current = s; }} />{view === 'fill' ? <Look l={l} over={over} /> : <YourWall l={l} />}</div>
    </div></div>
    {view === 'fill' && !stays && <LaunchInfo art={l.art} start={() => { scrollTo({ top: 0, behavior: 'smooth' }); document.getElementById('f-name')?.focus({ preventScroll: true }); }} />}
    {ask && view === 'fill' && <Ask l={l} onClose={() => setAsk(false)} />}
    {l.crop && view === 'fill' && <Crop src={l.crop.src} start={l.crop.cut} onDone={l.cropped} onClose={l.uncrop} />}</div>;
}
const digits = (v: string) => v.replace(/\D/g, '');
/** one screen. A chain only needs a name, a coin also needs a picture and a ticker */
function Fill({ l, over, tried, open, setOpen, go }: { l: L; over: boolean; tried: boolean; open: boolean; setOpen: (v: boolean) => void; go: () => void }) {
  const { f, set, par } = l, coin = l.way === 'coin', m = useMounted(), all = m ? allChains() : [];
  return <form className="lquick" noValidate onSubmit={(e) => { e.preventDefault(); go(); }}>
    <div className="lq-coin"><Picture l={l} over={over} tried={tried} /><div className="lq-names"><div className="lpair"><Input l={l} k="name" label="Name" ph={coin ? 'Your coin' : 'Your chain'} max={32} big tried={tried} missing="Give it a name first." help={l.slug ? <>{coin ? 'Its chain:' : 'Its address:'} <b className="mono">/c/{l.slug}</b></> : coin ? 'The chain gets the same name.' : 'The only thing you have to fill in.'} /><Input l={l} k="ticker" label="Ticker" ph="TICKER" max={10} mono big tried={tried && coin} missing="Give it a ticker." fix={cleanTicker} shown={l.ticker} help={f.name ? undefined : 'Comes from the name.'} /></div>
      <Input l={l} k="about" label="What it is, in one sentence" ph="Optional. People read it first" max={140} /></div></div>
    {coin && l.pairs?.open && l.pairs.coins.length > 0 && <PairPick pairs={l.pairs} value={l.pair} onChange={l.setPair} />}
    <Input l={l} k="message" label="First message" ph="Optional. Stays in the chain id forever" max={80} />
    <div className="lthree"><Input l={l} k="x" label="X (optional)" ph="@name" max={80} fix={xName} tried={tried} /><Input l={l} k="telegram" label="Telegram (optional)" ph="@name" max={80} fix={tgName} tried={tried} /><Input l={l} k="website" label="Website (optional)" ph="https://" max={120} fix={webLink} tried={tried} whole={OUR_SITE} help={f.website === OUR_SITE ? 'Ours, until you put yours.' : undefined} /></div>
    <button type="button" className="lmore" aria-expanded={open} aria-controls="lq-more" onClick={() => setOpen(!open)}><span>More options</span><small>{coin ? 'Block time, free actions, Discord' : 'Block time, free actions, start as a fork, Discord'}</small><i aria-hidden /></button>
    <div className="lq-more" id="lq-more" data-open={open || undefined}>
      <div className="two"><div className="lf"><span className="label">A new block every</span><Rail label="A new block every" value={String(f.speed)} onChange={(v) => set('speed', Number(v) as 1 | 2 | 5)} options={[{ v: '1', t: '1 s' }, { v: '2', t: '2 s' }, { v: '5', t: '5 s' }]} /></div><Input l={l} k="free" label="Free actions a day, for everyone" max={3} mono mode="numeric" fix={digits} tried={tried} help="Per key. An action is one move or one painted tile." /></div>
      {coin ? <Input l={l} k="discord" label="Discord" ph="discord.gg/name" max={80} fix={dcLink} tried={tried} /> : <div className="two"><div className="lf"><label className="label" htmlFor="f-from">Starts as</label><select id="f-from" className="field" value={f.from} onChange={(e) => { const p = all.find((x) => x.slug === e.target.value); set('from', e.target.value); set('at', p ? String(height(p)) : ''); }}><option value="">a new chain</option>{f.from && !par && <option value={f.from}>{f.from}</option>}{all.map((x) => <option key={x.slug} value={x.slug}>a fork of {x.name}</option>)}</select><Oops t={l.err('from')} /></div>
        {par ? <Input l={l} k="at" label={`At block, ${num(firstOwn(par))} to ${num(height(par))}`} max={12} mono mode="numeric" fix={digits} tried={tried} help={`You keep everything ${par.name} did up to there.`} /> : <Input l={l} k="discord" label="Discord" ph="discord.gg/name" max={80} fix={dcLink} tried={tried} />}</div>}
      {par && <Input l={l} k="discord" label="Discord" ph="discord.gg/name" max={80} fix={dcLink} tried={tried} />}</div>
    <button className="sr" tabIndex={-1} aria-hidden>{coin ? 'Launch' : 'Start'}</button></form>;
}
/** what is going on right now, while a coin is launched */
const NOW: Record<CoinStep, string> = { prepare: 'the server keeps your picture and your words', wallet: 'look at your wallet and sign there', solana: 'waiting for Solana', chain: 'starting its chain', done: 'waiting for the next block' };
/** what happens, line by line, with the real times */
function Build({ l }: { l: L }) {
  const x = l.made, n = l.log.length, name = l.f.name.trim(), next = l.way === 'coin' ? (l.coin ? NOW.done : l.step ? NOW[l.step] : 'getting ready') : n === 0 ? 'starting the engine' : 'waiting for the next block';
  return <div className="lbuild"><h2>{x ? <><span className="mark">{x.name}</span> {l.coin ? 'is launched.' : 'is running.'}</> : <>{l.way === 'coin' && !l.waiting ? 'Launching' : 'Starting'} <span className="mark">{name}</span></>}</h2>
    <div className="build dark" role="log" aria-label="What is happening"><ol className="mono">{l.log.map((q, i) => <li key={i} data-on><i />{q.t}<span>{q.ms} ms</span></li>)}{!x && <li data-now><i />{next}<span>…</span></li>}</ol></div>
    {x && <dl className="kv lmade">{l.coin && <><dt>Coin address</dt><dd><span className="mono" style={{ overflowWrap: 'anywhere' }}>{l.coin.mint}</span><Copy text={l.coin.mint} /></dd><dt>On Solana</dt><dd><a className="link" href={solanaLink(l.coin.sig)} target="_blank" rel="noreferrer">See the transaction</a></dd></>}<dt>Chain id</dt><dd><span className="mono" style={{ overflowWrap: 'anywhere' }}>{x.id}</span><Copy text={x.id} /></dd><dt>Started by</dt><dd>your key, in this browser</dd>{x.parent && <><dt>Left from</dt><dd>{x.parent.slug}, block {num(x.parent.block)}</dd></>}</dl>}</div>;
}

/** a picture can be dropped anywhere on the page, or pasted */
function useFiles(l: L, note: (t: string) => void) {
  const [over, setOver] = useState(false), r = useRef(l); r.current = l;
  useEffect(() => {
    let off = 0; const ok = () => r.current.run === 'no' && !document.querySelector('[role=dialog]'), has = (e: DragEvent, k: string) => !!e.dataTransfer?.types.includes(k), ours = (e: DragEvent) => has(e, 'Files') || (has(e, 'text/uri-list') && !(e.target as HTMLElement).closest?.('input,textarea'));
    const drag = (e: DragEvent) => { if (!ours(e)) return; e.preventDefault(); if (!ok()) return; setOver(true); clearTimeout(off); off = window.setTimeout(() => setOver(false), 220); };
    const drop = (e: DragEvent) => { if (!ours(e)) return; e.preventDefault(); setOver(false); if (!ok()) return; const q = e.dataTransfer?.files[0]; if (q) void r.current.take(q); else r.current.setPicNo('That was a link, not a file. Save the picture first, then choose it.'); };
    const paste = (e: ClipboardEvent) => { const q = e.clipboardData?.files[0]; if (!q || !ok()) return; e.preventDefault(); void r.current.take(q); };
    addEventListener('dragover', drag); addEventListener('drop', drop); addEventListener('paste', paste); return () => { clearTimeout(off); removeEventListener('dragover', drag); removeEventListener('drop', drop); removeEventListener('paste', paste); };
  }, [note]); return over;
}
