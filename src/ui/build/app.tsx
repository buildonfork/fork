'use client';
import './build.css'; import { useEffect, useMemo, useState } from 'react'; import Link from 'next/link';
import { BRAND } from '@/lib/brand'; import { useBuild, useBuilds, type Build } from '@/lib/builds'; import { openTry, type Try } from '@/lib/try'; import { CHAIN_URL } from '@/lib/config';
import { Unreachable } from '../kit'; import { AppBox } from '../box'; import { Copy, Engraving, State } from '../parts'; import { Ballot } from './ballot'; import { Name, Quote, Story } from './parts'; import { Seal } from './seal'; import { AppShareButton } from './share';
export function BuildAppPage({ slug }: { slug: string }) {
  const d = useBuilds(), b = useBuild(slug);
  if (!b) return <div className="wrap page">{d.net === 'wait' ? <Engraving text="loading the app" /> : d.net === 'off' ? <Unreachable top /> : <State top kind="empty" title="There is no app with this name." text="It may have had another name. All of them stand on one page." action={<Link className="btn" href="/build">See all apps</Link>} />}</div>;
  return <One key={b.id || b.slug} b={b} min={d.min.voters} />;
}
function One({ b, min }: { b: Build; min: number }) {
  const ready = b.state !== 'building' && !!b.id && !!b.page;
  return <div className="wrap page b-app"><nav className="crumb" aria-label="Where you are"><Link className="link" href="/build">build</Link><span aria-hidden>/</span><span>{b.name}</span></nav>
    {ready ? <><header className="b-h"><h1>{b.name}</h1><p className="lead">{b.about}</p></header><Test b={b} /></> : <section className="b-wait"><Seal id={b.id || b.slug} /><div><h1>{b.name}</h1><p className="lead">{b.id ? 'This one has no page of its own.' : `AI is writing it now. When ${BRAND.name} has checked it, you can play with it right here.`}</p></div></section>}
    <div className="b-two">{b.state !== 'building' ? <Ballot b={b} min={min} /> : <section className="b-vote"><h2>First it has to be built.</h2><p className="lead">Then anybody can try it, and holders vote on it.</p></section>}
      <section className="b-idea"><h2>The idea</h2><blockquote><Quote>{b.idea}</Quote></blockquote><p className="soft">From <Name by={b.by} /></p><AppShareButton b={b} /></section></div>
    <section className="b-part"><div className="hang"><h2>Its story so far</h2></div><Story b={b} /></section>
    <div className="b-part b-two">{b.rules.length > 0 && <section><h2>The rules</h2><ol className="b-rules">{b.rules.map((r) => <li key={r}>{r}</li>)}</ol></section>}{b.id && <Files b={b} />}</div></div>;
}
const STEP = 'Starting a small chain in your browser';
/** the app on a chain that only exists in this tab */
function Test({ b }: { b: Build }) {
  const [t, setT] = useState<Try | null>(null), [step, setStep] = useState(STEP), [bad, setBad] = useState(''), [turn, setTurn] = useState(0), [, draw] = useState(0);
  useEffect(() => { let gone = false, q: Try | null = null, off = () => {}; setT(null); setBad(''); setStep(STEP); openTry(b, (s) => { if (!gone) setStep(s); }).then((r) => { if (gone) return r.close(); q = r; off = r.on(() => draw((n) => n + 1)); setT(r); }, (e: Error) => { if (!gone) setBad(e.message); }); return () => { gone = true; off(); q?.close(); }; }, [b.id, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = bad || t?.over || '', names = useMemo(() => Object.fromEntries((t?.keys ?? []).map((k, i) => [k, t!.names[i]])), [t]);
  if (over) return <State dark kind="error" title="The test stopped." text={over} action={<button className="btn" onClick={() => setTurn((n) => n + 1)}>Start it again</button>} />;
  if (!t) return <div className="b-load" role="status"><Seal id={b.id} /><p>{step}</p></div>;
  return <AppBox a={{ id: b.id, slug: b.slug, name: b.name, by: b.by, page: b.page! }} card={t.card} state={t.state} block={t.block} time={t.time} you={t.names[t.player]} me={t.keys[t.player]} names={names} act={(q) => t.act(q)} test={{ player: t.player, players: t.players, as: (i) => t.as(i), nextDay: () => t.nextDay(), over: t.over }} />;
}
const SHOWN = [['source', 'Source text'], ['program', 'Program'], ['page', 'Page'], ['card', 'Card']] as const;
/** every file by its fingerprint. What they get from the server can be compared with it by anybody */
export function Files({ b }: { b: Pick<Build, 'source' | 'program' | 'page' | 'card' | 'id'> }) {
  return <section className="b-files"><h2>The files</h2><details><summary>For people who read code</summary><p className="soft">The name of a file is its SHA-256 fingerprint. If one letter in a file changes, it is a different app, and a yes for the old one does not count for it.</p><dl>{SHOWN.map(([k, t]) => { const f = b[k]; return f ? <div key={k}><dt>{t}</dt><dd><a className="link mono" href={`${CHAIN_URL}/file/${f}`} download={`${k}-${f.slice(0, 8)}`}>{f.slice(0, 10)}…{f.slice(-10)}</a><Copy text={f} label="Copy" /></dd></div> : null; })}</dl></details></section>;
}
