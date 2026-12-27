/** The locked box: a page written by AI runs in a frame that can reach nothing. No React in here, src/ui/box.tsx draws what is around it. What a browser really stops was measured in Edge and in Safari's engine: tests/box/. Every wall below stands there because one of them let something through. */
export const MOST_PAGE = 200 * 1024, YOU = 'ff'.repeat(32), PER_MINUTE = 10;
/** what the page gets. The visitor's own key is never in it */
export type BoxState = { state: Uint8Array; block: number; /** ms of the newest block */ time: number; /** short name */ you: string; names: Record<string, string>; /** free actions today */ left: number; test: boolean; /** the two sides of a game have other names and colors here */ sides?: [string, string]; colors?: [string, string] };
export type Answer = { ok: boolean; say: string; block: number };
export type Ears = { /** the page listens and waits for its first state */ ready: () => void; act: (data: Uint8Array) => Promise<Answer>; /** the frame is gone, with the reason */ closed: (why: string) => void; /** somebody in the frame pressed Escape */ out: () => void };
export type Box = { frame: HTMLIFrameElement; send: (s: BoxState) => void; /** nothing in the frame can be pressed or take the keys, while one of our windows is open */ sleep: (on: boolean) => void; close: () => void };

/** not in here: webrtc 'block'. Edge and Safari do not know it yet, so the script below takes WebRTC away */
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types default";
/** elements that open a connection or a second window inside the frame. The security policy does not stop all of them in every browser */
const TAGS = 'iframe|frame|frameset|fencedframe|portal|object|embed|applet|link|base', BAD = new RegExp(`<(?=(?:${TAGS})(?:[\\s/>]|$)|template[^>]*shadowroot)`, 'i');
/** why a page is not even opened, or '' */
export function refuse(page: string): string { if (!page.trim()) return 'This app has no page.'; if (new Blob([page]).size > MOST_PAGE) return 'The page of this app is too big.'; return BAD.test(page) ? 'The page of this app holds something Fork apps may not use.' : ''; }

