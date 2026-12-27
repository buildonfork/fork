'use client';
import './world.css'; import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'; import Link from 'next/link';
import { SLUG } from '@/lib/brand'; import { begin, chain, height, net, templateInfo, useLive, type Chain, type Tx } from '@/lib/chains'; import { history } from '@/star/history';
import { damp, lerp, rng, seg, ss } from '@/gl/ease'; import { splitAt } from '@/gl/journey'; import type { Home } from '@/gl/home'; import type { Tag, World } from '@/gl/world'; import { stage } from '@/gl/stage';
import { useCalm, useFrame, useHeight } from '@/star/hooks'; import { StarPicture } from '@/star/picture'; import { Flip, useMounted } from './parts'; 

/** The scroll. Screens scrolled on the left, place in the scene on the right. While you read it creeps instead of stopping, so the page never feels stuck */
const PATH = [[0.08, 0], [1.05, 0.98], [1.75, 1.04], [2.75, 1.98], [3.35, 2]] as const;
/** scroll length of the world scene, in screens */
export const WORLD_LEN = 3.35;
const at = (u: number) => { if (u <= PATH[0][0]) return 0; for (let i = 1; i < PATH.length; i++) { const [a, s] = PATH[i - 1], [b, e] = PATH[i]; if (u < b) return lerp(s, e, (u - a) / (b - a)); } return 2; };
/** the other way around: how many screens to scroll to stand at S. For links that jump into the scene */
export const worldScreen = (S: number) => { if (S <= 0) return 0; for (let i = 1; i < PATH.length; i++) { const [a, s] = PATH[i - 1], [b, e] = PATH[i]; if (S <= e) return lerp(a, b, (S - s) / (e - s)); } return WORLD_LEN; };
const PHONE = '(max-width:760px),(max-width:1100px) and (orientation:portrait)';

// ---- the coin with a chart

/** one new price every so many seconds */
const STEP = 1.15;
/** A drawn line for the picture on the left, not the price of a real coin */
function prices() {
  const more = [1], past = [1], r = rng(96), q = rng(7); let w = 0;
  return (k: number) => { const l = k <= 0 ? past : more, z = k <= 0 ? q : r, i = Math.abs(k); while (l.length <= i) { const d = (z() - 0.5) * 0.035; if (z() > 0.26) w = w * 0.94 + d; l.push(1 + w); } return l[i]; };
}
type Live = { /** how much of the line is drawn, 0 to 1 */ a: number; on: boolean };
function Chart({ live }: { live: RefObject<Live> }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLParagraphElement>(null), calm = useCalm(), m = useRef({ w: 0, h: 0, d: 1, lo: 0, hi: 0, k: -1, a: -1, tw: 120 }), [price] = useState(prices);
  useEffect(() => { const e = box.current!, fit = () => { const s = m.current, c = cv.current; if (!c) return; s.w = e.clientWidth; s.h = e.clientHeight; s.d = Math.min(3, devicePixelRatio || 1); c.width = Math.round(s.w * s.d); c.height = Math.round(s.h * s.d); s.a = -1; }, r = new ResizeObserver(fit); fit(); r.observe(e); return () => r.disconnect(); }, []);
  useFrame((dt) => {
    const s = m.current, { a, on } = live.current; if (!on || !cv.current || s.w < 40 || s.h < 40) return; const t = performance.now() / 1000 / STEP, k = Math.floor(t), f = calm ? 1 : t - k; if (calm && k === s.k && a === s.a) return;
    if (k !== s.k) { /* the arrow says where the line went over the last moments, so it never disagrees with what you see */ const p = price(k - 9), q = price(k + 1), e = tag.current!; if (q !== p) e.lastElementChild!.textContent = q > p ? '↑' : '↓'; s.tw = e.offsetWidth; } s.k = k; s.a = a;
    const tip = s.w - s.tw - 12, step = Math.max(3.4, tip / 88), n = Math.ceil(tip / step) + 2, g = cv.current.getContext('2d')!, ink = getComputedStyle(cv.current).color; let lo = 1e9, hi = 0; for (let i = 0; i < n; i++) { const v = price(k + 1 - i); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!s.hi || calm) { s.lo = lo; s.hi = hi; } else { s.lo = damp(s.lo, lo, 1.6, dt); s.hi = damp(s.hi, hi, 1.6, dt); }
    const amp = s.h * (s.h < 260 ? 0.5 : 0.3), mid = s.h * 0.5, y = (v: number) => mid + amp * (0.5 - (v - s.lo) / (s.hi - s.lo || 1)), now = lerp(price(k), price(k + 1), f);
    g.setTransform(s.d, 0, 0, s.d, 0, 0); g.clearRect(0, 0, s.w, s.h); if (a > 0) {
      g.save(); g.beginPath(); g.rect(0, 0, tip * a + 1, s.h); g.clip(); g.strokeStyle = ink; g.lineWidth = 1.4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(tip, y(now)); for (let i = 0; i < n; i++) g.lineTo(tip - (f + i) * step, y(price(k - i))); g.stroke(); g.restore();
      if (a > 0.99) { g.fillStyle = ink; g.fillRect(tip - 3, y(now) - 3, 6, 6); }
    }
    const e = tag.current!; e.style.transform = `translate(${(tip + 12).toFixed(1)}px,${y(now).toFixed(1)}px) translateY(-50%)`; e.style.opacity = String(seg(0.96, 1, a));
  });
  return <div className="w-chart" ref={box}><canvas ref={cv} role="img" aria-label="A drawing of a price line. It goes up and down." /><p className="mono" ref={tag}><span>price </span><b aria-hidden>↑</b></p></div>;
}

