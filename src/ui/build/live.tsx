'use client';
import './build.css'; import Link from 'next/link';
import { ago, height, me, num, timeOf, usedToday, loaded, useLive, type Chain } from '@/lib/chains'; import { actIn, addedOf, myNameOn, namesFor, pathOf, useAppState, type Added } from '@/lib/added'; import { useBuild, useBuilds, type Build } from '@/lib/builds'; import { useFuel } from '@/lib/fuel'; import { toHex, unb58 } from '@/lib/wire'; import { SLUG } from '@/lib/brand'; import { history } from '@/star/history';
import { AppBox } from '../box'; import { ChainName } from '../kit'; import { useTick } from '../parts'; import { Say, many } from '../real'; import { Files } from './app'; import { Name, Quote } from './parts'; import { Seal } from './seal'; import { AppShareButton } from './share';
/** the ballot has no page of its own: the site draws it, on the pages under /build */
export const hasPage = (a: Added) => a.slug !== 'ballot' && a.words?.page !== null;
export const playable = (x: Chain) => addedOf(x).filter(hasPage);
/** a new app by its place. crown-fork for example is none */
export const freshAt = (x: Chain, id: string) => addedOf(x).find((a) => pathOf(x, a) === id);
/** the real app with the real state of the chain */
export function LiveBox({ x, a }: { x: Chain; a: Added }) {
  useLive(); useTick(1000); const s = useAppState(x, a.id), fuel = useFuel(x)?.actions ?? 0, key = me(), all = loaded(x);
  if (!a.words?.page) return <div className="b-load" role="status"><Seal id={a.id} /><p>Loading {a.name}</p></div>;
  return <AppBox key={a.id} a={{ id: a.id, slug: a.slug, name: a.name, by: a.by, page: a.words.page }} card={a.words} state={s?.state ?? null} block={s?.block ?? height(x)} time={s?.time ?? x.lastTime} you={myNameOn(x) || 'you'} me={key ? toHex(unb58(key) ?? new Uint8Array(0)) : ''} names={namesFor(x, a.id)} act={(q) => actIn(x, a.id, q)} live={{ chain: x.name, left: all ? Math.max(0, x.free - usedToday(x)) : null, free: x.free, fuel, paused: a.paused }} />;
}
/** /apps/<slug>-<chain> for an app that came in through a block */
export function LiveApp({ x, a }: { x: Chain; a: Added }) {
  useLive(); useTick(2000); useBuilds(); const w = a.words, b = useBuild(a.slug), l = history(x, pathOf(x, a)), last = l.slice(-8).reverse(), byPeople = l.filter((t) => t.who !== 'Fork'), people = new Set(byPeople.map((t) => t.from)).size, own = l.length - byPeople.length, share: Build = b?.id === a.id ? b : { slug: a.slug, name: a.name, by: a.by, idea: w?.idea ?? '', about: '', rules: [], id: a.id, program: a.program, card: a.card, page: w?.page ?? null, source: w?.source ?? '', size: a.size, state: 'live', paused: a.paused, times: {}, poll: null, at: null, block: a.block, chain: x.slug };
  return <div className="wrap page b-app"><nav className="crumb" aria-label="Where you are"><Link className="link" href="/apps">apps</Link><span aria-hidden>/</span><ChainName x={x} /><span aria-hidden>/</span><span>{a.name}</span></nav>
    <header className="b-h"><h1>{a.name}{a.paused && <span className="tag">Paused</span>}</h1><p className="lead">{a.paused ? 'Fork paused this app. Nobody can do anything in it until it goes on. What people did stays in the blocks.' : w?.about}</p></header>
    {hasPage(a) ? <LiveBox x={x} a={a} /> : <p className="row"><Link className="btn big" href="/build">See the open votes</Link></p>}
    <div className="b-two"><section className="b-vote"><h2>What people did last</h2>{last.length ? <ol className="nowlist b-last">{last.map((t) => <li key={t.id}><Link href={`/c/${x.slug}/tx/${t.id}?block=${t.n}`}><span className="say"><Say t={t} /></span><span className="mono on">block {num(t.n)}</span><span className="soft">{ago(timeOf(x, t.n))}</span></Link></li>)}</ol> : <p className="lead">{loaded(x) ? 'Nobody has done anything in it yet. The first move is yours.' : 'Loading what happened.'}</p>}{l.length > 0 && <p className="soft b-sum">{many(byPeople.length, 'action')} from {many(people, 'browser')} so far{own ? `, and ${num(own)} by Fork` : ''}, counted from the blocks.</p>}</section>
      <section className="b-idea"><h2>The idea</h2>{w && <blockquote><Quote>{w.idea}</Quote></blockquote>}<p className="soft">From <Name by={a.by} /></p><p>It came into the running chain in <Link className="link" href={`/c/${x.slug}/block/${a.block}`}>block {num(a.block)}</Link>{a.vote ? ', after holders voted yes.' : '. Fork put it in without a vote.'}{x.slug === SLUG && b?.id === a.id && <> <Link className="link" href={`/build/${a.slug}`}>See its story</Link></>}</p>{w && <AppShareButton b={share} />}</section></div>
    {w && <div className="b-part b-two"><section><h2>The rules</h2><ol className="b-rules">{w.rules.map((r) => <li key={r}>{r}</li>)}<li>Every action is one of your {x.free} free ones for the day.{x.gas && ' After those, fuel pays.'}</li></ol></section><Files b={{ id: a.id, source: w.source, program: a.program, page: w.page, card: a.card }} /></div>}</div>;
}
