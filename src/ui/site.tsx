'use client';
import { BRAND, GITHUB_URL, SLUG, X_URL } from '@/lib/brand'; 
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link'; import { usePathname, useRouter } from 'next/navigation';
import './site.css'; import './makers.css'; import './this-menu.css'; import { Dialog, Menu, Search, X, useMounted, useWindow, windowOpen } from './parts'; import { Logo } from './logo'; import { GitHubLink, GitHubLogo, XLink, XLogo } from './coin'; import { stopMaking, useMaker } from '@/lib/maker'; import { opened } from '@/lib/opened'; import { allChains, app, begin, chain, cut, height, num, soon, useLive, type Template } from '@/lib/chains'; import { useOpen } from '@/lib/this';

type SiteCtx = { source: boolean; setSource: (v: boolean) => void; note: (t: string) => void };
const Ctx = createContext<SiteCtx>(null as unknown as SiteCtx); export const useSite = () => useContext(Ctx);
const NAV = [['/discover', 'Discover'], ['/chains', 'Chains'], ['/apps', 'Apps'], ['/build', 'Build'], ['/rankings', 'Rankings'], ['/docs', 'Docs']] as const, GO = 'Launch a coin';
export const DOCS: [string, string][] = [['why', 'Why does a coin need its own chain?'], ['wall', 'The Wall'], ['crown', 'The Crown'], ['island', 'The Island'], ['arena', 'The Arena'], ['names', 'Names'], ['build', 'Build an app'], ['votes', 'Votes'], ['making-blocks', 'Making blocks'], ['what-is-a-chain', 'What is a chain'], ['coin', 'Launching a coin'], ['launch', 'Starting a chain'], ['actions', 'What an action is'], ['fuel', 'Fuel'], ['quantum', 'Quantum-safe signatures'], ['check', 'How the check works'], ['who-runs-it', 'Who runs the chain'], ['forking', 'Forking a chain'], ['connect', 'Connecting from code'], ['apps', 'How apps are built'], ['limits', 'Limits'], ['download', 'Download your chain'], ['quiet', 'If a chain goes quiet'], ['next', 'What is in development'], ['risks', 'Security and risks'], ['open-source', 'Open source we use'], ['independence', 'Independence']];

