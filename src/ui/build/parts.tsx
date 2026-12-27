'use client';
import './build.css'; import type { ReactNode } from 'react'; import Link from 'next/link';
import { SLUG } from '@/lib/brand'; import { num } from '@/lib/chains'; import { Fill, leftSay } from '../vote-parts'; import { utc } from '../real'; import { Seal } from './seal'; import type { Build, Builds } from '@/lib/builds';
/** a person who left an X name typed it, and nobody checked it. The page says so */
export function Name({ by }: { by: string }) { const b = by.trim(), n = b.replace(/^@/, ''); return !b ? <>somebody who left no name</> : b === 'Fork' ? <b>Fork</b> : <>somebody who says they are <b>{/^\w{1,15}$/.test(n) ? '@' + n : n}</b></>; }
export const Quote = ({ children }: { children: string }) => <q className="b-q">{children.replace(/^["“]+|["”]+$/g, '')}</q>;
export const appHref = (b: Pick<Build, 'slug' | 'chain'>) => `/apps/${b.slug}-${b.chain || SLUG}`;
/** where people go for this app: the live one, or the one to try */
export const hrefOf = (b: Build) => (b.state === 'live' ? appHref(b) : `/build/${b.slug}`);
const sentence = (s: string) => (/[.!?…]$/.test(s) ? s : s + '.');

// ---- the way of an app
export const STEPS = [['idea', 'Idea'], ['built', 'Built'], ['try', 'Tried'], ['vote', 'Voted'], ['live', 'Live']] as const;
/** how many of the five steps are behind an app */
export const stepsDone = (b: Build) => (b.state === 'live' ? 5 : b.state === 'won' || b.state === 'lost' ? 4 : b.state === 'vote' ? 3 : b.state === 'try' ? 2 : 1);
/** five stops on one road of fine lines. done: how many of them are behind you */
export function Road({ stops, done = 0, label, over }: { stops: { t: string; d: ReactNode }[]; done?: number; label: string; /** it does not go on */ over?: boolean }) {
  return <div className="b-road"><span className="b-rake"><Fill part={done === stops.length ? 1 : done ? (done - 0.5) / stops.length : 0} /></span><ol aria-label={label}>{stops.map((s, i) => <li key={s.t} data-done={i < done || undefined} data-now={(!over && done > 0 && i === done) || undefined}><i aria-hidden /><b>{s.t}</b><span>{s.d}</span></li>)}</ol></div>;
}
/** a day and a time, in UTC */
export const when = (t: number) => { const d = utc(t); return `${Number(d.slice(8, 10))}\u00a0${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(d.slice(5, 7)) - 1]},\u00a0${d.slice(11, 16)}\u00a0UTC`; };
export function Story({ b }: { b: Build }) {
  const t = b.times, at = (v: number | undefined, soon: string) => (v ? <time dateTime={new Date(v).toISOString()}>{when(v)}</time> : <>{soon}</>), over = b.state === 'won' || b.state === 'lost' || b.state === 'live';
  const live = b.block !== null && b.state === 'live' ? <Link className="link" href={`/c/${b.chain}/block/${b.block}`}>Block {num(b.block)}</Link> : b.state === 'won' ? (b.paused ? 'Waits, Fork paused it' : 'In a few minutes') : b.state === 'lost' ? 'Not this time' : 'Not yet';
  return <Road label={`The way of ${b.name}`} done={stepsDone(b)} over={b.state === 'lost'} stops={[{ t: 'Idea', d: at(t.idea, 'Before we wrote times down') }, { t: 'Built', d: at(t.built, b.state === 'building' ? 'Being built now' : 'Done') }, { t: 'Try it', d: at(t.try, 'Not yet') }, { t: 'Vote', d: over && t.vote ? <>{at(t.vote, '')}{b.poll && <><br />{num(b.poll.yes)} yes, {num(b.poll.no)} no</>}</> : t.vote ? 'Going on now' : b.poll === null && b.state === 'live' ? 'Put in by Fork' : 'Not yet' }, { t: 'Live', d: live }]} />;
}