// ---- the coin with a world

/** The newest thing somebody did on the first chain, out of the blocks */
function LastThing({ x }: { x?: Chain }) {
  useLive(); if (!x) return <span>{net() === 'off' ? 'The chain server can’t be reached right now.' : ''}</span>;
  const t = x.apps.map((a) => history(x, a).at(-1)).reduce<Tx | undefined>((a, b) => (b && (!a || b.n > a.n) ? b : a), undefined);
  if (!t) return <span className="soft">Block {height(x)}. Nobody has the crown yet. Take it.</span>;
  return <><span className="soft">Last thing that happened:</span> <Link href={`/c/${x.slug}/tx/${t.id}`}>{t.who === 'you' ? <span className="mark">{t.say}</span> : t.say}.</Link></>;
}
/** the plate already points at the app, so its name and the player’s are not said twice */
const short = (t: Tag) => (t.say.startsWith(t.who + ' ') ? t.say.slice(t.who.length + 1) : t.say).replace(/ (?:on|in|of) The \w+\.?$/, '');
type Rect = [number, number, number, number];
/** Small name plates over the 3D picture. The scene says where a plate stands: in the middle above x, y. Plain elements, moved by hand, no React per frame */
class Plates {
  private l = new Map<string, { el: HTMLElement; b: HTMLElement; s: HTMLElement; p: HTMLElement; text: string; w: number; v: number }>();
  constructor(private box: HTMLElement) {}
  /** words: where our own text stands. A plate never covers it, it moves beside or below */
  draw(tags: Tag[], a: number, x0: number, x1: number, words: Rect[]) {
    const seen = new Set<string>(), put: Rect[] = [], H = 28, UP = 7;
    if (a > 0.01) for (const t of tags) {
      if (t.a < 0.02 || t.x < x0) continue; seen.add(t.id); let n = this.l.get(t.id);
      if (!n) { const el = document.createElement('div'), line = document.createElement('i'), p = document.createElement('p'), b = document.createElement('b'), s = document.createElement('span'); p.append(b, s); el.append(line, p); this.box.append(el); n = { el, b, s, p, text: '', w: 0, v: -1 }; this.l.set(t.id, n); }
      const say = short(t); if (n.text !== t.who + say) { n.text = t.who + say; n.b.textContent = t.who; n.b.className = t.who === 'you' ? 'mark' : ''; n.s.textContent = ' ' + say; n.w = n.p.offsetWidth; (n.el.firstChild as HTMLElement).hidden = !!t.low; }
      let px = Math.max(x0, Math.min(t.x - n.w / 2, x1 - n.w)), y = t.y; const from = px, hit = ([l, u, r, d]: Rect) => px < r + 6 && px + n!.w + 6 > l && y - UP - H < d + 4 && y - UP + 4 > u;
      for (const o of words) if (hit(o)) { if (o[2] + 6 + n.w <= x1 && o[2] + 6 - px < n.w * 0.7) px = o[2] + 6; else y = o[3] + 4 + UP + H; } for (let k = 0; k < 3; k++) for (const o of put) if (hit(o)) y = o[3] + 4 + UP + H; put.push([px, y - UP - H, px + n.w, y - UP]);
      const at = Math.max(px + 8, Math.min(t.x, px + n.w - 8)); /* pushed too far from its place it says nothing any more */ const to = Math.hypot(px - from, y - t.y) < 42 ? 1 : 0; n.v = n.v < 0 ? to : n.v + (to - n.v) * 0.16; n.el.style.opacity = String(Math.min(1, t.a) * a * n.v); n.el.style.transform = `translate3d(${at.toFixed(1)}px,${y.toFixed(1)}px,0)`; n.p.style.transform = `translate(${(px - at).toFixed(1)}px,${-UP - H}px)`;
    }
    for (const [id, n] of this.l) if (!seen.has(id)) { n.el.remove(); this.l.delete(id); }
  }
}
/** no 3D here: the two apps that run today as flat pictures, in the frame every app has */
const Pictures = ({ x }: { x: Chain }) => <>{(['wall', 'crown'] as const).map((t) => <figure key={t} className="star" data-app={t}><StarPicture x={x} t={t} /><figcaption>{templateInfo(t)[0]}</figcaption></figure>)}</>;