/** runs in the frame before the first byte of the page. The page lives in the same world as this script, so nothing in src/ trusts what comes out of it. It also takes away what a page does not need. */
const KIT = String.raw`(()=>{'use strict';
const W=window,D=document,P=W.parent,call=Reflect.apply,def=(o,k,v)=>{try{Object.defineProperty(o,k,{value:v,writable:false,configurable:false})}catch{}},gone=(o,...l)=>{for(const k of l)if(o&&k in o)def(o,k,undefined)},post=P.postMessage.bind(P),send=(d)=>post({fork:1,...d},'*');
Object.freeze(RegExp.prototype);def(String.prototype,'replace',String.prototype.replace);
for(const k of Object.getOwnPropertyNames(W))if(/^(webkit|moz)?RTC/.test(k))gone(W,k);
gone(W,'customElements','CustomElementRegistry','XSLTProcessor','WebTransport','solana','phantom','solflare','backpack','xnft','ethereum','okxwallet','trustwallet','coinbaseSolana','coinbaseWalletExtension','bitkeep','jupiter','magicEden','glow','glowSolana','exodus','braveSolana','tronLink','tronWeb','sui','unisat','keplr');
for(const k of ['wallet-standard:app-ready','wallet-standard:register-wallet','eip6963:requestProvider','eip6963:announceProvider'])W.addEventListener(k,(e)=>e.stopImmediatePropagation(),true);
const tag=/^([^:]*:)?(${TAGS})$/i,html=/<(?=(?:${TAGS})(?:[\s\/>]|$)|template[^>]*shadowroot)/gi,Dp=Document.prototype;
for(const k of ['createElement','createElementNS']){const f=Dp[k];def(Dp,k,function(...a){const i=k==='createElement'?0:1;a[i]=''+a[i];if(tag.test(a[i]))throw new Error('Fork apps have no <'+a[i]+'>.');return call(f,this,a)})}
try{W.trustedTypes&&W.trustedTypes.createPolicy('default',{createHTML:(s)=>s.replace(html,'&lt;'),createScript:(s)=>s})}catch{}
gone(DOMImplementation.prototype,'createDocument');gone(Document,'parseHTML','parseHTMLUnsafe');
for(const o of [Dp,Element.prototype,ShadowRoot.prototype])for(const k of Object.getOwnPropertyNames(o))if(/HTML/.test(k)&&!/^(inner|outer|get|insertAdjacent)HTML/.test(k))gone(o,k);
for(const k of ['write','writeln','open','close'])def(Dp,k,()=>{});def(Dp,'execCommand',()=>false);
if(W.Clipboard)for(const k of ['write','writeText','read','readText'])def(Clipboard.prototype,k,()=>Promise.reject(new Error('Fork apps have no clipboard.')));gone(Navigator.prototype,'share');
for(const k of ['copy','cut'])W.addEventListener(k,(e)=>e.stopImmediatePropagation(),true);
for(const k of ['back','forward','go','pushState','replaceState'])def(History.prototype,k,()=>{});
const into=(e)=>{for(let p=e.parentElement;p;p=p.parentElement){const root=p===D.scrollingElement;if(!root&&!/auto|scroll/.test(getComputedStyle(p).overflowY))continue;const r=e.getBoundingClientRect(),b=root?{top:0,bottom:innerHeight}:p.getBoundingClientRect();if(r.top<b.top)p.scrollTop+=r.top-b.top;else if(r.bottom>b.bottom)p.scrollTop+=Math.min(r.top-b.top,r.bottom-b.bottom)}};
for(const k of ['scrollIntoView','scrollIntoViewIfNeeded'])if(k in Element.prototype)def(Element.prototype,k,function(){into(this)});
for(const o of [HTMLElement.prototype,SVGElement.prototype]){const f=o.focus;def(o,'focus',function(){call(f,this,[{preventScroll:true}]);into(this)})}
W.addEventListener('click',(e)=>{const t=e.composedPath().find((n)=>n instanceof Element&&/^(a|area)$/i.test(n.localName));if(!t)return;const h=t.getAttribute('href')??t.getAttribute('xlink:href');if(h===null)return;e.preventDefault();if(h[0]==='#'&&h[1]){const g=D.getElementById(h.slice(1));g&&into(g)}},true);
W.addEventListener('submit',(e)=>e.preventDefault(),true);
W.addEventListener('keydown',(e)=>{if(e.isTrusted&&e.key==='Escape')send({t:'out'})},true);
const ears=[];let last=null,wait=null,asked=false;const tell=(f)=>{try{f(last)}catch(e){console.error(e)}},no=(say)=>Promise.resolve({ok:false,say,block:0});
W.addEventListener('message',(e)=>{if(e.source!==P)return;e.stopImmediatePropagation();const d=e.data;
if(d.t==='ping')send({t:'pong'});
if(d.t==='state'){last=d.s;for(const f of [...ears])tell(f)}
if(d.t==='answer'&&wait){const w=wait;wait=null;w(d.a)}
if(d.t==='fonts')for(const f of d.l)try{const x=new FontFace(f.name,f.data,f.how);x.load();D.fonts.add(x)}catch{}},true);
def(W,'fork',Object.freeze({YOU:'${YOU}',onState(f){if(typeof f!=='function')return;ears.push(f);if(last)queueMicrotask(()=>tell(f));if(!asked){asked=true;send({t:'ready'})}},
act(d){let b=[];try{b=Array.from(d)}catch{}if(b.length<1||b.length>127||!b.every((v)=>Number.isInteger(v)&&v>=0&&v<256))return no('An action is 1 to 127 numbers from 0 to 255.');if(wait)return no('One action at a time.');return new Promise((ok)=>{wait=ok;send({t:'act',data:b})})}}));
})()`;
const LOOK = ':root{color-scheme:dark;--page:#1C1C1B;--surface:#272725;--dark:#121211;--ink:#ECEAE2;--on-ink:#1C1C1B;--soft:#ABA89E;--moon:#F6F1E3;--line:rgba(236,234,226,.14);--sans:"Fork Sans",system-ui,sans-serif;--mono:"Fork Mono",ui-monospace,Menlo,monospace}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans)}';
/** Everything of ours is closed before the page begins: whatever it starts with (a doctype, a head, a meta, half a comment) comes after the policy, and a second policy can only make it stricter. The base takes our address out of document.baseURI */
export const pack = (page: string) => `<!doctype html><html><head><meta charset="utf-8"><base href="about:blank"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${LOOK}</style><script>${KIT}</script>` + page;