// ---- a vote about one app
export const won = (b: Build, min: number) => !!b.poll && b.poll.voters >= min && b.poll.yes > b.poll.no;
/** what the numbers mean right now, in one sentence */
export function standing(b: Build, min: number): string {
  const p = b.poll; if (!p) return ''; const miss = min - p.voters;
  if (p.voters === 0) return `Nobody has voted yet. It needs ${min} wallets, and more yes than no.`;
  const lead = p.yes > p.no ? 'Yes is ahead' : p.yes < p.no ? 'No is ahead' : 'It is a tie';
  return miss > 0 ? `${lead}. ${num(miss)} more ${miss === 1 ? 'wallet has' : 'wallets have'} to vote before it counts.` : `${lead}, and enough wallets voted.${p.yes > p.no ? '' : ' It needs more yes than no.'}`;
}
/** why a vote was lost */
export function lostSay(b: Build, min: number): string { const p = b.poll; if (!p) return 'It did not go live.'; const n = `${num(p.yes)} yes, ${num(p.no)} no.`; return p.voters < min ? `Only ${num(p.voters)} of ${min} wallets voted. ${n}` : p.yes === p.no ? `${n} One more yes was missing.` : `More wallets said no. ${n}`; }

// ---- one app in a list
const DO: Record<Build['state'], string> = { building: 'See the idea', try: 'Try it', vote: 'Try it and vote', won: 'Try it', lost: 'Try it', live: 'Open it' };
export function Row({ b, min, big }: { b: Build; min: number; big?: boolean }) {
  const p = b.poll, all = p ? p.yes + p.no : 0, to = hrefOf(b);
  return <li className="b-row" data-big={big || undefined}><Link href={to} className="b-pic" tabIndex={-1} aria-hidden><Seal id={b.id || b.slug} /></Link>
    <div className="b-t"><h3><Link href={to}>{b.name}</Link></h3><p className="b-a">{sentence(b.about)}</p><p className="b-i soft">Idea by <Name by={b.by} />: <Quote>{b.idea}</Quote></p></div>
    <div className="b-s">{b.paused ? <p>{b.state === 'won' ? 'Holders said yes, but Fork paused it. It waits until it goes on.' : (b.state === 'live' ? 'Fork paused it. Nobody can use it until it goes on.' : 'Fork paused it. It cannot go live until it goes on.')}</p> : b.state === 'vote' && p ? <><p className="b-v"><span><b>{num(p.yes)}</b> yes, <b>{num(p.no)}</b> no</span><span className="mono">{leftSay(p.ends - Date.now())}</span></p><Fill part={all ? p.yes / all : 0} /><p className="soft">{standing(b, min)}</p></>
      : b.state === 'won' ? <p>Holders said yes. It goes live in <span className="mono">{leftSay((b.at ?? Date.now()) - Date.now()).replace(' left', '')}</span>.</p> : b.state === 'lost' ? <p className="soft">{lostSay(b, min)}</p> : b.state === 'live' ? <p>{b.block !== null && <>Live since <Link className="link" href={`/c/${b.chain}/block/${b.block}`}>block {num(b.block)}</Link></>}</p> : b.state === 'try' ? <p className="soft">The vote has not started yet.</p> : <p className="soft">AI is writing it, and Fork checks it.</p>}
      <Link className={'btn' + (big ? ' big' : b.state === 'try' || b.state === 'live' ? '' : ' alt')} href={to} aria-label={`${DO[b.state]}: ${b.name}`}>{DO[b.state]}</Link></div></li>;
}
export const List = ({ l, d, big }: { l: Build[]; d: Builds; big?: boolean }) => <ul className="b-list">{l.map((b) => <Row key={b.slug + b.id} b={b} min={d.min.voters} big={big} />)}</ul>;
