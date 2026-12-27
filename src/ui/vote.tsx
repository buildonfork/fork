'use client';
import { useRef, useState } from 'react'; import Link from 'next/link';
import { BRAND, SLUG } from '@/lib/brand'; import { ago, loaded, me, num, timeOf, trouble, useLive, watch, type Chain, type Tx } from '@/lib/chains'; import { useHolder } from '@/lib/holder'; import { polls, vote, type Poll } from '@/lib/votes'; import { sfx } from '@/lib/sound';
import { SignIn } from './holder'; import { Fill, lead, leftSay, open } from './vote-parts'; import { NoChain, useChain } from './kit'; import { Odo, State, Warn, useTick } from './parts';

const COIN = '$' + BRAND.ticker;

export function VotePage({ slug = SLUG, n }: { slug?: string; n?: number }) {
  const x = useChain(slug); if (x === 'wait') return <div className="wrap page"><State kind="loading" title="loading the vote" text="One moment." /></div>; if (!x) return <NoChain slug={slug} />; return <Votes x={x} n={n} />;
}
function Votes({ x, n }: { x: Chain; n?: number }) {
  useLive(); useTick(1000); watch(x); const all = polls(x), p = n === undefined ? all[0] : all.find((q) => q.n === n);
  if (!p) return <div className="wrap page votep">{loaded(x) || trouble(x) ? <State top kind="empty" title={n === undefined ? 'No vote is open.' : `There is no vote ${n} on ${x.name}.`} text={`When a vote opens it stands here, and ${COIN} holders can take part from their browser.`} action={<Link className="btn" href={all.length ? '/vote' : `/c/${x.slug}`}>{all.length ? 'See the newest vote' : 'Open the chain'}</Link>} /> : <State kind="loading" title="reading the blocks" text="Your browser counts the votes from the blocks." />}</div>;
  return <One key={p.n} x={x} p={p} last={all[0] === p} others={all.filter((q) => q !== p)} />;
}
function One({ x, p, last, others }: { x: Chain; p: Poll; last: boolean; others: Poll[] }) {
  const h = useHolder(), t = Date.now(), on = last && open(p, t), sum = p.counts.reduce((a, b) => a + b, 0), top = lead(p), [want, setWant] = useState(-1), [busy, setBusy] = useState(-1), [done, setDone] = useState(0), [bad, setBad] = useState(''), sign = useRef<HTMLDivElement>(null);
  const cast = async (i: number) => { setWant(-1); setBusy(i); setBad(''); setDone(0); try { setDone(await vote(x, i)); sfx.lock(); } catch (e) { setBad((e as Error).message || 'That did not work. Try again.'); } finally { setBusy(-1); } };
  const press = (i: number) => { if (!on || busy >= 0 || i === p.mine) return; sfx.key(); if (h) void cast(i); else { setBad(''); setWant(i); requestAnimationFrame(() => sign.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); } };
  const mine = p.votes.filter((v) => v.from === me()).sort((a, b) => a.n - b.n || a.i - b.i).at(-1), inBlock = done || (p.mine >= 0 && mine ? mine.n : 0);
  return <div className="wrap page votep"><div className="pagehead"><h1>{p.question}</h1><p className="lead">{on ? <>One wallet, one vote. At least 10,000 {COIN}. You can move your vote until the end.</> : top.length === 1 ? <>This vote is over. <b>{p.choices[top[0]]}</b> won with {num(p.counts[top[0]])} of {num(sum)} {sum === 1 ? 'vote' : 'votes'}.</> : top.length ? <>This vote is over. It ended in a tie: {top.map((i) => p.choices[i]).join(' and ')}.</> : 'This vote is over. Nobody voted.'}</p>
      <p className="v-meta"><span><b><Odo value={num(p.voters)} /></b> {p.voters === 1 ? 'voter' : 'voters'}</span><span className="mono">{on ? leftSay(p.ends - t) : p.ends <= t ? `ended ${ago(p.ends)}` : 'closed by a newer vote'}</span><Link className="link" href={`/c/${x.slug}/block/${p.opened}`}>Opened in block {num(p.opened)}</Link></p></div>
    <ul className="choices">{p.choices.map((c, i) => { const own = p.mine === i, body = <><span className="ch-t"><b>{c}</b>{busy === i ? <span className="tag">Writing it into a block</span> : own ? <span className="mark">Your vote</span> : want === i ? <span className="tag">Sign in below</span> : on ? <span className="ch-go">{p.mine >= 0 ? 'Move my vote here' : 'Vote for this'}</span> : top.length === 1 && top[0] === i ? <span className="tag">Won</span> : null}</span><span className="ch-n mono"><Odo value={num(p.counts[i])} /></span><Fill part={sum ? p.counts[i] / sum : 0} /></>; return <li key={i} data-want={want === i || undefined}>{on ? <button type="button" aria-pressed={own} disabled={busy >= 0} aria-label={`${c}, ${p.counts[i]} ${p.counts[i] === 1 ? 'vote' : 'votes'}`} onClick={() => press(i)}>{body}</button> : <div>{body}</div>}</li>; })}</ul>
    <div className="v-say" role="status">{bad ? <p className="v-bad"><Warn />{bad}</p> : inBlock ? <p key={inBlock} className="enter">Your vote is in <Link className="link" href={`/c/${x.slug}/block/${inBlock}`}>block {num(inBlock)}</Link>.</p> : null}</div>
    {on && !h && <div className="v-sign" ref={sign}>{want >= 0 && <p className="lead enter">You picked {p.choices[want]}. Sign in and it goes into the next block.</p>}<SignIn why="vote" onDone={() => { if (want >= 0) void cast(want); }} /></div>}
    <Written x={x} p={p} />
    {others.length > 0 && <section className="v-old"><h2>Other votes</h2><ul>{others.map((q) => { const w = lead(q); return <li key={q.n}><Link href={`/c/${x.slug}/votes/${q.n}`}><b>{q.question}</b><span className="soft">{w.length ? `${w.map((i) => q.choices[i]).join(' and ')}, ${num(q.counts[w[0]])} of ${num(q.counts.reduce((a, b) => a + b, 0))}` : 'nobody voted'}</span></Link></li>; })}</ul></section>}
  </div>;
}
/** every vote, the way it stands in the blocks */
function Written({ x, p }: { x: Chain; p: Poll }) {
  const [k, setK] = useState(20), rows = [...p.votes].sort((a, b) => b.n - a.n || b.i - a.i), seen = new Set<string>(), old = new Set<Tx>(); for (const v of rows) { const tag = String(v.data.tag); if (seen.has(tag)) old.add(v); seen.add(tag); }
  return <section className="written"><div className="wr-h"><h2>Written in the blocks</h2><p className="soft">The block shows the vote. Fork checks that the wallet behind it holds {COIN}, and never shows the wallet.</p></div>
    {rows.length ? <><ol>{rows.slice(0, k).map((v) => <li key={v.id} className="wr" data-old={old.has(v) || undefined}><Link href={`/c/${x.slug}/tx/${v.id}`}><span className="mono wr-n">{num(v.n)}</span><span className="wr-w">{v.who === 'you' ? <span className="mark">you</span> : v.who}</span><span className="wr-c">{p.choices[Number(v.data.choice)] ?? ''}{old.has(v) && ', moved later'}</span><span className="soft wr-t">{ago(timeOf(x, v.n))}</span></Link></li>)}</ol>{rows.length > k && <button className="btn alt" onClick={() => setK(k + 50)}>Show more</button>}</> : <p className="soft wr-0">No votes yet. The first one will stand here.</p>}</section>;
}
