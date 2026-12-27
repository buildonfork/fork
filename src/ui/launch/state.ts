'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'; import type { CoreScene } from '@/gl/portrait';
import { begin, block, chain, openChain, firstOwn, height, num, startChain, useLive, watch, type Chain } from '@/lib/chains'; import { sfx } from '@/lib/sound'; import { short } from '@/lib/sha256'; import { packArt, patternArt, unpackArt, type Art } from '@/star/art'; import { openPicture, photoOf, type Cut, type Source } from './read-picture'; import { finishCoin, forgetCoin, launchCoin as sendCoin, useWaitingCoin, waitingCoin, type CoinDone, type CoinStep, type CoinWaiting } from '@/lib/coin'; import type { Wallet } from '@/lib/holder'; import { launchPair, usePairs, type PairChoice } from '@/lib/pair-coin'; import { BRAND } from '@/lib/brand';

export type Fields = { name: string; ticker: string; about: string; message: string; x: string; telegram: string; discord: string; website: string; speed: 1 | 2 | 5; free: string; from: string; at: string };
export type Key = keyof Fields | 'pic';
/** a coin on Raydium that gets its own chain, or only a chain */
export type Way = 'coin' | 'chain';
/** what stands in the website field until somebody writes their own */
export const OUR_SITE = 'https://' + BRAND.domain;
const EMPTY: Fields = { name: '', ticker: '', about: '', message: '', x: '', telegram: '', discord: '', website: OUR_SITE, speed: 1, free: '40', from: '', at: '' };
/** the letters a chain can use, out of any name */
export const slugOf = (v: string) => v.normalize('NFD').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+/, '').slice(0, 20).replace(/-+$/, '');
export const tickerOf = (slug: string) => { const all = slug.replace(/[^a-z0-9]/g, ''), cut = all.replace(/(chain|coin)$/, ''); return (cut.length > 1 ? cut : all).slice(0, 10).toUpperCase(); };
export const cleanTicker = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
/** a pasted link to a profile becomes the name in it */
const X_PAGES = /^(home|search|explore|i|intent|share|settings|messages|notifications|compose|hashtag|login|signup)$/i;
export const xName = (v: string) => { const c = v.match(/(?:^|\/\/|www\.)(?:x|twitter)\.com\/i\/communities\/(\d+)/i); if (c) return 'https://x.com/i/communities/' + c[1]; const m = v.match(/(?:^|\/\/|www\.)(?:x|twitter)\.com\/@?(\w{1,15})(?!\w)/i); return m && !X_PAGES.test(m[1]) ? '@' + m[1] : v; };
export const tgName = (v: string) => { const p = v.match(/t(?:elegram)?\.me\/(?:\+|joinchat\/)([\w-]+)/i); if (p) return 'https://t.me/+' + p[1]; const m = v.match(/(?:^|\/\/|www\.)t(?:elegram)?\.me\/@?(\w{4,32})/i); return m && !/^joinchat$/i.test(m[1]) ? '@' + m[1] : v; };
export const dcLink = (v: string) => { const m = v.match(/(?:discord(?:app)?\.com\/invite|discord\.gg)\/([\w-]+)/i); return m ? 'https://discord.gg/' + m[1] : v; };
export const webLink = (v: string) => (/^(?!https?:)[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) && v.length > 6 && !v.endsWith('.') ? 'https://' + v : v.replace(/^http:\/\//, 'https://'));

/** what is wrong with a field, in plain words */
function check(f: Fields, k: Key): string | undefined {
  const slug = slugOf(f.name), v = k === 'pic' ? '' : String(f[k]).trim(); if (k === 'name') return !v ? undefined : slug.length < 2 ? 'Use at least two letters from a to z, or digits.' : chain(slug) ? `${slug} already exists. Pick another name.` : undefined;
  if (k === 'x') return v && (/^https:\/\/(x|twitter)\.com\/(home|search|explore|settings|messages|notifications)\b/i.test(v) || !/^(@?\w{1,15}|https:\/\/(x|twitter)\.com\/[\w/]{1,60})$/.test(v)) ? 'Only the handle, like @name, or a link to x.com.' : undefined;
  if (k === 'telegram') return v && !/^(@\w{4,32}|https:\/\/t\.me\/\+?[\w-]{3,40})$/.test(v) ? 'Only the name, like @name, or an invite link.' : undefined;
  if (k === 'discord') return v && !/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]{2,40}$/.test(v) ? 'An invite link, like discord.gg/name.' : undefined;
  if (k === 'website') return v && !/^https:\/\/[^\s"'<>\\@]+\.[^\s"'<>\\]+$/.test(v) ? 'Start with https://' : undefined;
  if (k === 'free') return !/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 500 ? 'A whole number from 1 to 500.' : undefined;
  if (k === 'from') return v && !chain(v) ? `There is no chain called ${v}.` : undefined;
  if (k === 'at') { const p = f.from ? chain(f.from) : undefined; if (!p) return; const n = Number(v); return !/^\d+$/.test(v) ? 'A block number.' : n > height(p) ? `${p.name} is only at block ${num(height(p))}.` : n < firstOwn(p) ? `The blocks of ${p.name} start at ${num(firstOwn(p))}.` : undefined; }
}
/** which field a sentence of the server belongs to */
const fieldOf = (t: string): Key => (/website/i.test(t) ? 'website' : /telegram/i.test(t) ? 'telegram' : /discord/i.test(t) ? 'discord' : /For X/.test(t) ? 'x' : /first message/i.test(t) ? 'message' : /sentence/i.test(t) ? 'about' : /ticker/i.test(t) ? 'ticker' : /picture/i.test(t) ? 'pic' : /Free actions/.test(t) ? 'free' : /only at block|start at|to fork/.test(t) ? 'at' : 'name');
const MINE = /exists|taken|word we do not|missing|characters|start at|only at block|handle|https|invite|picture|chain name|There is no chain/;
type Draft = { q: string; f: Fields; own: boolean; pic?: string; way?: Way; photo?: string; pair?: string }; const DRAFT = 'fork.draft.3';
export type LogLine = { t: string; ms: number };
/** what is true once a step of a coin is over. The step 'chain' ends with the chain id */
const OVER: Partial<Record<CoinStep, string>> = { prepare: 'the server has your picture and your words', wallet: 'you signed in your wallet', solana: 'your coin is on Solana' };

export function useLaunch() {
  useLive(); const [f, setF] = useState<Fields>(EMPTY), [own, setOwn] = useState(false), [pic, setPic] = useState<Art | null>(null), [way, setWay] = useState<Way>('coin'), /** the same cut as a JPEG, for Raydium */ [photo, setPhoto] = useState(''), [waiting, setWaiting] = useState<CoinWaiting | null>(null), [coin, setCoin] = useState<CoinDone | null>(null), pairs = usePairs(), /** the slug of the chain whose coin it is paired with, '' = SOL */ [pairOf, setPairOf] = useState(''), [step, setStep] = useState<CoinStep | null>(null), busy = useRef(false), [picNo, setPicNo] = useState(''), /** the picture as it came, so it can be cropped again */ [src, setSrc] = useState<{ src: Source; cut: Cut | null } | null>(null), [crop, setCrop] = useState<{ src: Source; cut: Cut | null } | null>(null), [ready, setReady] = useState(false), [run, setRun] = useState<'no' | 'going' | 'done'>('no'), [log, setLog] = useState<LogLine[]>([]), [no, setNo] = useState<{ k: Key | null; t: string; v: string } | null>(null), [made, setMade] = useState<Chain | null>(null), core = useRef<CoreScene | null>(null), last = useRef(0);
  const pair: PairChoice | null = (way === 'coin' && pairs?.open && pairs.coins.find((c) => c.slug === pairOf)) || null, slug = slugOf(f.name), ticker = own ? f.ticker : tickerOf(slug), par = way === 'chain' && f.from ? chain(f.from) : undefined, art = useMemo(() => pic ?? patternArt(slug || 'yourchain'), [pic, slug]);
  // what a link brings along: a name, a chain to fork, a block
  useEffect(() => { begin(); setReady(true); const w = waitingCoin(); if (w) { setWay('coin'); stay(w); return; } const q = new URLSearchParams(location.search), brings = ['name', 'from', 'speed', 'pair'].some((k) => q.has(k)); let old: Draft | null = null; try { old = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as Draft | null; } catch { /* storage is off */ }
    if (old?.f && (!brings || old.q === location.search)) { setF({ ...EMPTY, ...old.f }); setOwn(old.own); setPic(old.pic ? unpackArt(old.pic) : null); setPhoto(old.photo ?? ''); setWay(old.way ?? (old.f.from ? 'chain' : 'coin')); setPairOf(old.pair ?? ''); return; }
    if (q.get('from')) setWay('chain'); setPairOf(q.get('pair') ?? '');
    const n = (q.get('name') ?? '').slice(0, 32), v = Number(q.get('speed')); let typed = ''; try { typed = localStorage.getItem('fork.typed') ?? ''; } catch { /* storage is off */ }
    setF((o) => ({ ...o, name: n && slugOf(typed) === slugOf(n) ? typed.slice(0, 32) : n, speed: v ? (v < 1.5 ? 1 : v < 3.5 ? 2 : 5) : 1, from: q.get('from') ?? '', at: q.get('block') ?? '' })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a fork without a block starts at the newest one
  useEffect(() => { if (par && !f.at) setF((o) => ({ ...o, at: String(height(par)) })); }, [par, f.at]);
  useEffect(() => { if (!ready) return; const d: Draft = { q: location.search, f, own, way, pair: pairOf, pic: pic ? packArt(pic) : undefined }, keep = (v: Draft) => sessionStorage.setItem(DRAFT, JSON.stringify(v)); try { if (run === 'done') sessionStorage.removeItem(DRAFT); else try { keep({ ...d, photo: photo || undefined }); } catch { /* full: without the photo */ sessionStorage.removeItem(DRAFT); keep(d); } } catch { /* storage is off */ } }, [ready, f, own, pic, run, way, photo, pairOf]);

  const set = useCallback(<K extends keyof Fields>(k: K, v: Fields[K]) => { if (k === 'ticker') setOwn(!!v); setF((o) => ({ ...o, [k]: v })); }, []);
  const wrong = (k: Key) => (way === 'coin' && (k === 'from' || k === 'at') ? undefined : check(f, k) ?? (way === 'coin' && k === 'name' && new TextEncoder().encode(f.name.trim()).length > 32 ? 'Too long for a coin. Special letters count double.' : undefined));
  const err = (k: Key): string | undefined => wrong(k) ?? (no?.k === k && no.v === (k === 'pic' ? '' : String(f[k])) ? no.t : undefined);
  const take = useCallback(async (q: File) => { const me = ++last.current, r = await openPicture(q); if (me !== last.current) return false; if ('no' in r) { setPicNo(r.no); return false; } setPicNo(''); setCrop({ src: r.src, cut: null }); return true; }, []);
  /** the part that was chosen in the crop window */
  const cropped = (a: Art, cut: Cut) => { if (crop) { setSrc({ src: crop.src, cut }); setPhoto(photoOf(crop.src, cut)); } setCrop(null); setPic(a); sfx.plate(); }, recrop = src ? () => setCrop(src) : null;
  const drop = () => { last.current++; setSrc(null); setPic(null); setPhoto(''); setPicNo(''); };
  /** the first field that has to change before this can start */
  const stuck = (): Key | undefined => (way === 'coin' && !photo ? 'pic' : !f.name.trim() ? 'name' : (['name', 'x', 'telegram', 'discord', 'website', 'free', 'from', 'at'] as const).find((k) => wrong(k)) ?? (way === 'coin' && !ticker ? 'ticker' : undefined));

  const links = () => Object.fromEntries(Object.entries({ x: f.x.trim(), telegram: f.telegram.trim(), discord: f.discord.trim(), website: f.website.trim() }).filter(([, v]) => v));
  /** every line of the log is something that really just happened, with the time it really took */
  const begun = () => {
    setNo(null); setRun('going'); setLog([]); core.current?.lock(); sfx.lock(); let t0 = performance.now(); const say = (t: string) => { const ms = Math.round(performance.now() - t0); t0 = performance.now(); setLog((l) => [...l, { t, ms }]); sfx.plate(); }; return say;
  };
  /** the first blocks, then the page is done */
  const follow = async (x: Chain, say: (t: string) => void) => {
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)); say(`chain id ${short(x.id)}`); const first = firstOwn(x);
    for (let k = 0; k < 3; k++) { for (let i = 0; i < 160 && !block(x, first + k); i++) { watch(x); await wait(100); } const b = block(x, first + k); if (!b) break; core.current?.plate(b.n, [[`block ${num(b.n)}`, 1], [(k ? x.name : x.message || x.name).slice(0, 20), k ? 0.5 : 1], [short(b.hash), 0.34]]); say(`block ${num(b.n)}, ${short(b.hash)}`); }
    sfx.lock(); setMade(x); setRun('done');
  };
  const failed = (e: unknown) => { const t = (e as Error).message || 'That did not work. Try again.', k = MINE.test(t) ? fieldOf(t) : null; setNo({ k, t, v: k && k !== 'pic' ? String(f[k]) : '' }); setRun('no'); sfx.slip(); };
  /** a coin whose chain is missing: the form shows that coin */
  function stay(w: CoinWaiting) { const { form: q } = w, k = q.links ?? {}; setWaiting(w); setF({ ...EMPTY, name: q.name, ticker: q.ticker, about: q.about ?? '', message: q.message, x: k.x ?? '', telegram: k.telegram ?? '', discord: k.discord ?? '', website: k.website ?? '', speed: q.blockTime, free: String(q.free) }); setOwn(true); setPic(q.pic ? unpackArt(q.pic) : null); setPhoto(q.image ? 'data:image/jpeg;base64,' + q.image : ''); }
  // a launch that was cut off is looked up on Solana first. That can take a moment, so the answer may come after the page is open
  const late = useWaitingCoin(); useEffect(() => { if (late && !waiting && !busy.current && run !== 'done') { setWay('coin'); stay(late); } }, [late, waiting, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const launch = async () => {
    if (busy.current) return; busy.current = true; const say = begun();
    try { await follow(await await startChain({ name: f.name.trim(), slug, ticker, message: f.message.trim(), about: f.about.trim(), blockTime: f.speed, free: Number(f.free), pic: pic ? packArt(pic) : undefined, links: links(), parent: par ? { slug: par.slug, block: Number(f.at) } : undefined }), say); } catch (e) { failed(e); } finally { busy.current = false; }
  };
  /** a coin, or the chain of a coin that is already there. A line is written when its step is over, never before */
  const withCoin = async (f0: (on: (s: CoinStep) => void) => Promise<CoinDone>) => {
    if (busy.current) return; busy.current = true; const say = begun(); let at: CoinStep | null = null; setStep(null);
    try {
      const d = await f0((s) => { if (s === at) return; const t = at && OVER[at]; if (t) say(t); at = s; setStep(s); }); setCoin(d); setWaiting(null);
      await follow(chain(d.chain.slug) ?? { ...d.chain, pic: undefined, links: undefined }, say);
    } catch (e) { const w = waitingCoin(); if (w) { stay(w); setNo({ k: null, t: (e as Error).message || 'That did not work. Try again.', v: '' }); setRun('no'); sfx.slip(); } else failed(e); }
    finally { busy.current = false; }
  };
  const launchCoin = (w: Wallet) => withCoin((on) => { const send = pair ? async (...[a, b, c]: Parameters<typeof sendCoin>): Promise<CoinDone> => { const d = await launchPair(a, b, pair, c); return { mint: d.mint, sig: d.sig, chain: await openChain(d.slug), paired: true }; } : sendCoin; return send(w, { name: f.name.trim(), slug, ticker, message: f.message.trim(), about: f.about.trim() || undefined, blockTime: f.speed, free: Number(f.free), pic: pic ? packArt(pic) : undefined, links: links(), image: photo.split(',')[1] }, on); });
  const finish = (other?: string) => (waiting ? withCoin((on) => finishCoin(waiting, other ?? waiting.form.slug, on)) : Promise.resolve());
  const forget = () => { forgetCoin(); setWaiting(null); setNo(null); setF(EMPTY); setOwn(false); setSrc(null); setPic(null); setPhoto(''); };
  // afterwards the chain keeps running: every new block is one more plate
  useEffect(() => { if (run !== 'done' || !made) return; let n = firstOwn(made) + 3; const i = setInterval(() => { watch(made); if (document.hidden || height(made) < n) return; if (height(made) - n > 14) n = height(made) - 14; const b = block(made, n); if (!b) return; core.current?.plate(n, [[`block ${num(n)}`, 1], [made.name.slice(0, 20), 0.5], [short(b.hash), 0.34]]); n++; }, 250); return () => clearInterval(i); }, [run, made]);
  return { ready, f, set, slug, ticker, par, pic, art, picNo, setPicNo, take, drop, crop, cropped, recrop, uncrop: () => setCrop(null), err, stuck, no, run, log, launch, made, core, way, setWay: (w: Way) => { setWay(w); setNo(null); }, photo, pairs, pair, setPair: (c: PairChoice | null) => setPairOf(c?.slug ?? ''), waiting, coin, step, launchCoin, finish, forget };
}
export type L = ReturnType<typeof useLaunch>;