/** the honest sentence about who does what today */
export const STAGE = `Produced by ${BRAND.name}, checked by anyone in their browser`;
const HINT = 'fork.hint.code', BEHIND = 'See what’s really behind this page.';
/** one switch: every part of the page turns around and shows its code. The first time there is a small hint next to it, once */
function ShowCode() {
  const { source, setSource } = useSite(), path = usePathname(), [hint, setHint] = useState(false), opening = path === '/' || path === '/inside';
  const done = useCallback(() => { setHint(false); try { localStorage.setItem(HINT, '1'); } catch { /* storage is off */ } }, []);
  // it waits until the page has settled, and on the first page until the opening is over
  useEffect(() => { if (hint) return; let seen = true; try { seen = !!localStorage.getItem(HINT); } catch { /* storage is off */ } if (seen) return; const t = setTimeout(() => setHint(true), opening && !opened() ? 5200 : 1600); return () => clearTimeout(t); }, [opening, hint]);
  // any tap puts it away, but not one in the first moment, when nobody has read it yet
  useEffect(() => { if (!hint) return; if (source) { done(); return; } const t = setTimeout(() => addEventListener('pointerdown', done, { once: true }), 1200), z = setTimeout(done, 12000); return () => { clearTimeout(t); clearTimeout(z); removeEventListener('pointerdown', done); }; }, [hint, source, done]);
  // where it hangs below the header it steps back as soon as the page moves, so it never lies on a text
  const [down, setDown] = useState(false); useEffect(() => { if (!hint) return; const f = () => setDown(scrollY > 12); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, [hint]);
  return <span className="showcode">{hint && <span className="sc-hint" role="status" data-down={down || undefined}>{BEHIND}</span>}<button className="sc-btn" role="switch" aria-checked={source} title={`${BEHIND} Or press S`} onClick={() => setSource(!source)}><span>Show the code</span><i aria-hidden /></button></span>;
}
/** true when the server says that holders make the blocks of our first chain. Until then nothing on the page speaks about it */
const useHolders = () => { useLive(); const m = useMounted(); return m && !!chain(SLUG)?.holders; };
const MAKE = ['/make', 'Make blocks'] as const, THIS = ['/this', 'Fork This'] as const;
/** true when the first chain takes its coin as gas */
const useGas = () => { useLive(); const m = useMounted(); return m && !!chain(SLUG)?.gas; };
function Nav({ on, onClick }: { on: (h: string) => 'page' | undefined; onClick?: () => void }) { const h = useHolders(), t = useOpen(); return <>{[...(t ? [THIS] : []), ...NAV, ...(h ? [MAKE] : [])].map(([to, t]) => <Link key={to} href={to} aria-current={on(to)} onClick={onClick}>{t}</Link>)}</>; }
/** who makes the blocks, for the foot of every page */
const Stage = () => <>{useHolders() ? `Blocks of the ${BRAND.name} chain are made by $${BRAND.ticker} holders, all others by ${BRAND.name}. Anyone can check them in their browser` : STAGE}</>;
/** a quiet sign while this tab makes blocks */
function Making({ path }: { path: string }) { const m = useMaker(); if (!m.on || path === '/make') return null; return <div className="mk-sign"><Link href="/make"><i aria-hidden />{m.step === 'out' ? 'Your turn is paused' : m.step === 'engine' || m.step === 'blocks' ? 'Getting ready to make blocks' : `Making blocks, ${num(m.made)} so far`}</Link><button onClick={stopMaking}>Stop</button></div>; }
function Finder({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), router = useRouter(), live = useLive(), posts = useOpen();
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase(), o: { kind: string; t: string; d: string; to: string }[] = [], all = allChains(); for (const c of all) if (!s || c.name.toLowerCase().includes(s) || c.slug.includes(s) || c.ticker?.toLowerCase() === s) o.push({ kind: 'Chain', t: c.name, d: `block ${num(height(c))}`, to: '/c/' + c.slug });
    if (s) for (const c of all) for (const id of c.apps) { const a = app(id); if (a && !soon(a.template as Template) && `${a.name} ${c.slug}`.toLowerCase().includes(s)) o.push({ kind: 'App', t: a.name, d: 'on ' + c.name, to: '/apps/' + id }); }
    const n = s.match(/^(?:([a-z0-9-]+)\s+)?(?:block\s*)?([\d,]+)$/); if (n) { const c = (n[1] && chain(n[1])) || chain(SLUG), k = Number(n[2].replace(/,/g, '')); if (c && k > 0 && k <= height(c)) o.unshift({ kind: 'Block', t: `Block ${num(k)}`, d: 'on ' + c.name, to: `/c/${c.slug}/block/${k}` }); }
    const raw = q.trim(); if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(raw)) o.unshift({ kind: 'Action', t: cut(raw, 8), d: 'on ' + SLUG, to: `/c/${SLUG}/tx/${raw}` }); else if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) o.unshift({ kind: 'Address', t: cut(raw, 6), d: 'on ' + SLUG, to: `/c/${SLUG}/address/${raw}` });
    if (s) for (const [id, t] of DOCS) if (t.toLowerCase().includes(s)) o.push({ kind: 'Docs', t, d: '', to: '/docs#' + id }); for (const [to, t] of [['/launch', GO], ['/flywheel', 'Flywheel'], ...(posts ? [THIS] : []), ...(chain(SLUG)?.gas ? [['/fuel', 'Fuel']] : []), ...NAV]) if (s && t.toLowerCase().includes(s)) o.push({ kind: 'Page', t, d: '', to }); return o.slice(0, 9);
  }, [q, live, posts]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (to?: string) => { if (to) { onClose(); router.push(to); } };
  return <Dialog title="Search" onClose={onClose}><input data-first className="field" role="combobox" aria-expanded="true" aria-controls="hits" placeholder="Chain, block, action, address, app" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(hits.length - 1, a + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); } if (e.key === 'Enter') go(hits[at]?.to); }} />
    <ul id="hits" role="listbox" aria-label="Results" style={{ marginTop: 12, minHeight: 200 }}>{hits.map((h, i) => <li key={h.to + i} role="option" aria-selected={i === at}><button onPointerMove={() => setAt(i)} onClick={() => go(h.to)} style={{ width: '100%', display: 'flex', gap: 12, padding: '11px 12px', background: i === at ? 'var(--ink)' : 'none', color: i === at ? 'var(--on-ink)' : 'inherit', borderRadius: 2 }}><span style={{ fontWeight: 500 }}>{h.t}</span><span style={{ opacity: .7 }}>{h.d}</span><span style={{ marginLeft: 'auto', opacity: .7, fontSize: 14 }}>{h.kind}</span></button></li>)}{!hits.length && <li className="soft" style={{ padding: 12 }}>Nothing here has that name. Try a chain, or a block number.</li>}</ul></Dialog>;
}
function MenuWindow({ onClose, onFind, on }: { onClose: () => void; onFind: () => void; on: (h: string) => 'page' | undefined }) {
  const ref = useRef<HTMLDivElement>(null), { source, setSource } = useSite(), gas = useGas(); useWindow(ref, onClose);
  // a phone that is turned, or a window that grows, gets the normal header back
  useEffect(() => { const m = matchMedia('(min-width:1081px)'), f = () => { if (m.matches) onClose(); }; m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [onClose]);
  return <div className="menu" ref={ref} role="dialog" aria-modal="true" aria-label="Menu"><div className="menu-top"><Link href="/" onClick={onClose}><Logo /></Link><button className="icon" aria-label="Close menu" data-first onClick={onClose}><X /></button></div><nav aria-label="Main"><Nav on={on} onClick={onClose} /></nav><div className="menu-do"><Link className="btn big" href="/launch" onClick={onClose}>{GO}</Link>{gas && <Link className="btn alt" href="/fuel" onClick={onClose}>Fuel</Link>}<Link className="btn alt" href="/me" onClick={onClose}>Your things</Link><button className="btn alt" onClick={onFind}><Search />Search</button><button className="menu-code" role="switch" aria-checked={source} onClick={() => { setSource(!source); onClose(); }}><span><b>Show the code</b><small>{BEHIND}</small></span><i aria-hidden /></button></div></div>;
}
export function Site({ children }: { children: ReactNode }) {
  const [source, setSource] = useState(false), [open, setOpen] = useState<'find' | 'menu' | null>(null), [notes, setNotes] = useState<{ id: number; t: string }[]>([]), path = usePathname(), posts = useOpen();
  useEffect(() => { begin(); }, []);
  useEffect(() => { setOpen(null); }, [path]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen('find'); return; } const t = e.target as HTMLElement; if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || windowOpen() || document.querySelector('.star[data-full]') || t.closest?.('input,textarea,select,[contenteditable],[role=dialog],[role=textbox]')) return; if (e.key.toLowerCase() === 's') setSource((s) => !s); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const note = useCallback((t: string) => { const id = Date.now() + Math.random(); setNotes((n) => [...n.slice(-2), { id, t }]); setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), 3600); }, []);
  const close = useCallback(() => setOpen(null), []), nref = useRef<HTMLDivElement>(null);
  // short notes always show on top, also above a window or an app in full screen
  useEffect(() => { const e = nref.current; if (!e || !('showPopover' in e)) return; if (e.hasAttribute('popover')) { e.hidePopover(); e.removeAttribute('popover'); } if (notes.length) { e.setAttribute('popover', 'manual'); e.showPopover(); } }, [notes]);
  const v = useMemo<SiteCtx>(() => ({ source, setSource, note }), [source, note]);
  const on = (h: string) => (path === h || path.startsWith(h + '/') || (h === '/chains' && path.startsWith('/c/')) || (h === '/discover' && path.startsWith('/coin/')) ? 'page' : undefined);
  return <Ctx.Provider value={v}>
    <a href="#main" className="sr">Skip to content</a>
    <header className="head"><div className="wrap"><Link href="/" aria-label={`${BRAND.name}, home`}><Logo /></Link><nav className="nav" aria-label="Main"><Nav on={on} /></nav>
      <div className="right"><ShowCode /><XLink /><GitHubLink /><button className="icon find" aria-label="Search" title="⌘K" onClick={() => setOpen('find')}><Search /></button><Link href="/launch" className="btn sm go" aria-current={on('/launch')}><span>Launch</span><span className="go-w"> a coin</span></Link><button className="icon burger" aria-label="Open menu" onClick={() => setOpen('menu')}><Menu /></button></div></div></header>
    <div className="mainline" aria-hidden />
    <main id="main">{children}</main>
    <footer className="foot"><div className="wrap"><p>Every chain has its own blocks and its own rules. <Stage />. Nothing on them can be sold.</p><nav aria-label="Footer">{posts && <Link href="/this">Fork This</Link>}<Link href="/flywheel">Flywheel</Link><Link href="/docs">Docs</Link><Link href="/terms">Terms</Link><Link href="/status">Status</Link>{X_URL && <a href={X_URL} target="_blank" rel="noreferrer" aria-label="Fork on X"><XLogo /></a>}{GITHUB_URL && <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="The code of Fork on GitHub"><GitHubLogo /></a>}</nav></div></footer>
    {open === 'find' && <Finder onClose={close} />}
    {open === 'menu' && <MenuWindow onClose={close} onFind={() => setOpen('find')} on={on} />}
    <Making path={path} />
    <div className="notes" role="status" aria-live="polite" ref={nref}>{notes.map((n) => <div key={n.id} className="note">{n.t}</div>)}</div>
  </Ctx.Provider>;
}
