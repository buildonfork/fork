'use client';
import './build.css'; import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'; import Link from 'next/link'; import { useRouter } from 'next/navigation';
import { BRAND } from '@/lib/brand'; import { ago } from '@/lib/chains'; import { sfx } from '@/lib/sound'; import { myIdeas, sendIdea, type Idea } from '@/lib/builds'; import { Warn, useMounted } from '../parts'; import { Quote } from './parts';
export const QUESTION = 'What should this chain do next?', MOST = 280;
/** a sentence that was begun on another page. It never stands in an address */
const KEEP = 'fork-idea', keep = (t: string) => { try { if (t) sessionStorage.setItem(KEEP, t); else sessionStorage.removeItem(KEEP); } catch { /* storage is off */ } }, kept = () => { try { return sessionStorage.getItem(KEEP) ?? ''; } catch { return ''; } };
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|fun|app|dev|gg|me|sh|co|ai)\b/i;

/** the big field on /build. Draw it inside a component that uses useBuilds(): then the answer of Fork shows up here */
export function Ask() {
  const on = useMounted(), [t, setT] = useState(''), [by, setBy] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), [again, setAgain] = useState(false), field = useRef<HTMLTextAreaElement>(null), got = useRef<HTMLDivElement>(null), n = [...t.trim()].length, mine = on ? myIdeas() : [], last = mine[0], open = !last || again;
  useEffect(() => { const k = kept(); if (!k) return; keep(''); setT(k); setAgain(true); setTimeout(() => { const e = field.current; e?.focus({ preventScroll: true }); e?.setSelectionRange(k.length, k.length); }, 60); }, []);
  // the field is as high as the text in it
  useEffect(() => { const e = field.current; if (!e) return; const f = () => { e.style.height = 'auto'; e.style.height = e.scrollHeight + 'px'; }; f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, [t, open]);
  const send = async () => {
    if (busy) return; const text = t.trim().replace(/\s+/g, ' '), who = by.trim().replace(/^@/, '');
    const no = n < 1 ? 'Write one sentence first.' : n > MOST ? `That is ${n - MOST} ${n - MOST === 1 ? 'letter' : 'letters'} too long.` : LINK.test(text) ? 'Links are not allowed in an idea. Say it in words.' : who && !/^[A-Za-z0-9_]{1,15}$/.test(who) ? 'An X name has at most 15 letters, digits or underscores.' : ''; if (no) { setBad(no); if (n < 1) field.current?.focus(); return; }
    setBusy(true); setBad(''); try { await sendIdea(text, who); sfx.lock(); setT(''); setAgain(false); requestAnimationFrame(() => got.current?.focus({ preventScroll: true })); } catch (e) { setBad((e as Error).message || 'That did not work. Try again.'); } finally { setBusy(false); }
  };
  if (!open) return <Got i={last} more={mine.slice(1)} box={got} onAgain={() => { setAgain(true); requestAnimationFrame(() => field.current?.focus()); }} />;
  return <form className="b-ask" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
    <div className="b-paper" data-over={n > MOST || undefined}><textarea ref={field} id="idea" rows={2} aria-labelledby="ask" aria-describedby="ask-how" aria-invalid={!!bad || undefined} placeholder="A garden where every holder plants one tree" value={t} readOnly={busy} onChange={(e) => { setT(e.target.value); setBad(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
      <div className="b-bar"><label className="b-x"><span aria-hidden>@</span><span className="sr">Your name on X, if you want</span><input value={by} readOnly={busy} maxLength={16} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="your X name, if you want" onChange={(e) => { setBy(e.target.value.replace(/^@/, '')); setBad(''); }} /></label><span className="mono b-n"><b>{n}</b> of {MOST}</span><button className="btn big" disabled={busy}>{busy ? 'Sending' : 'Send the idea'}</button></div></div>
    <p className="soft" id="ask-how">{BRAND.name} picks the first ideas by hand. Nobody sees yours before {BRAND.name} has looked at it.{last && <> <button type="button" className="link" onClick={() => setAgain(false)}>Back to the one you sent</button></>}</p>{bad && <p className="b-bad" role="alert"><Warn />{bad}</p>}
  </form>;
}
const SAID: Record<Idea['state'], [string, string]> = {
  new: [`${BRAND.name} has it.`, `Nobody else sees it until ${BRAND.name} has looked at it. Come back in this browser, and this page tells you what happened.`],
  open: ['It is on the list.', `${BRAND.name} looked at it. Now everybody can read it, further down on this page.`],
  building: ['It is being built.', 'AI is writing the app. When it is ready, everybody can try it here.'],
  no: ['Not this one.', `${BRAND.name} looked at it and did not take it. You can send another one.`] };
/** your own idea stays on the page. It is yours, so it stands on moonlight */
function Got({ i, more, box, onAgain }: { i: Idea; more: Idea[]; box: RefObject<HTMLDivElement | null>; onAgain: () => void }) {
  const [h, t] = SAID[i.state] ?? SAID.new;
  return <div className="b-got" ref={box} tabIndex={-1} role="status"><div className="b-mine"><p className="b-has">{h}</p><Quote>{i.text}</Quote><p className="b-from">{i.by ? `@${i.by}, ` : ''}sent {ago(i.at)}</p></div><p className="lead">{t}</p><div className="row">{i.app && <Link className="btn big" href={`/build/${i.app}`}>See the app</Link>}<button type="button" className={'btn big' + (i.app ? ' alt' : '')} onClick={onAgain}>Send another idea</button></div>
    {more.length > 0 && <ul className="b-more">{more.slice(0, 5).map((q) => <li key={q.id}><Quote>{q.text}</Quote><span className="soft">{q.state === 'new' ? `${BRAND.name} has it` : q.state === 'open' ? 'On the list' : q.state === 'building' ? 'Being built' : 'Not taken'}</span></li>)}</ul>}</div>;
}
/** one line on other pages. What is typed here goes on on /build */
export function AskLine({ id, title = QUESTION, children, after }: { id: string; title?: string; children?: ReactNode; /** under the field */ after?: ReactNode }) {
  const [t, setT] = useState(''), router = useRouter();
  return <form className="b-line" onSubmit={(e) => { e.preventDefault(); keep(t.trim().slice(0, 600)); router.push('/build'); }}><h2><label htmlFor={id}>{title}</label></h2>{children}<div className="b-lf"><input id={id} value={t} autoComplete="off" maxLength={600} placeholder="Everybody plants one tree" onChange={(e) => setT(e.target.value)} /><button className="btn big">Go on</button></div>{after}</form>;
}
