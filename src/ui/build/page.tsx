'use client';
import './build.css'; import type { ReactNode } from 'react'; import Link from 'next/link';
import { BRAND, SLUG } from '@/lib/brand'; import { useBuilds, type Build, type Builds, type Idea } from '@/lib/builds'; import { Lines } from '../brand/lines'; import { Unreachable } from '../kit'; import { State, useTick } from '../parts'; import { Ask, QUESTION } from './ask'; import { List, Name, Quote, Road } from './parts';
const COIN = '$' + BRAND.ticker;
const Part = ({ t, d, children }: { t: string; d?: ReactNode; children?: ReactNode }) => <section className="b-part"><div className="hang"><h2>{t}</h2>{d && <p className="lead">{d}</p>}</div>{children}</section>;
/** the whole way in five words, for somebody who has never been here */
const WAY = [{ t: 'Idea', d: 'You type one sentence.' }, { t: 'Built', d: `${BRAND.name} picks the idea, AI writes the app, ${BRAND.name} checks it.` }, { t: 'Tried', d: 'Anybody can play with it first.' }, { t: 'Voted', d: `${COIN} holders say yes or no.` }, { t: 'Live', d: 'A block brings it into the chain.' }];
export function BuildPage() {
  useTick(1000); const d = useBuilds();
  return <div className="wrap page b-page"><Lines rows={30} seed={2} /><header className="b-top"><h1 id="ask">{QUESTION}</h1><Ask /></header>
    <section className="b-way" aria-label="How an idea gets into the chain"><Road label="Five steps" stops={WAY} /></section>
    {d.net === 'wait' ? <div className="b-part"><State kind="loading" title="loading the apps" text="One moment." /></div> : d.net === 'off' && !d.apps.length ? <div className="b-part"><Unreachable /></div> : <All d={d} />}
    <p className="b-foot soft">This works on the chain of {COIN} for now. {BRAND.name} checks every app before it goes live and can pause it. Nothing on a chain is secret, and nothing on it can be sold. <Link className="link" href="/docs#build">How it works</Link></p></div>;
}
const by = (l: Build[], k: keyof Build['times']) => [...l].sort((a, b) => (b.times[k] ?? 0) - (a.times[k] ?? 0));
function All({ d }: { d: Builds }) {
  /* the ballot counts these votes. It is nothing to play with, so it is not in the list */ const of = (...s: Build['state'][]) => d.apps.filter((b) => s.includes(b.state) && b.slug !== 'ballot'), vote = of('vote'), tries = by(of('try'), 'try'), won = of('won'), making = of('building'), live = by(of('live'), 'live'), lost = by(of('lost'), 'vote'), ideas = [...d.ideas].sort((a, b) => b.at - a.at);
  if (!d.apps.some((b) => b.slug !== 'ballot') && !ideas.length) return <Part t="Nothing is here yet." d={`The first idea can be yours. As soon as ${BRAND.name} has picked one, it stands here.`} />;
  return <>
    {vote.length > 0 && <Part t="Vote now" d={`One wallet, one vote. It takes ${d.min.voters} wallets, and more yes than no.`}><List l={vote} d={d} big={vote.length === 1} /></Part>}
    {won.length > 0 && <Part t="Going live next" d="Holders said yes. The app goes into a block by itself."><List l={won} d={d} big={won.length === 1} /></Part>}
    {tries.length > 0 && <Part t="Try these" d="They run inside your browser only. Nothing you do there is saved."><List l={tries} d={d} /></Part>}
    {making.length > 0 && <Part t="Being built"><List l={making} d={d} /></Part>}
    {live.length > 0 && <Part t={`Live on ${SLUG}`} d="These came into the running chain through a block."><List l={live} d={d} /></Part>}
    {ideas.length > 0 && <Part t="Ideas" d={`In people’s own words. ${BRAND.name} looked at each one before it showed up here.`}><Ideas l={ideas} /></Part>}
    {lost.length > 0 && <Part t="Not this time"><List l={lost} d={d} /></Part>}
  </>;
}
const Ideas = ({ l }: { l: Idea[] }) => <ul className="b-ideas">{l.map((i) => <li key={i.id}><Quote>{i.text}</Quote><p className="soft">From <Name by={i.by && '@' + i.by} />{i.state === 'building' && <>. {i.app ? <Link className="link" href={`/build/${i.app}`}>Being built now</Link> : 'Being built now'}</>}</p></li>)}</ul>;
