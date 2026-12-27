'use client';
import './me.css'; import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'; import { createPortal } from 'react-dom'; import Link from 'next/link';
import { Check, X, useMounted } from '@/ui/parts'; import { cut, me as mine, myKey, num, usedToday, type Chain } from '@/lib/chains'; import { useFuel } from '@/lib/fuel'; import { sfx } from '@/lib/sound'; import { useActs, useHeight } from './hooks';
import { MARKS, NAME_MAX, badgesOf, bestOf, claimName, nameOn, nearby, openBadges, whyNot, type Got } from './badges'; import type { Me } from './types';

/** the name you used last, on any chain. Only a suggestion for the next chain, the real name is in the block */
const LAST = 'fork.me.last', lastName = () => { try { return localStorage.getItem(LAST) ?? ''; } catch { return ''; } };
/** you on one chain. The name and the badges are read out of the blocks */
export function useMe(x: Chain): Me {
  const v = useActs(), on = useMounted(), address = on && v >= 0 ? mine() : '', name = address ? (nameOn(x)?.name ?? null) : null;
  return useMemo(() => ({ name, label: name ?? 'you', address, get badges() { return address ? badgesOf(x, address) : []; }, claim: async (n) => { try { await claimName(x, n); try { localStorage.setItem(LAST, n); } catch { /* storage is off */ } return ''; } catch (e) { return (e as Error).message; } } }), [x, name, address]);
}

/** a badge as a small mark. Alone it has the color of the text around it, on a plate it is cut into metal */
export function Mark({ id, title, plate, mine, off }: { id: string; title?: string; plate?: boolean; mine?: boolean; off?: boolean }) { return <span className="bm" data-plate={plate || undefined} data-mine={mine || undefined} data-off={off || undefined} title={title} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}><svg viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd"><path d={MARKS[id]} /></svg></span>; }
/** a name inside an app. Yours has the bright mark, everywhere. Next to it the rarest badge this person has on this chain. badge={false} where there is no room for it */
export function NameTag({ x, who: w, from, mine, me, badge = true }: { x: Chain; who: string; /** the address, for the badge */ from?: string; mine: boolean; me: Me; badge?: boolean }) { const on = useMounted(), b = badge && on && (mine || from) ? bestOf(x, mine ? me.address : from!) : undefined; return <span className="ntag"><span className={mine ? 'mark' : undefined}>{mine ? me.label : w}</span>{b && <Mark id={b.id} title={b.name} />}</span>; }

/** a small window above everything, also above an app in full screen. The page below stands still */
type SheetProps = { title: string; onClose: () => void; children: ReactNode; wide?: boolean };
export function Sheet(p: SheetProps) { return useMounted() ? <Window {...p} /> : null; }
function Window({ title, onClose, children, wide }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(); useLayoutEffect(() => { const d = ref.current!; d.showModal(); d.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }); return () => d.close(); }, []);
  return createPortal(<dialog ref={ref} className="sheet" data-wide={wide || undefined} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); onClose(); } }} onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}><div><header><h3 id={id}>{title}</h3><button className="icon" onClick={onClose} aria-label="Close"><X /></button></header>{children}</div></dialog>, document.body);
}

