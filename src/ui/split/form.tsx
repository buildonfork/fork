'use client';
import { useMemo, useRef, useState, type DragEvent } from 'react'; import { Input, Picture } from '../launch/fields'; import { Crop } from '../launch/crop'; import { openPicture, photoOf, type Cut, type Source } from '../launch/read-picture'; import { OUR_SITE, cleanTicker, slugOf, tickerOf, webLink, type Fields, type Key, type L } from '../launch/state'; import { said } from '../holder'; import { Arrow } from '../parts';
import { packArt, patternArt, type Art } from '@/star/art'; import { BRAND } from '@/lib/brand'; import { chain, type Chain } from '@/lib/chains'; import { COIN } from '@/lib/coin'; import { announce, type Split } from '@/lib/split'; import { AskWallet, LastLook, MOST, PER, costOf, shortly, type Held } from './ask';

/** what the fields of the launch page read */
type Used = Pick<L, 'f' | 'set' | 'err' | 'way' | 'photo' | 'pic' | 'picNo' | 'art' | 'take' | 'drop' | 'recrop'>;
const plain = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** the new coin: a picture, a name, a ticker, a website */
function useForm(x: Chain) {
  const [f, setF] = useState<Fields>({ name: '', ticker: '', about: '', message: '', x: '', telegram: '', discord: '', website: OUR_SITE, speed: x.blockTime, free: String(x.free), from: '', at: '' }), [own, setOwn] = useState(false), [pic, setPic] = useState<Art | null>(null), [photo, setPhoto] = useState(''), [picNo, setPicNo] = useState(''), [src, setSrc] = useState<{ src: Source; cut: Cut | null } | null>(null), [crop, setCrop] = useState<{ src: Source; cut: Cut | null } | null>(null), last = useRef(0);
  const slug = slugOf(f.name), ticker = own ? f.ticker : tickerOf(slug), art = useMemo(() => pic ?? patternArt(slug || 'yourchain'), [pic, slug]);
  const err = (k: Key): string | undefined => {
    if (k === 'name') return !f.name.trim() ? undefined : slug.length < 2 ? 'Use at least two letters from a to z, or digits.' : plain(f.name) === plain(x.name) ? 'The new coin needs a name of its own.' : chain(slug) ? `${slug} already exists. Pick another name.` : new TextEncoder().encode(f.name.trim()).length > 32 ? 'Too long for a coin. Special letters count double.' : undefined;
    if (k === 'ticker') return ticker && plain(ticker) === plain(x.ticker) ? 'The new coin needs a ticker of its own.' : undefined;
    if (k === 'website') { const v = f.website.trim(); return v && !/^https:\/\/[^\s"'<>\\@]+\.[^\s"'<>\\]+$/.test(v) ? 'Start with https://' : undefined; }
  };
  const used: Used = { f, err, way: 'coin', photo, pic, picNo, art, set: (k, v) => { if (k === 'ticker') setOwn(!!v); setF((o) => ({ ...o, [k]: v })); },
    take: async (q) => { const me = ++last.current, r = await openPicture(q); if (me !== last.current) return false; if ('no' in r) { setPicNo(r.no); return false; } setPicNo(''); setCrop({ src: r.src, cut: null }); return true; },
    drop: () => { last.current++; setSrc(null); setPic(null); setPhoto(''); setPicNo(''); }, recrop: src ? () => setCrop(src) : null };
  const cropped = (a: Art, cut: Cut) => { if (crop) { setSrc({ src: crop.src, cut }); setPhoto(photoOf(crop.src, cut)); } setCrop(null); setPic(a); };
  /** the first field that has to change */
  const stuck = (): Key | undefined => (!photo ? 'pic' : !f.name.trim() || err('name') ? 'name' : !ticker || err('ticker') ? 'ticker' : err('website') ? 'website' : undefined);
  const send = (h: Held) => announce(h.w, x.slug, { name: f.name.trim(), ticker, slug, links: f.website.trim() ? { website: f.website.trim() } : {}, image: photo.split(',')[1], pic: pic ? packArt(pic) : undefined, blockTime: x.blockTime, free: x.free });
  return { l: used as L, slug, ticker, crop, cropped, uncrop: () => setCrop(null), stuck, send };
}

export function SplitForm({ x, done }: { x: Chain; done: (s: Split) => void }) {
  const q = useForm(x), { l } = q, [tried, setTried] = useState(false), [ask, setAsk] = useState(false), [over, setOver] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const start = () => { const k = q.stuck(); if (k) { setTried(true); document.getElementById('f-' + k)?.focus(); return; } setBad(''); setAsk(true); };
  const files = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  const go = async (h: Held) => { if (busy) return; setBusy(true); setBad(''); try { done(await q.send(h)); } catch (e) { setBad(said(e)); setBusy(false); } };
  return <form className="lquick sp-form" noValidate onSubmit={(e) => { e.preventDefault(); start(); }} onDragOver={(e) => { if (files(e)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!files(e)) return; e.preventDefault(); setOver(false); const p = e.dataTransfer.files[0]; if (p) void l.take(p); }}>
    <h2>The new coin</h2>
    <div className="lq-coin"><Picture l={l} over={over} tried={tried} /><div className="lq-names"><div className="lpair"><Input l={l} k="name" label="Name" ph="The new coin" max={32} big tried={tried} missing="Give it a name first." help={q.slug ? <>Its chain: <b className="mono">/c/{q.slug}</b></> : 'The chain gets the same name.'} /><Input l={l} k="ticker" label="Ticker" ph="TICKER" max={10} mono big tried={tried} missing="Give it a ticker." fix={cleanTicker} shown={q.ticker} help={l.f.name ? undefined : 'Comes from the name.'} /></div>
      <Input l={l} k="website" label="Website (optional)" ph="https://" max={120} fix={webLink} tried={tried} whole={OUR_SITE} help={l.f.website === OUR_SITE ? 'Ours, until you put yours.' : undefined} /></div></div>
    <div className="sp-go"><button className="btn big"><span>Announce the hard fork</span><Arrow /></button><p className="help">Announcing costs nothing. You see everything once more before you sign.</p></div>
    {q.crop && <Crop src={q.crop.src} start={q.crop.cut} onDone={q.cropped} onClose={q.uncrop} />}
    {ask && <AskWallet why="It signs one sentence that announces the hard fork. Nothing moves. The same wallet launches the new coin later." sure="Look at it once more" onClose={() => { if (!busy) setAsk(false); }}>{(h, back) => <LastLook picture={l.photo} name={l.f.name.trim()} ticker={q.ticker} back={back} busy={busy ? 'Look at your wallet' : ''} bad={bad} go={() => void go(h)} label="Sign and announce" never="Nothing can be changed after this."
      rows={[['It splits', `${x.name}, 24 hours from now`], ['Old holders', `get 20% of the new coins, at most ${MOST} wallets. The 20% are locked until the new coin graduates.`], ['Now', 'costs nothing. Your wallet signs a sentence.'], ['The launch', `costs you about ${COIN.cost} SOL plus ${PER} SOL for each holder who gets a share, so at most about ${costOf(MOST)} SOL.`], ['Your part', `is to launch the new coin within 48 hours after the split, in this same browser. Otherwise ${BRAND.name} calls it off.`], ['Its chain', <span key="c" className="mono">/c/{q.slug}</span>], ['Your wallet', <span key="w"><span className="mono">{shortly(h.address)}</span> in {h.w.name}</span>]]} />}</AskWallet>}</form>;
}