/** the visitor's own key becomes 32 x 0xFF, wherever it stands. Gives back a copy */
export function hideKey(state: Uint8Array, key: Uint8Array | null): Uint8Array {
  const o = state.slice(); if (key?.length !== 32) return o;
  for (let i = o.indexOf(key[0]); i >= 0 && i + 32 <= o.length; ) { let k = 1; while (k < 32 && o[i + k] === key[k]) k++; if (k === 32) o.fill(255, i, i + 32); i = o.indexOf(key[0], k === 32 ? i + 32 : i + 1); }
  return o;
}
/** a name a stranger chose, as plain letters: nothing a page could read as HTML, no letters that turn the text around */
export const cleanName = (t: unknown) => [...String(t).normalize('NFC').replace(/[^\p{L}\p{N} _.…-]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 24).join('');
/** without the visitor's own key, which would say who "you" is */
export function cleanNames(names: Record<string, string>, own = ''): Record<string, string> { const o: Record<string, string> = {}; for (const [k, v] of Object.entries(names)) { const n = cleanName(v); if (n && k !== own && /^[0-9a-f]{64}$/.test(k)) o[k] = n; } return o; }

/** who had the idea. An X name is only what somebody typed, so it says so */
export const ideaBy = (by: string) => { const n = by.replace(/^@/, ''); return by === 'Fork' ? 'Idea by Fork' : /^\w{1,15}$/.test(n) ? `Idea by somebody who says they are @${n}` : `Idea by somebody who says they are ${n}`; };

/** Without this a page can send one request by going to another address. With it the browser refuses before anything is sent. Our site has no other frames, and the rule stays until the tab is closed */
function noFrames() { if (document.querySelector('meta[data-box]')) return; const m = document.createElement('meta'); m.httpEquiv = 'Content-Security-Policy'; m.content = "frame-src 'none'"; m.dataset.box = ''; document.head.append(m); }
type Font = { name: string; data: ArrayBuffer; how: FontFaceDescriptors }; let fonts: Promise<Font[]> | null = null;
/** our two fonts as bytes, the page has no network to fetch them. Read out of our own style sheet */
function ourFonts(): Promise<Font[]> {
  return (fonts ??= (async () => {
    const css = getComputedStyle(document.documentElement), l: Promise<Font>[] = [], plain = (t: string) => t.replace(/["']/g, '').trim();
    for (const [name, v] of [['Fork Sans', '--f-sans'], ['Fork Mono', '--f-mono']]) {
      const family = plain(css.getPropertyValue(v).split(',')[0]); if (!family) continue;
      for (const s of document.styleSheets) {
        let rules: CSSRule[] = []; try { rules = [...s.cssRules]; } catch { continue; }
        for (const r of rules) {
          if (!(r instanceof CSSFontFaceRule)) continue; const g = (k: string) => r.style.getPropertyValue(k), src = g('src').match(/url\(["']?([^"')]+)/)?.[1], range = g('unicode-range');
          // only the letters of the latin part
          if (!src || plain(g('font-family')) !== family || (range && !/^U\+0{0,4}(-|0-)0*FF\b/i.test(range))) continue;
          const how = { weight: g('font-weight') || 'normal', stretch: g('font-stretch') || 'normal' }; l.push(fetch(new URL(src, s.href ?? location.href)).then(async (a) => { if (!a.ok) throw new Error('no font'); return { name, data: await a.arrayBuffer(), how }; }));
        }
      }
    }
    return (await Promise.allSettled(l)).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  })());
}

/** Keeps the keys of the visitor out of the frame. Once somebody pressed in it, a page may call focus() again and again: it would get what is typed into our own fields, and nobody could leave with the keyboard. Who comes in with the pointer or with Tab is let in. A page that takes the focus is put to sleep until the pointer or Tab comes back to it */
function guard(at: HTMLElement, f: HTMLIFrameElement, enough: () => void) {
  let took: number[] = [], was: HTMLElement | null = null, over = false, press = 0, key = 0, tab = 0, left = 0, sleep = false, shut = false; const set = () => { f.inert = sleep || shut; }, open = () => { shut = false; set(); }, off = new AbortController(), o = { signal: off.signal, capture: true };
  const typed = () => !!was?.isConnected && was.matches('input,textarea,select,[contenteditable]');
  document.addEventListener('focusin', (e) => { if (e.target === f) return; was = e.target as HTMLElement; /* not one letter of what is typed here */ if (typed()) { shut = true; set(); } }, o); document.addEventListener('pointerdown', (e) => { press = Date.now(); if (e.target === at) open(); }, o);
  document.addEventListener('keydown', (e) => { press = Date.now(); if (e.key === 'Tab') { tab = press; if (shut) setTimeout(open, 120); } else key = press; }, o);
  at.addEventListener('pointerenter', () => { over = true; }, o); at.addEventListener('pointerleave', () => { over = false; }, o); at.addEventListener('pointermove', open, o);
  addEventListener('blur', () => setTimeout(() => {
    if (off.signal.aborted || document.activeElement !== f) return; const t = Date.now(), live = navigator.userActivation?.isActive ?? true;
    if (t - tab < 100 && t - left > 1000) return; if (t - left > 1000 && live && !(typed() && (t - key < 400 || (!over && t - press < 5000)))) return;
    // Edge lets a page take the focus even while its frame is asleep. Once can be an honest mistake
    took = [...took.filter((v) => t - v < 3000), t]; if (took.length > 2) { enough(); if (was?.isConnected) was.focus({ preventScroll: true }); return; }
    shut = true; set(); if (was?.isConnected) was.focus({ preventScroll: true }); else { f.blur(); window.focus(); }
  }), o);
  return { sleep: (on: boolean) => { sleep = on; set(); }, /** Escape: out, and it stays out */ out: () => { left = Date.now(); shut = true; set(); }, off: () => off.abort() };
}

const GAP = 1000, /** beats until a page has to listen, and to answer */ START = 20, DEAF = 8, /** messages a second */ FLOOD = 60;
/** more would only make the frame's rules longer: what is not in here is closed for a frame like this anyway */
const OFF = ['accelerometer', 'bluetooth', 'camera', 'clipboard-read', 'clipboard-write', 'display-capture', 'encrypted-media', 'fullscreen', 'gamepad', 'geolocation', 'gyroscope', 'hid', 'magnetometer', 'microphone', 'midi', 'payment', 'picture-in-picture', 'publickey-credentials-get', 'screen-wake-lock', 'serial', 'usb', 'web-share', 'xr-spatial-tracking'].map((k) => k + " 'none'").join(';');
export const SAYS = { left: 'This app tried to open another page, so we closed it.', flood: 'This app sent far too much at once, so we closed it.', deaf: 'This app stopped answering, so we closed it.', keys: 'This app kept taking the keyboard away from you, so we closed it.', never: 'This app did not start.', inside: 'This app tried to open a window inside itself, so we closed it.' };
/** puts the page into `at` and watches it. One frame, one page, until close() or until it does something it may not */
export function openBox(at: HTMLElement, page: string, title: string, ears: Ears): Box {
  noFrames(); const f = document.createElement('iframe'), keys = guard(at, f, () => end(SAYS.keys)); let over = false, loads = 0, ready = false, deaf = 0, age = 0, busy = false, times: number[] = [], got: number[] = [];
  const post = (d: object) => { if (!over) f.contentWindow?.postMessage(d, '*'); };
  const end = (why = '') => { if (over) return; over = true; keys.off(); clearInterval(beat); removeEventListener('message', hear); document.removeEventListener('securitypolicyviolation', broke); f.remove(); if (why) ears.closed(why); };
  const inside = () => { const n = f.contentWindow?.length ?? 0; if (n) end(SAYS.inside); return n > 0; };
  const broke = (e: SecurityPolicyViolationEvent) => { if (/^(frame|child)-src/.test(e.effectiveDirective || e.violatedDirective)) end(SAYS.left); };
  const answer = (a: Answer) => post({ t: 'answer', a }), no = (say: string) => answer({ ok: false, say, block: 0 });
  async function act(raw: unknown) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 127 || !raw.every((v) => Number.isInteger(v) && v >= 0 && v < 256)) return no('An action is 1 to 127 numbers from 0 to 255.');
    if (busy) return no('One action at a time.');
    // a press inside the frame counts for our page too, and no script can make one up
    if (navigator.userActivation && !navigator.userActivation.isActive) return no('Press something in the app first.');
    const t = Date.now(); times = times.filter((v) => t - v < 60e3); if (times.length >= PER_MINUTE) return no(`At most ${PER_MINUTE} actions a minute.`); times.push(t);
    busy = true; let a: Answer; try { a = await ears.act(Uint8Array.from(raw as number[])); } catch (e) { a = { ok: false, say: String((e as Error).message), block: 0 }; } busy = false; answer(a);
  }
  const hear = (e: MessageEvent) => {
    if (over || !e.source || e.source !== f.contentWindow) return; const t = Date.now(); got = got.filter((v) => t - v < 1000); got.push(t); if (got.length > FLOOD) return end(SAYS.flood);
    if (inside()) return; const d = e.data as { fork?: unknown; t?: unknown; data?: unknown } | null; if (!d || typeof d !== 'object' || d.fork !== 1) return;
    if (d.t === 'pong') deaf = 0; if (d.t === 'out' && document.activeElement === f) { keys.out(); ears.out(); } if (d.t === 'act') void act(d.data);
    if (d.t === 'ready' && !ready) { ready = true; const slow = new Promise<Font[]>((ok) => setTimeout(() => ok([]), 1500)); void Promise.race([ourFonts().catch(() => []), slow]).then((l) => { if (over) return; if (l.length) post({ t: 'fonts', l }); ears.ready(); }); }
  };
  // only while somebody looks: a page in the background is slowed down by the browser and is not deaf
  const beat = setInterval(() => { if (document.hidden) { deaf = 0; return; } if (inside()) return; if (!ready && ++age > START) return end(SAYS.never); if (ready && ++deaf > DEAF) return end(SAYS.deaf); post({ t: 'ping' }); }, GAP);
  addEventListener('message', hear); document.addEventListener('securitypolicyviolation', broke);
  f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('allow', OFF); f.referrerPolicy = 'no-referrer'; f.title = title;
  f.onload = () => { if (++loads > 1) end(SAYS.left); else inside(); }; f.srcdoc = pack(page); at.append(f);
  return { frame: f, send: (s) => post({ t: 'state', s }), sleep: keys.sleep, close: () => end() };
}
