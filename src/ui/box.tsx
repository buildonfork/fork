'use client';
import './box.css'; import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Rail, Warn } from './parts'; import { fileOf } from '@/lib/chains'; import { report } from '@/lib/builds'; import { oldKey } from '@/lib/key'; import { fromHex, toHex, unb58, type Card } from '@/lib/wire'; import { cleanName, cleanNames, hideKey, ideaBy, openBox, refuse, type Answer, type Box } from '@/lib/box';
/** An app of a chain in a locked box, with our bar above it. The same for a live app and for a test chain. */
export type BoxProps = {
  a: { /** app id, 64 hex */ id: string; slug: string; name: string; by: string; /** fingerprint of page.html */ page: string }; card: Card | null;
  /** null while it is on its way */ state: Uint8Array | null; block: number; /** ms of the newest block */ time: number; /** short name */ you: string; /** the visitor's own key in hex, '' = none. Never goes into the frame */ me: string; names: Record<string, string>;
  /** does the action, gives back its block or throws a plain sentence */ act: (data: Uint8Array) => Promise<number>;
  /** a live chain. left: free actions today, null while the blocks are not all here yet. fuel: actions paid with fuel */ live?: { chain: string; left: number | null; free: number; fuel: number; paused?: boolean };
  /** a test chain */ test?: { player: number; players: number; as: (i: number) => void; nextDay: () => Promise<unknown>; /** why it ended, '' while it runs */ over?: string };
};
const KEEP = 'fork-box-yes', yeses = (): string[] => { try { const l = JSON.parse(localStorage.getItem(KEEP) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }, memory = new Set<string>();
const said = (id: string) => memory.has(id) || yeses().includes(id), say = (id: string) => { memory.add(id); try { localStorage.setItem(KEEP, JSON.stringify([...new Set([...yeses(), id])].slice(-200))); } catch { /* no storage: asked again next time */ } };
/** page.html, compared with its fingerprint */
function usePage(print: string, run: number) { const [p, set] = useState<{ print: string; text?: string; bad?: string }>({ print: '' }); useEffect(() => { let on = true; set({ print }); fileOf(print).then((b) => { const text = new TextDecoder().decode(b), bad = refuse(text); if (on) set(bad ? { print, bad } : { print, text }); }, (e: Error) => { if (on) set({ print, bad: e.message }); }); return () => { on = false; }; }, [print, run]); return p.print === print ? p : { print }; }
type Ask = { kind: 'first' | 'fuel'; answer: (yes: boolean) => void };
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);

export function AppBox(p: BoxProps) {
  const { a, card, state, block, time, live, test } = p, [run, setRun] = useState(0), page = usePage(a.page, run), at = useRef<HTMLDivElement>(null), bar = useRef<HTMLButtonElement>(null), box = useRef<Box | null>(null), now = useRef(p); now.current = p;
  const [up, setUp] = useState(false), [shut, setShut] = useState(''), [ask, setAsk] = useState<Ask | null>(null), [foot, setFoot] = useState(''), [tell, setTell] = useState(false), quiet = useRef(0), asking = useRef<Ask | null>(null);
  // the key of this browser is read from storage. Until that is over the page gets nothing, or it could see the key once in the open
  const [known, setKnown] = useState<string | null>(null); useEffect(() => { let on = true; void oldKey().catch(() => null).then((k) => { if (on) setKnown(k ? toHex(unb58(k) ?? new Uint8Array(0)) : ''); }); return () => { on = false; }; }, []);
  const own = test ? p.me : p.me || known, names = useMemo(() => (own === null ? {} : cleanNames(p.names, own)), [p.names, own]), left = test ? 40 : (live?.left ?? null);
  const settle = useCallback((yes: boolean) => { const q = asking.current; asking.current = null; setAsk(null); /* the press on our own button is not a press in the app */ if (q && !yes) quiet.current = Date.now() + 5000; q?.answer(yes); }, []);
  const act = useCallback(async (data: Uint8Array): Promise<Answer> => {
    const no = (t: string): Answer => { setFoot(t); return { ok: false, say: t, block: 0 }; }, key = () => now.current.a.id, yes = (kind: Ask['kind']) => new Promise<boolean>((answer) => { asking.current?.answer(false); setAsk((asking.current = { kind, answer })); });
    if (!now.current.test) {
      if (Date.now() < quiet.current) return no('You said no. Press again in a moment.');
      for (let asked = ''; ; ) {
        const l = now.current.live; if (!l || l.left === null) return no('The blocks are still on their way. Try again in a moment.'); if (l.paused) return no('This app is paused.');
        const kind = l.left > 0 ? (said(key()) ? '' : 'first') : 'fuel'; if (kind === 'fuel' && l.fuel < 1) return no('No free actions left. They come back at midnight UTC.');
        // the free ones can run out while the question is on the screen. Then it is another question
        if (!kind || kind === asked) break; if (!(await yes(kind))) return no('You said no. Nothing was written.'); say(key()); asked = kind;
      }
    }
    setFoot(now.current.test ? '' : 'Signed and sent. It goes into the next block.');
    try { const n = await now.current.act(data), w = now.current.card?.says, k = String(data[0]), t = w && Object.hasOwn(w, k) ? w[k] : ''; setFoot(`You ${t || 'did something'}, block ${n.toLocaleString('en-US')}`); return { ok: true, say: t, block: n }; } catch (e) { return no((e as Error).message); }
  }, []);
  const text = page.text, show = !!text && !shut;
  useLayoutEffect(() => {
    if (!show || !at.current) return; setUp(false); setFoot('');
    const b = openBox(at.current, text, `${a.name}, an app written by AI`, { ready: () => setUp(true), act, closed: (why) => { setShut(why); setUp(false); }, out: () => bar.current?.focus() }); box.current = b;
    return () => { box.current = null; b.close(); settle(false); };
  }, [show, text, a.name, act, settle, run]);
  useEffect(() => { if (up && state && own !== null && left !== null) box.current?.send({ state: hideKey(state, own ? fromHex(own) : null), block, time, you: cleanName(p.you) || 'you', names, left, test: !!test, ...(card?.sides && { sides: card.sides }), ...(card?.colors && { colors: card.colors }) }); }, [up, state, block, time, p.you, names, left, own, test, card]);
  // nothing in the frame can be pressed or take the keys while one of our windows is open
  const busy = !!ask || tell; useEffect(() => { box.current?.sleep(busy); }, [busy, up]);
  const again = () => { setShut(''); setRun((n) => n + 1); }, h = card?.height, tall = (n: number | undefined) => Math.min(1000, Math.max(240, Number(n) || 560)), why = shut || page.bad || test?.over || '';
  return <section className="abox" aria-label={a.name} style={{ '--bh': tall(h?.phone) + 'px', '--bw': tall(h?.wide) + 'px' } as React.CSSProperties}>
    <header className="abox-top">
      <div className="abox-row"><b>{a.name}</b><span className="abox-ai">Written by AI</span><span className="sp" /><button className="link" ref={bar} onClick={() => setTell(true)}>Report</button>{show && <button className="link" onClick={() => setShut('You stopped this app.')}>Stop</button>}</div>
      <p><span className="abox-by">{ideaBy(a.by)}. </span>Fork apps never ask for your wallet words.</p>
    </header>
    {test && <div className="abox-row abox-test"><span className="mono">A test. You can be three people. Nothing is saved.</span><span className="sp" /><Rail label="Which test person you are" value={String(test.player)} onChange={(v) => test.as(Number(v))} options={Array.from({ length: test.players }, (_, i) => ({ v: String(i), t: i === test.player ? `You are player ${i + 1}` : i + 1 }))} /><Skip go={test.nextDay} no={setFoot} /></div>}
    <div className="abox-win">{!why && <div className="abox-at" ref={at} />}{why ? <div className="abox-say" role="alert"><Warn /><h3>{why}</h3>{!test?.over && <button className="btn alt sm" onClick={again}>Start it again</button>}</div> : !(up && state && own !== null && left !== null) && <div className="abox-say" role="status"><p className="soft">Opening {a.name} …</p></div>}</div>
    <footer className="abox-foot"><span role="status">{foot || (test ? 'A block right after every action.' : live?.paused ? 'This app is paused.' : 'Every action is written into the next block.')}</span>{live && live.left !== null && <span className="mono">{live.left} of {live.free} free{live.fuel > 0 ? `, ${live.fuel.toLocaleString('en-US')} fuel` : ' today'}</span>}</footer>
    {ask && live && <Sure kind={ask.kind} name={a.name} live={live} done={settle} />}{tell && <Report slug={a.slug} name={a.name} onClose={() => setTell(false)} />}
  </section>;
}
function Skip({ go, no }: { go: () => Promise<unknown>; no: (t: string) => void }) { const [on, set] = useState(false); return <button className="btn alt sm" disabled={on} onClick={() => { set(true); go().catch((e: Error) => no(e.message)).finally(() => set(false)); }}>Skip to tomorrow</button>; }
/** our own question. The yes button sleeps for a moment, so a quick second press meant for the app can not answer it */
function Sure({ kind, name, live, done }: { kind: Ask['kind']; name: string; live: NonNullable<BoxProps['live']>; done: (yes: boolean) => void }) {
  const [awake, wake] = useState(false); useEffect(() => { const t = setTimeout(() => wake(true), 700); return () => clearTimeout(t); }, []);
  return <Dialog title={kind === 'fuel' ? 'Use fuel for this action?' : `Your first action in ${name}`} onClose={() => done(false)}><div className="abox-ask"><p>This writes one action into the {live.chain} chain, for everybody to see. It cannot be taken back. {kind === 'fuel' ? `Your free actions for today are used up, so it uses fuel for 1 action. You have fuel for ${live.fuel.toLocaleString('en-US')}.` : `It uses 1 of your ${live.free} free actions today.`} It moves no coins.</p><div><button className="btn alt" data-first onClick={() => done(false)}>No</button><button className="btn" disabled={!awake} onClick={() => done(true)}>{kind === 'fuel' ? 'Use fuel' : 'Write it'}</button></div></div></Dialog>;
}
function Report({ slug, name, onClose }: { slug: string; name: string; onClose: () => void }) {
  const [t, set] = useState(''), [s, setS] = useState<'' | 'wait' | 'done'>(''), [no, setNo] = useState(''), n = [...t].length;
  const go = () => { setS('wait'); setNo(''); report(slug, t).then(() => setS('done'), (e: Error) => { setS(''); setNo(e.message); }); };
  return <Dialog title={`Report ${name}`} onClose={onClose}>{s === 'done' ? <div className="abox-ask"><p>Thank you. Fork can pause an app.</p><div><button className="btn" onClick={onClose}>Close</button></div></div> : <div className="abox-ask"><label htmlFor="abox-why">What is wrong with this app?</label><textarea id="abox-why" className="field" data-first rows={4} value={t} onChange={(e) => set(e.target.value)} /><p className="tiny soft" role="status">{no || `${n} of 280 letters`}</p><div><button className="btn" disabled={!t.trim() || n > 280 || s === 'wait'} onClick={go}>Send to Fork</button></div></div>}</Dialog>;
}
