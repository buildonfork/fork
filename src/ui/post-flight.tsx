'use client';
import './post-flight.css'; import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'; import { createPortal } from 'react-dom';
import type { Post } from '@/lib/this';
/** A post is pressed into block 1. The post hangs in the air as long as hash is '', and only when the real hash is there does the press close.
 *  One clock (Web Animations), only transform, opacity and clip-path, so a phone draws it without the main thread. Any click, key or scroll goes to the end. */

const KEY = 'fork.flight.';
/** true once per session for a chain, so nobody sees it twice */
export const firstTime = (slug: string): boolean => { try { return !sessionStorage.getItem(KEY + slug); } catch { return false; } };
export const flown = (slug: string) => { try { sessionStorage.setItem(KEY + slug, '1'); } catch { /* storage is off */ } };

const RULES = 26, REST = 0.075, HEAVY = 'cubic-bezier(.6,0,.12,1)', LAND = 'cubic-bezier(.5,0,.2,1)';
type Item = { kind: 'rule' | 'text' | 'pic' | 'head' | 'foot'; i: number; y: number; h: number };
type Shape = { W: number; H: number; FACE: number; LID: number; BASE: number; pad: number; size: number; lh: number; lines: number; more: boolean; items: Item[]; pitch: number; zoom: number };
const day = (ms: number) => (ms ? new Date(ms).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const smooth = (x: number) => x * x * x * (x * (6 * x - 15) + 10);

function shapeOf(post: Post | null, vw: number, vh: number): Shape {
  const W = Math.min(780, vw - 36, Math.max(420, vh * 0.9)), slim = W < 440, FACE = Math.round(slim ? W * 0.37 : W * 0.262), LID = slim ? 12 : 17, BASE = slim ? 42 : 58, pad = slim ? 20 : 44, n = post?.text.length ?? 0, size = Math.round((n <= 50 ? 54 : n <= 110 ? 42 : n <= 200 ? 32 : 25) * (slim ? 0.58 + Math.min(0.14, n / 1500) : W / 780)), lh = Math.round(size * 1.3); let lines = 0;
  if (post) { const e = document.createElement('div'); e.className = 'pf-measure'; e.style.cssText = `width:${W - pad * 2}px;font-size:${size}px;line-height:${lh}px`; e.textContent = post.text; document.body.append(e); lines = Math.round(e.scrollHeight / lh); e.remove(); }
  const strips = post?.pics.length ? 5 : 0, rest = pad * 2 + 26 + 20 + 24 + 22 + strips * 26, most = Math.max(2, Math.floor((vh * 0.7 - rest) / lh)), more = lines > most; lines = Math.min(lines, most);
  const H = Math.max(FACE + 70, rest + Math.max(lines, 2) * lh), items: Item[] = []; let y = pad;
  if (post) { items.push({ kind: 'head', i: 0, y, h: 26 }); y += 46; for (let i = 0; i < lines; i++, y += lh) items.push({ kind: 'text', i, y, h: lh }); if (strips) { y += 14; for (let i = 0; i < strips; i++, y += 26) items.push({ kind: 'pic', i, y, h: 26 }); } items.push({ kind: 'foot', i: 0, y: H - pad - 22, h: 22 }); }
  for (let i = 0; i < RULES; i++) items.push({ kind: 'rule', i, y: 10 + ((H - 20) * (i + 0.5)) / RULES, h: 2 });
  items.sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2); return { W, H, FACE, LID, BASE, pad, size, lh, lines, more, items, pitch: FACE / items.length, zoom: slim ? 0.76 : Math.min(0.92, vh / 980, vw / 1120) };
}

