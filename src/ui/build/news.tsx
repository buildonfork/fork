'use client';
import './build.css'; import Link from 'next/link';
import { useBuilds, type Build } from '@/lib/builds'; import { useTick } from '../parts'; import { leftSay } from '../vote-parts'; import { AskLine } from './ask'; import { hrefOf } from './parts';
const FIRST: Build['state'][] = ['vote', 'won', 'try', 'live'];
/** the question of /build as one line, with the one app that matters most right now under it */
export function AskHere({ id }: { id: string }) {
  useTick(10e3); const d = useBuilds(), b = FIRST.map((s) => d.apps.filter((a) => a.state === s && a.page && !a.paused).at(-1)).find(Boolean);
  return <AskLine id={id} after={b && <p className="b-hot"><Link className="link" href={hrefOf(b)}>{b.state === 'vote' ? `Holders are voting on ${b.name}` : b.state === 'won' ? `${b.name} goes live next` : b.state === 'try' ? `Try ${b.name}` : `Play ${b.name}`}</Link>{b.state === 'vote' && b.poll && <span className="mono soft">{leftSay(b.poll.ends - Date.now())}</span>}</p>}><p className="lead">Type one sentence. If Fork picks it, AI writes the app. If holders vote yes, it goes live on this chain.</p></AskLine>;
}
