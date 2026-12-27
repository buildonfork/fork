'use client';
import { MadeFrom } from './this';
import './makers.css'; import './tweet-chain.css'; import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'; import Link from 'next/link';
import { PostCard } from './post-card'; import { PostFlight, firstTime, flown } from './post-flight'; import { CoinPic } from './table'; import { Dialog, Warn, useMounted } from './parts'; import { inside, said } from './holder'; import { artCanvas, artOf } from '@/star/art';
import { ask, block, num, useLive, type Chain, type Info } from '@/lib/chains'; import { COIN, finishCoin, forgetCoin, launchCoin, raydiumLink, useWaitingCoin, waitingCoin, type CoinDone, type CoinStep } from '@/lib/coin'; import { useWallets, type Wallet } from '@/lib/holder'; import { PAIR_COST, launchPair, readPair, usePairs, waitingPair, forgetPair, type PairChoice } from '@/lib/pair-coin'; import { PairLeft, PairPick } from './pair/pick'; import { PairWords } from './pair/words'; import { short } from '@/lib/sha256'; /** The page of a chain that was made of a post: the post, its name, and the one thing to do next. The game and the usual parts of a chain page come under it, see chain.tsx */
export function TweetFirst({ x, coin, onFork }: { x: Chain; /** the line with the address of the coin */ coin: ReactNode; onFork: () => void }) {
  useLive(); const t = x.tweet!, b = block(x, t.block), [fly, setFly] = useState(false), [open, setOpen] = useState(false), l = useCoinHere(x); useEffect(() => { if (!t.gone && firstTime(x.slug)) setFly(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const free = !x.coin && !x.parent && (!t.gone || !!l.waits || !!l.step) /* no new coin on a removed post. One that is paid for still gets its chain */, landed = () => { flown(x.slug); setFly(false); };
  return <section className="wrap pc">
    {fly && !t.gone && <PostFlight post={t} colors={t.colors} name={x.name} hash={b?.hash ?? ''} done={landed} />}
    <div className="pc-post"><PostCard post={t} big /><MadeFrom slug={x.slug} /></div>
    <div className="pc-say chi"><h1 style={{ '--n': Math.max(7, x.name.length) } as CSSProperties}>{x.name}</h1><p className="pc-tick"><CoinPic x={x} size={40} /><span className="mono">${x.ticker}</span></p>{x.about && <p className="lead about">{x.about}</p>}
      <p className="pc-one"><Link className="link" href={`/c/${x.slug}/block/${t.block}`}>Block {num(t.block)}</Link><span className="mono soft" title={b?.hash}>{b ? short(b.hash) : 'loading'}</span></p>
      {x.coin && coin}<div className="pc-do">{free && <button className="btn big" onClick={() => setOpen(true)}>{l.step ? 'Launching the coin' : 'Launch the coin'}</button>}<button className="btn alt" onClick={onFork}>Fork this chain</button></div>
      {free && l.waits && !open && <p className="soft pc-note">Your coin is on Solana. It is not on this chain yet.</p>}</div>
    <HereLeft x={x} busy={!!l.step} />
    {open && <LaunchHere x={x} l={l} onClose={() => { setOpen(false); l.clear(); }} />}</section>;
}

/** a coin with a pair this browser launched for this chain, that is not finished */
function HereLeft({ x, busy }: { x: Chain; busy: boolean }) { const [mine, setMine] = useState(false); useEffect(() => { const m = busy || x.coin ? null : waitingPair(); setMine(false); if (m) void readPair(m).then((s) => setMine(s.slug === x.slug && s.state !== 'waiting')).catch(() => {}); if (x.coin && waitingPair() === x.coin.mint) forgetPair(); }, [x.slug, x.coin, busy]); return mine ? <PairLeft quiet={busy} /> : null; }
/** the picture of the chain, every tile 8 by 8, as base64 of a JPEG of 512 by 512 with at most 200 KB */
export function coinPicture(x: Pick<Chain, 'slug' | 'pic'>): string {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; g.drawImage(artCanvas(artOf(x)), 0, 0, 512, 512);
  let q = 0.95, t = c.toDataURL('image/jpeg', q); while (atob(t.split(',')[1]).length > 200_000 && q > 0.2) t = c.toDataURL('image/jpeg', (q -= 0.08)); return t.split(',')[1];
}
/** launches the coin of this chain. Lives as long as the page, so the window can be closed in between */
function useCoinHere(x: Chain) {
  const [step, setStep] = useState<CoinStep | null>(null), [no, setNo] = useState(''), [late, setLate] = useState(false), [done, setDone] = useState<CoinDone | null>(null), busy = useRef(false), w = useWaitingCoin(), waits = w?.form.slug === x.slug ? w : null;
  // the server put the coin on the chain by itself, while this page was closed
  const there = !!waits && waits.mint === x.coin?.mint; useEffect(() => { if (there && !busy.current) forgetCoin(); }, [there]);
  const run = async (f: (on: (s: CoinStep) => void) => Promise<CoinDone>) => {
    if (busy.current) return; busy.current = true; setNo(''); setLate(false); setStep('prepare');
    // 409: somebody else signs right now, or was faster. The window looks again by itself
    try { setDone(await f(setStep)); } catch (e) { if ((e as { status?: number }).status === 409) setLate(true); setNo(said(e)); } finally { busy.current = false; setStep(null); }
  };
  return { step, no, late, done, waits, /** a coin of this browser that belongs to another chain */ other: w && !waits ? w : null, clear: () => { if (!busy.current) { setNo(''); setLate(false); } },
    go: (wallet: Wallet, pair: PairChoice | null) => run((on) => { const send = pair ? async (...[a, b, c]: Parameters<typeof launchCoin>): Promise<CoinDone> => { const d = await launchPair(a, b, pair, c, true); return { mint: d.mint, sig: d.sig, chain: x, paired: true }; } : launchCoin; return send(wallet, { name: x.name, slug: x.slug, ticker: x.ticker, message: x.message, about: x.about || undefined, blockTime: x.blockTime, free: x.free, pic: x.pic, links: x.links, image: coinPicture(x) }, on); }),
    finish: () => run((on) => finishCoin(waitingCoin() ?? waits!, x.slug, on)), forget: () => { forgetCoin(); setNo(''); setLate(false); } };
}
type L = ReturnType<typeof useCoinHere>;
const FEE = COIN.toLauncher + COIN.toFork + COIN.toRaydium, NOW: Record<CoinStep, string> = { prepare: 'The server keeps the picture and the words.', wallet: 'Look at your wallet and sign there.', solana: 'Waiting for Solana.', chain: 'The coin joins the chain.', done: 'The coin joins the chain.' };
/** what it is, what it costs, and then the wallet. Nobody types anything */
function LaunchHere({ x, l, onClose }: { x: Chain; l: L; onClose: () => void }) {
  const [held, setHeld] = useState<{ w: Wallet; address: string } | null>(null), [ready, setReady] = useState(false), pic = useMemo(() => 'data:image/jpeg;base64,' + coinPicture(x), [x]), [theirs, setTheirs] = useState(''), pairs = usePairs(), [other, setOther] = useState<PairChoice | null | undefined>(undefined), /** $FORK first, until the person picks something else */ pair = pairs?.open ? (other === undefined ? (pairs.coins[0] ?? null) : other) : null, mint = x.coin?.mint ?? theirs, mine = !!l.done && l.done.mint === mint;
  // the button wakes up a moment later, so a double click on the wallet never launches
  useEffect(() => { setReady(false); if (!held) return; const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, [held]);
  // somebody else is at it: look again until their coin is there, or their time is over
  useEffect(() => { if (!l.late || mint) return; const look = () => { if (!document.hidden) void ask(`/c/${x.slug}`).then((r) => r.json()).then((i: Info) => { if (i.coin) setTheirs(i.coin.mint); }).catch(() => {}); }; look(); const t = setInterval(look, 4000); return () => clearInterval(t); }, [l.late, mint, x.slug]);
  const lost = !!mint && !!l.waits && l.waits.mint !== mint;
  if (mint) return <Dialog title={mine ? `$${x.ticker} is launched` : 'This chain has its coin'} onClose={onClose}><div className="pc-ask"><p>{mine ? `Your coin is on the chain ${x.name} now.` : 'Somebody was faster. One coin per chain, and the first one counts.'}</p>{lost && <p>Your coin is on Solana too, but it can’t join this chain. <a className="link" href={raydiumLink(l.waits!.mint)} target="_blank" rel="noreferrer">See yours on Raydium</a></p>}
    <div className="pc-row">{x.coin?.pair || (mine && l.done?.paired) ? <Link className="btn" href={`/coin/${x.slug}`}>Buy or sell</Link> : <a className="btn" href={raydiumLink(mint)} target="_blank" rel="noreferrer">Trade on Raydium</a>}<button type="button" className="btn alt" onClick={() => { if (lost) l.forget(); onClose(); }}>Close</button></div></div></Dialog>;
  if (l.step) return <Dialog title={`Launching $${x.ticker}`} onClose={onClose}><div className="pc-ask"><Id x={x} pic={pic} /><p className="pc-now" role="status">{NOW[l.step]}</p><p className="soft">Leave this page open until it is done.</p></div></Dialog>;
  if (l.waits) return <Dialog title="Your coin is launched" onClose={onClose}><div className="pc-ask"><Id x={x} pic={pic} /><p>It is on Solana. It is not on this chain yet. You don’t sign anything again.</p><Bad t={l.no} /><div className="pc-row"><button type="button" className="btn" data-first onClick={() => void l.finish()}>Put it on this chain</button><a className="btn alt" href={raydiumLink(l.waits.mint)} target="_blank" rel="noreferrer">See it on Raydium</a></div></div></Dialog>;
  if (l.other) return <Dialog title="Another coin waits" onClose={onClose}><div className="pc-ask"><p>You launched {l.other.form.name}, and it is not on its chain yet. Finish that one first.</p><div className="pc-row"><Link className="btn" href="/launch">Finish {l.other.form.name}</Link></div></div></Dialog>;
  return <Dialog title="Launch the coin" onClose={onClose}><div className="pc-ask"><Id x={x} pic={pic} />{pairs?.open && pairs.coins.length > 0 && <PairPick pairs={pairs} value={pair} onChange={setOther} />}
    <dl className="kv"><dt>Coins</dt><dd>{num(COIN.supply)}. Nobody can make more.</dd>{pair ? <PairWords ticker={pair.ticker} level={pair.level} /> : <><dt>Each trade</dt><dd>costs {FEE}%: {COIN.toLauncher}% to you, {COIN.toFork}% to Fork, {COIN.toRaydium}% to Raydium</dd></>}<dt>The launch</dt><dd>costs about {pair ? PAIR_COST : COIN.cost} SOL, paid to Solana and Raydium for the accounts. Your wallet shows the exact amount.</dd><dt>Where</dt><dd>{pair ? 'Raydium' : 'Raydium LaunchLab'}</dd>{held && <><dt>Your wallet</dt><dd><span className="mono">{held.address.slice(0, 6)}…{held.address.slice(-6)}</span> in {held.w.name}</dd></>}</dl>
    <p className="pc-rule">One coin per chain. The first one counts.</p><Bad t={l.no} />
    {held ? <div className="pc-row"><button type="button" className="btn" disabled={!ready} onClick={() => void l.go(held.w, pair)}>{l.no ? 'Try again' : `Launch $${x.ticker} on Raydium`}</button><button type="button" className="btn alt" onClick={() => { l.clear(); setHeld(null); }}>Another wallet</button></div> : <Pick found={setHeld} />}</div></Dialog>;
}
const Bad = ({ t }: { t: string }) => (t ? <p className="si-bad" role="alert"><Warn /><span>{t}</span></p> : null);
/* eslint-disable-next-line @next/next/no-img-element */
const Id = ({ x, pic }: { x: Chain; pic: string }) => <div className="pc-id"><img src={pic} alt="Picture of the coin" width={72} height={72} /><div><b>{x.name}</b><span className="mono">${x.ticker}</span></div></div>;
function Pick({ found }: { found: (h: { w: Wallet; address: string }) => void }) {
  const list = useWallets(), on = useMounted(), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [phone, setPhone] = useState(false); useEffect(() => { setPhone(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent)); }, []);
  const go = async (w: Wallet) => { if (busy) return; setBusy(w.name); setBad(''); try { found({ w, address: await w.connect() }); } catch (e) { setBad(said(e)); } finally { setBusy(''); } };
  return <div><p className="soft">Pick your wallet. It pays for the launch, and your part of each trade belongs to it. Nothing is launched yet.</p>
    {on && list.length > 0 && <ul className="si-list">{list.map((w) => <li key={w.name}><button type="button" disabled={!!busy} data-busy={busy === w.name || undefined} onClick={() => void go(w)}>{/* eslint-disable-next-line @next/next/no-img-element */}{w.icon && <img src={w.icon} alt="" width={28} height={28} />}<b>{w.name}</b><span>{busy === w.name ? 'Open your wallet' : 'Continue'}</span></button></li>)}</ul>}
    {on && !list.length && (phone ? <><p className="si-none">You need a Solana wallet. Open this page in your wallet’s own browser.</p><ul className="si-list">{inside().map(([n, u]) => <li key={n}><a href={u}><b>{n}</b><span>Open there</span></a></li>)}</ul></> : <p className="si-none">You need a Solana wallet, and there is none in this browser. Add one, such as Phantom, Solflare or Backpack, then reload this page.</p>)}<Bad t={bad} /></div>;
}