/** “A coin with a chart. A coin with a world.” The text, the lonely chart, the line between the two, and the scroll that moves them. */
export function WorldText({ home }: { home: RefObject<Home | null> }) {
  const root = useRef<HTMLDivElement>(null), live = useRef<Live>({ a: 0, on: false }), mounted = useMounted(), x = mounted ? chain(SLUG) : undefined, [near, setNear] = useState(false), [flat, setFlat] = useState(false), calm = useCalm(), drive = useRef<(dt: number) => void>(() => {});
  useEffect(() => { const f = () => setFlat(stage.failed); f(); return stage.onStatus(f); }, []);
  useEffect(() => { // everything that follows the scroll
    const el = root.current!, sec = el.closest<HTMLElement>('.machine')!, stick = sec.querySelector<HTMLElement>('.mstick')!, slot = sec.querySelector('.mcanvas'), $ = (s: string) => el.querySelector<HTMLElement>(`[data-w=${s}]`)!;
    const door = $('door'), inner = $('in'), left = $('left'), last = $('last'), line = $('line'), side = $('side'), two = $('two'), end = $('end'), now = $('now'), nowIn = $('nowin'), pics = $('flat'), blank = $('blank'), plates = new Plates($('tags')), mq = matchMedia(PHONE);
    let W = 1, H = 1, unit = 1, head = 64, dpr = 1, phone = false, edge = 20, strip = 20, main = 0, top = 0, twoH = 100, endH = 100, barH = 45, words: { two: Rect[]; end: Rect[] } = { two: [], end: [] }, S = -1, to = 0, own = false;
    const show = (e: HTMLElement, a: number, y = 0) => { e.style.opacity = a > 0.999 ? '' : a.toFixed(3); e.style.visibility = a < 0.01 ? 'hidden' : 'visible'; e.style.transform = y && a < 0.999 ? `translateY(${((1 - a) * y).toFixed(1)}px)` : ''; };
    /** the hero fades. Asked again now and then, because parts of it come and go */
    const heroes = () => { const h = Math.max(0, 1 - S / 0.16); sec.querySelectorAll<HTMLElement>('[data-part=hero],[data-part=tools]').forEach((e) => { e.style.opacity = String(h); e.style.visibility = h < 0.02 ? 'hidden' : ''; }); };
    const paint = (s: number, force = false) => {
      if (s === S && !force) return; if (force || S < 0.2 || s < 0.2) { S = s; heroes(); } S = s;
      const cut = ss(0.04, 0.27, S), k = splitAt(S), t = k * 2 - 1, long = phone ? H : W, pos = Math.round((1 - k) * long * dpr) / dpr, off = pos - long / 2, gut = phone ? 20 : 40, on = cut > 0.001, T = (v: number) => (phone ? `translate3d(0,${v}px,0)` : `translate3d(${v}px,0,0)`);
      // the line. It cuts the screen in two, then it slides like the edge of a door
      const gone = phone ? pos < 1 : pos <= main; line.style.visibility = on && !gone ? 'visible' : 'hidden'; line.style.transform = T(pos) + (phone ? ` scaleX(${cut})` : ` scaleY(${cut})`);
      door.style.visibility = on && pos > 0 ? 'visible' : 'hidden'; door.style.clipPath = cut < 1 ? (phone ? `inset(0 ${(1 - cut) * 100}% 0 0)` : `inset(0 0 ${(1 - cut) * 100}% 0)`) : ''; door.style.transform = T(off); inner.style.transform = T(-off);
      const open = on && pos > 0; show(left, open ? seg(0.1, 0.26, S) : 0, 14); show(last, open ? seg(0.6, 0.8, S) : 0); live.current.a = 1 - (1 - seg(0.12, 0.7, S)) ** 1.5; live.current.on = open && S > 0.12;
      // everything on the right hangs from the line and rides with it
      if (phone) side.style.transform = `translate3d(0,${pos}px,0)`; else side.style.transform = `translate3d(${(pos + lerp(gut, edge, t)).toFixed(2)}px,0,0)`;
      show(two, seg(0.46, 0.72, S) * (1 - seg(1.36, 1.52, S)), S < 1.2 ? 14 : 0); const e = seg(1.6, 1.84, S); show(end, e);
      show(now, seg(0.6, 0.8, S)); nowIn.style.transform = phone ? '' : `translate3d(${(pos + lerp(gut, strip, t)).toFixed(2)}px,0,0)`;
      // without 3D: the pictures grow with their side of the screen
      if (stage.failed) { const a = ss(0.25, 0.55, S), y0 = (phone ? pos : 0) + lerp(twoH, endH, ss(1.4, 1.8, S)) + (phone ? 18 : 34), y1 = H - barH - (phone ? 18 : 34), x0 = phone ? 0 : pos, w = pics.offsetWidth, ph = pics.offsetHeight, z = Math.min(1, (W - x0 - 2 * gut) / w, (y1 - y0) / ph); show(blank, a); pics.style.opacity = String(seg(0.5, 0.8, S)); pics.style.visibility = S > 0.5 ? 'visible' : 'hidden'; pics.style.setProperty('--z', z.toFixed(3)); pics.style.transform = `translate(${((phone ? edge : pos + lerp(40, edge, splitAt(S) * 2 - 1)) - (w * (1 - z)) / 2).toFixed(1)}px,${((y0 + y1) / 2 - ph / 2).toFixed(1)}px) scale(${z.toFixed(4)})`; }
      if (S > 0.12) { begin(); setNear(true); }
    };
    /** after the 3D has moved: the name plates */
    const names = () => { const h = home.current, k = splitAt(S), pos = (1 - k) * (phone ? H : W), a = seg(0.62, 0.86, S), ox = phone ? 0 : pos + lerp(40, edge, k * 2 - 1), oy = top + (phone ? pos : 0); plates.draw(h && !stage.failed ? ((h.story as World).tags ?? []) : [], a, phone ? 10 : pos + 10, W - 10, (S < 1.54 ? words.two : words.end).map(([l, u, q, d]) => [l + ox, u + oy, q + ox, d + oy])); };
    const mine = () => { const h = home.current; return h && !stage.failed && stage.active?.el === slot ? h : null; };
    const on = () => { to = at(-(sec.getBoundingClientRect().top - head) / unit); const h = home.current; if (h) { h.story.to = to; h.onStory = (s) => { if (own) { own = false; h.story.S = s = S; } paint(s); if (s > 0.3) queueMicrotask(names); }; } };
    const fit = () => { head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head')) || 64; W = stick.clientWidth; H = stick.clientHeight; unit = H + head; dpr = devicePixelRatio || 1; phone = mq.matches; /* on a tall phone the closing words fit above The Wall, on all others they stand beside it */ el.toggleAttribute('data-tall', phone && H * 0.5 - W * 0.654 > W * 0.31); edge = left.offsetLeft; main = edge - (phone ? 12 : 32); strip = parseFloat(getComputedStyle(last).paddingLeft) || edge; twoH = side.offsetTop + two.offsetHeight; endH = side.offsetTop + end.offsetHeight; barH = now.offsetHeight; top = side.offsetTop; const box = (e: HTMLElement) => [...e.children].map((c) => { const q = c as HTMLElement, own = q.offsetParent === e, x = q.offsetLeft + (own ? e.offsetLeft : 0), y = q.offsetTop + (own ? e.offsetTop : 0); return [x, y, x + q.offsetWidth, y + q.offsetHeight] as Rect; }); words = { two: box(two), end: box(end) }; on(); paint(S < 0 ? to : S, true); };
    drive.current = (dt) => { if (mine() || S === to) return; /* the picture is not here (yet): the text goes on alone, and hands its place over when the picture comes */ own = true; paint(Math.abs(to - S) < 0.0006 ? to : calm ? to : damp(S, to, 11, dt)); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(stick); [two, end].forEach((e) => ro.observe(e)); addEventListener('scroll', on, { passive: true }); const i = setInterval(() => { on(); heroes(); }, 400); void document.fonts?.ready.then(fit);
    return () => { ro.disconnect(); removeEventListener('scroll', on); clearInterval(i); };
  }, [home, calm, flat]);
  useFrame(useCallback((dt: number) => drive.current(dt), []));
  const play = () => { const e = document.getElementById('play'); if (e) scrollTo({ top: e.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head')) || 64), behavior: calm ? 'auto' : 'smooth' }); };
  const src = () => ({ title: 'how this line is drawn', lang: 'ts' as const, code: '// a drawing, not the price of a real coin\nconst step = (random() - 0.5) * 0.035;\nif (random() > 0.26) drift = drift * 0.94 + step;\nprice = 1 + drift;' });
  return <div className="world" ref={root} data-flat={flat || undefined}>
    <div className="w-blank" data-w="blank" />
    <div className="w-flat" data-w="flat">{flat && near && x && <Pictures x={x} />}</div>
    <div className="w-tags" data-w="tags" aria-hidden />
    <div className="w-now" data-w="now"><p data-w="nowin">{near && <LastThing x={x} />}</p></div>
    <div className="w-door" data-w="door"><div className="w-in" data-w="in">
      <div className="w-left" data-w="left"><h2>A coin with a chart.</h2><p className="lead"><span>It goes up. It goes down.</span> <span>That’s all there is.</span></p></div>
      <Flip className="w-flip" source={src}><Chart live={live} /></Flip>
      <div className="w-last" data-w="last"><p><span className="soft">A drawing. Last thing that happened:</span> <span>the price moved.</span></p></div>
    </div></div>
    <i className="w-line" data-w="line" />
    <div className="w-side" data-w="side">
      <div className="w-two" data-w="two"><h2>A coin with a world.</h2><p className="lead"><span>Same coin.</span> <span>Its people have <br />a place to go.</span></p></div>
      <div className="w-end" data-w="end"><h2>A place to play and paint<span> together</span>.</h2><p className="lead"><span className="w-why">That’s why every coin gets its own chain here. </span>The Crown and The Wall run today.<span className="w-dev"> The Island is in development.</span></p><div className="w-go"><button className="btn" onClick={play}>Play with it</button><Link className="link" href="/inside">See inside</Link></div></div>
    </div>
  </div>;
}