/** where you pick your name on this chain. Sits in the bar on top of every star app */
export function YourName({ x, me }: { x: Chain; me: Me }) {
  const on = useMounted(), [open, setOpen] = useState(false), b = on && me.name ? bestOf(x, me.address) : undefined;
  return <><button className="yn" data-on={me.name ? true : undefined} data-long={(me.name?.length ?? 0) > 8 || undefined} data-wait={!on || undefined} aria-haspopup="dialog" aria-label={me.name ? `You are ${me.name} on ${x.name}. Your badges` : undefined} onClick={() => setOpen(true)}>{me.name ? <><span className="mark">{me.name}</span>{b && <Mark id={b.id} mine />}</> : 'Pick a name'}</button>{open && <NameSheet x={x} me={me} onClose={() => setOpen(false)} />}</>;
}
/** pick a name, and see what you have on this chain */
export function NameSheet({ x, me, onClose }: { x: Chain; me: Me; onClose: () => void }) {
  const h = useHeight(x), v0 = useActs(), have = useMemo(() => nameOn(x), [x, v0]), of = x.free, free = Math.max(0, of - usedToday(x)), left = free + (useFuel(x)?.actions ?? 0), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [v, setV] = useState(() => { const l = lastName(); return l && !whyNot(x, l) ? l : ''; }), [all, setAll] = useState(false), [fresh, setFresh] = useState(false), id = useId(), field = useRef<HTMLInputElement>(null); // eslint-disable-line react-hooks/exhaustive-deps
  const no = v && !have ? whyNot(x, v) : null, other = no ? nearby(x, v) : null, landed = !!have && h >= have.n, going = busy && !have, got = me.badges as Got[], open = openBadges(x, me.address), few = open.slice(0, all ? 99 : 3);
  useEffect(() => { if (!have && matchMedia('(pointer: fine)').matches) { field.current?.focus({ preventScroll: true }); field.current?.select(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the key is made the first time somebody opens this, so its address can be shown
  useEffect(() => { void myKey().catch((e: Error) => setSaid(e.message)); }, []);
  const take = async () => { if (!v || no || busy || left <= 0) return; setBusy(true); setSaid(''); const e = await me.claim(v); setBusy(false); setSaid(e); if (!e) { setFresh(true); sfx.lock(); } };
  return <Sheet title={have ? `You on ${x.name}` : `Your name on ${x.name}`} onClose={onClose}>
    <form className="nplate" data-have={have ? true : undefined} data-fresh={fresh || undefined} onSubmit={(e) => { e.preventDefault(); void take(); }}>
      {have ? <p className="nname mono" style={{ '--n': have.name.length } as React.CSSProperties}>{have.name}</p> : <><label className="sr" htmlFor={id}>Your name</label><input ref={field} id={id} className="nname mono" style={{ '--n': Math.max(8, v.length) } as React.CSSProperties} placeholder="yourname" maxLength={NAME_MAX} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" value={v} aria-describedby={id + 's'} aria-invalid={!!no} onChange={(e) => { setV(e.target.value.toLowerCase()); setSaid(''); sfx.key(); }} /></>}
      <p className="nkey mono"><span>{me.address ? `key ${cut(me.address, 6)}` : 'key'}</span>{!have && <span aria-hidden>{v.length} of {NAME_MAX}</span>}</p>
    </form>
    <div className="nsay" id={id + 's'} role="status">{have ? landed ? <span><Check />In <Link className="link" href={`/c/${x.slug}/block/${have.n}`}>block {num(have.n)}</Link>. It shows in every app here.</span> : <span>Goes into block {num(have.n)}.</span> : going ? <span>Signed and sent. It goes into the next block.</span> : said ? <span>{said}</span> : left === 0 ? <span>No free actions left today. They come back at midnight UTC.{x.gas && <> <Link className="link" href="/fuel">Get fuel</Link></>}</span> : no ? <span>{no}{other && <> <button type="button" className="link" onClick={() => setV(other)}>{other}</button> is free.</>}</span> : v ? <span><Check />{v} is free.</span> : <span>It shows in every app on this chain.</span>}</div>
    {!have && <div className="ntake"><button className="btn" disabled={!v || !!no || left === 0 || busy} onClick={() => void take()}>{v && !no ? `Take ${v}` : 'Take this name'}</button><p className="soft">One name for each person, and it stays. {free > 0 || !left ? `It uses 1 of your ${of} free actions today.` : 'It uses 1 action of your fuel.'} The key is made in this browser and can’t be copied out of it. It isn’t a wallet.</p></div>}
    <div className="nbadges"><div className="h"><h4>Badges</h4><span className="soft">{got.length ? `${got.length} of ${got.length + open.length}` : 'none yet'}</span></div>
      {got.length > 0 && <ul>{got.map((b) => <li key={b.id}><Mark id={b.id} plate mine /><div><b>{b.name}</b><p>{b.why}</p></div>{b.n > 0 && <Link className="link mono" href={`/c/${x.slug}/block/${b.n}`} aria-label={`Block ${num(b.n)}`}>{num(b.n)}</Link>}</li>)}</ul>}
      {few.length > 0 && <><p className="soft nnext">{got.length ? 'Next' : 'You can get these'}</p><ul>{few.map((b) => <li key={b.id} data-off><Mark id={b.id} plate off /><div><b>{b.name}</b><p>{b.why}</p></div></li>)}</ul></>}
      {open.length > 3 && <button className="link nmore" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${open.length}`}</button>}
      <p className="soft nfoot">The rarest one goes next to your name. Badges come out of the blocks. They have no value and can’t be sold. <Link className="link" href="/me">All your things</Link></p></div>
  </Sheet>;
}