export function PostFlight({ post, colors, name, hash, done, stay = false }: { /** null: not known yet, the sheet is empty */ post: Post | null; colors: [string, string]; name: string; /** '' = the block is not there yet */ hash: string; done: () => void; /** the last picture stays until the next page is there */ stay?: boolean }) {
  const root = useRef<HTMLDivElement>(null), [size, setSize] = useState<[number, number] | null>(null), skip = useRef(false), run = useRef<Animation[] | null>(null), over = useRef(false), since = useRef(0), came = useRef(false), end = useRef(done); end.current = done;
  useEffect(() => { setSize([document.documentElement.clientWidth, innerHeight]); }, []);
  const s = useMemo(() => size && shapeOf(post, ...size), [size, post]), D = s ? Math.round(s.W * 0.36) : 0;
  const finish = useRef(() => {}); finish.current = () => { if (over.current) return; over.current = true; if (stay) { end.current(); return; } const a = root.current?.animate({ opacity: [1, 0] }, { duration: 260, fill: 'forwards' }); if (a) a.onfinish = () => end.current(); else end.current(); };
  // any click, key or scroll goes to the end. While the server still works it is kept in mind
  useEffect(() => {
    const go = (e: Event) => { if ((e as KeyboardEvent).repeat || (e as KeyboardEvent).metaKey) return; skip.current = true; if (run.current) { run.current.forEach((a) => a.finish()); setTimeout(() => finish.current(), 320); } }, l = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const, t = setTimeout(() => l.forEach((k) => addEventListener(k, go, { passive: true })), 60), html = document.documentElement, was = html.style.overflow; html.style.overflow = 'hidden';
    return () => { clearTimeout(t); l.forEach((k) => removeEventListener(k, go)); html.style.overflow = was; };
  }, []);
  // the way in, and the calm loop that holds it in the air
  useLayoutEffect(() => {
    const el = root.current; if (!s || !el || run.current) return; const q = (c: string) => el.querySelector<HTMLElement>(c)!; since.current = performance.now(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lines = [...el.querySelectorAll<HTMLElement>('.pf-line')], a = [...(came.current ? /* the sheet is here already, only the words come */ lines.map((e, i) => e.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] }, { duration: 460, delay: i * 55, easing: 'cubic-bezier(.3,0,.1,1)', fill: 'backwards' })) : [q('.pf-fly').animate([{ transform: 'translate3d(0,46vh,-1500px) rotateX(-46deg)', opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 720, easing: 'cubic-bezier(.16,.7,.12,1)', fill: 'backwards' })]),
      q('.pf-hang').animate([{ transform: 'none' }, { transform: 'translate3d(0,-7px,0) rotateX(1.6deg) rotateY(-2.4deg)' }, { transform: 'none' }, { transform: 'translate3d(0,7px,0) rotateX(-1.6deg) rotateY(2.4deg)' }, { transform: 'none' }], { duration: 7200, easing: 'ease-in-out', iterations: Infinity }),
      /* light runs along the lines only while there is nothing to read on the sheet */ ...(post ? [] : [...el.querySelectorAll<HTMLElement>('.pf-rule i')]).map((r, i) => r.animate([{ transform: 'translateX(-101%)' }, { transform: 'translateX(101%)' }], { duration: 2600, delay: 700 + i * 70, easing: 'ease-in-out', iterations: Infinity, fill: 'backwards' }))];
    const t = setTimeout(() => { came.current = true; }, 120); return () => { clearTimeout(t); a.forEach((x) => x.cancel()); };
  }, [s, post]);
  // the block is there: the press closes
  useEffect(() => {
    const el = root.current; if (!s || !el || !hash || run.current) return; const all = (c: string) => [...el.querySelectorAll<HTMLElement>(c)], q = (c: string) => all(c)[0], calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let t: ReturnType<typeof setTimeout> | undefined, off = false;
    const play = () => {
      if (off || run.current) return; const { H, FACE, items, pitch, zoom } = s, last = H - FACE, l: Animation[] = [], add = (e: HTMLElement | undefined, k: Keyframe[], delay: number, duration: number, easing = 'linear') => { if (e) l.push(e.animate(k, { delay, duration, easing, fill: 'both' })); };
      // out of the air: from wherever the loop is right now to exactly straight
      const hang = q('.pf-hang'), at = getComputedStyle(hang).transform; hang.getAnimations().forEach((a) => a.cancel()); add(hang, [{ transform: at === 'none' ? 'none' : at }, { transform: 'none' }], 0, 320, 'cubic-bezier(.4,0,.2,1)');
      all('.pf-rule i').forEach((e) => { e.getAnimations().forEach((a) => a.cancel()); });
      // the press. One curve for the lid, and every line is where the lid has pushed it: this is worked out, not guessed
      const P0 = 240, PD = 980, N = 72, lid: number[] = []; for (let k = 0; k <= N; k++) { const x = k / N, gap = 7; lid.push(x < 0.86 ? (last - gap) * smooth(x / 0.86) : x < 0.93 ? last - gap : last - gap * (1 - Math.pow((x - 0.93) / 0.07, 2))); }
      add(q('.pf-lid'), [{ transform: 'translateY(-46px)' }, { transform: 'none' }], 0, 260, HEAVY); /* never on the lid itself: an opacity there would press its top flat */ add(q('.pf-lf'), [{ opacity: 0 }, { opacity: 1 }], 0, 200); add(q('.pf-press'), lid.map((y) => ({ transform: `translateY(${y.toFixed(2)}px)` })), P0, PD); add(q('.pf-base'), [{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 0, 300, HEAVY);
      add(q('.pf-sheet'), lid.map((y) => ({ transform: `scaleY(${((H - y) / H).toFixed(5)})` })), P0, PD);
      items.forEach((it, n) => { const e = q(`[data-n="${n}"]`); if (it.kind === 'rule') { add(e, lid.map((y) => ({ transform: `translateY(${(Math.max(it.y, y + (n + 0.5) * pitch - 1) - it.y).toFixed(2)}px)` })), P0, PD); add(e.firstElementChild as HTMLElement, lid.map((y) => ({ opacity: y + (n + 0.5) * pitch - 1 >= it.y ? 0.86 : REST })), P0, PD); }
        else add(e, lid.map((y) => { const top = Math.max(it.y, y + n * pitch), h = Math.max(pitch, it.y + it.h - top); return { transform: `translateY(${(top - it.y).toFixed(2)}px) scaleY(${(h / it.h).toFixed(4)})` }; }), P0, PD); });
      const SHUT = P0 + PD; // 1220
      // the two colors run in from both ends, line by line, meet in the middle, and go out
      all('.pf-a').forEach((e, i) => add(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], SHUT - 60 + (RULES - i) * 9, 420, 'cubic-bezier(.3,0,.1,1)')); all('.pf-b').forEach((e, i) => add(e, [{ transform: 'scaleX(0)' }, { transform: 'none' }], SHUT - 60 + (RULES - i) * 9, 420, 'cubic-bezier(.3,0,.1,1)'));
      add(q('.pf-light'), [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], SHUT - 60, 1150);
      // the block is one thing now. The eye goes up and around, and it is set down on the road
      all('.pf-solid').forEach((e) => add(e, [{ opacity: 0 }, { opacity: 1 }], SHUT, 1)); add(q('.pf-one'), [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], SHUT + 120, 520, HEAVY); add(q('.pf-hash'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], SHUT + 200, 560, 'cubic-bezier(.3,0,.1,1)');
      add(q('.pf-eye'), [{ transform: 'none' }, { transform: `translateY(${(-(H - FACE + s.BASE) * 0.44).toFixed(1)}px) scale3d(${zoom},${zoom},${zoom}) rotateX(-25deg) rotateY(-33deg)` }], SHUT + 90, 900, HEAVY);
      add(q('.pf-block'), [{ transform: 'none', easing: 'cubic-bezier(.3,0,.3,1)' }, { transform: 'translateY(-92px)', offset: 0.42, easing: 'cubic-bezier(.62,0,.5,1)' }, { transform: 'none' }], SHUT + 90, 1080);
      add(q('.pf-road'), [{ opacity: 0 }, { opacity: 1 }], SHUT + 150, 620, LAND); all('.pf-next').forEach((e, k) => add(e, [{ opacity: 0 }, { opacity: 0.95 - k * 0.17 }], SHUT + 260 + k * 90, 520, LAND));
      add(q('.pf-shade'), [{ opacity: 0, transform: 'rotateX(90deg) scale(1.16)' }, { opacity: 0.3, transform: 'rotateX(90deg) scale(1.16)', offset: 0.42, easing: 'cubic-bezier(.62,0,.5,1)' }, { opacity: 1, transform: 'rotateX(90deg)' }], SHUT + 90, 1080);
      run.current = l; el.dataset.run = ''; if (calm || skip.current) { l.forEach((a) => a.finish()); setTimeout(() => finish.current(), calm ? 1100 : 320); return; } Promise.all(l.map((a) => a.finished)).then(() => setTimeout(() => finish.current(), 420), () => {});
    };
    // somebody who has not seen the post yet gets a moment to read it
    const seen = performance.now() - since.current; t = setTimeout(play, calm || skip.current ? 0 : Math.max(0, (post ? 1500 : 760) - seen)); return () => { off = true; clearTimeout(t); };
  }, [s, hash, post]);
  if (!s) return null; const { W, H, FACE, LID, BASE, pad, lh, size: fs, items, pitch } = s;
  return createPortal(<div className="pf" ref={root} data-empty={!post || undefined} style={{ '--w': `${W}px`, '--h': `${H}px`, '--d': `${D}px`, '--face': `${FACE}px`, '--lid': `${LID}px`, '--base': `${BASE}px`, '--p': `${pitch}px`, '--pad': `${pad}px`, '--a': colors[0], '--b': colors[1] } as CSSProperties}>
    <p className="sr" role="status">{hash ? `Block 1 of ${name}` : 'Making the chain. This takes a few seconds.'}</p>
    <div className="pf-room" aria-hidden><div className="pf-fly"><div className="pf-eye">
      <div className="pf-ground"><i className="pf-road" />{[0, 1, 2, 3, 4].map((k) => <i key={k} className="pf-next" style={{ '--k': k } as CSSProperties} />)}<i className="pf-shade" /></div>
      <div className="pf-block"><div className="pf-hang">
        <i className="pf-back pf-solid" /><i className="pf-left pf-solid" /><i className="pf-side pf-solid" />
        <div className="pf-front"><i className="pf-sheet" />
          {items.map((it, n) => { const st = { top: it.y, height: it.h } as CSSProperties;
            if (it.kind === 'rule') return <span key={'r' + it.i} data-n={n} className="pf-rule" style={st}><b><i /></b></span>;
            if (it.kind === 'text') return <span key={'t' + it.i} data-n={n} className="pf-line" data-cut={(s.more && it.i === s.lines - 1) || undefined} style={{ ...st, fontSize: fs, lineHeight: `${lh}px` }}><span style={{ top: -it.i * lh }}>{post!.text}</span></span>;
            if (it.kind === 'pic') return <span key={'p' + it.i} data-n={n} className="pf-line pf-pic" style={st}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={post!.pics[0]} alt="" referrerPolicy="no-referrer" style={{ top: -it.i * it.h }} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /></span>;
            return <span key={it.kind} data-n={n} className={`pf-line pf-${it.kind}`} style={{ ...st, lineHeight: `${it.h}px` }}>{it.kind === 'head' ? <><b>{post!.author}</b> <em>@{post!.handle}</em></> : day(post!.time)}</span>; })}
          <div className="pf-light">{items.map((it, n) => it.kind === 'rule' && <span key={n} style={{ top: H - FACE + (n + 0.5) * pitch - 1 }}><i className="pf-a" /><i className="pf-b" /></span>)}</div>
          <div className="pf-one"><b>1</b></div>
          <div className="pf-base"><b>{name}</b><span className="mono pf-hash">{hash.slice(0, W < 440 ? 12 : 20)}</span></div></div>
        <div className="pf-press"><div className="pf-lid"><i className="pf-top pf-solid" /><i className="pf-rg pf-solid" /><i className="pf-lf" /></div></div>
      </div></div></div></div></div></div>, document.body);
}
