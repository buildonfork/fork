'use client';
import { useSyncExternalStore } from 'react';
import { ask, begin, bringKey, chain, hear, openChain, watch } from './chains'; import { CHAIN_URL } from './config'; import { again, holder, onHolder, signOut } from './holder'; import { theKey } from './key';
/** Making blocks in this browser. The work is in public/maker-worker.js; this file starts it, keeps what it says, and belongs to the tab, so it goes on when the page changes. */
export type MakerState = { on: boolean; step: 'off' | 'engine' | 'blocks' | 'wait' | 'turn' | 'out'; done: number; of: number; /** newest block this browser checked */ n: number; checked: number; /** blocks since it was started */ made: number; lastMade: number; online: number; say: string; wrong?: { n: number; say: string } };
export type Makers = { min: number; mint: string; online: { key: string; name: string; made: number; since: number }[]; turn: { n: number; key: string; name: string; tries: number } | null; thrown: { n: number; key: string; name: string; why: string; time: number; by: string }[]; top: { key: string; name: string; made: number }[]; holders: number; fork: number };
const OFF: MakerState = { on: false, step: 'off', done: 0, of: 0, n: 0, checked: 0, made: 0, lastMade: 0, online: 0, say: '' };
let state = OFF, worker: Worker | null = null, run = 0, unwatch: (() => void) | null = null; const subs = new Set<() => void>();
const set = (d: Partial<MakerState>) => { state = { ...state, ...d }; subs.forEach((f) => f()); };
const listen = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useMaker(): MakerState { return useSyncExternalStore(listen, () => state, () => OFF); }

// A phone turns its screen off after a moment without a touch, and then the browser puts the page to sleep and every turn would be late.
// So the screen stays on while this page is open and makes blocks. The browser takes that back whenever the page is hidden, so it is asked for again.
type Lock = { release(): Promise<void> }; let lock: Lock | null = null; const free = (l: Lock | null) => void l?.release().catch(() => {});
async function awake() { if (!worker || document.hidden || !matchMedia('(pointer: coarse)').matches) return; try { const l = (await (navigator as unknown as { wakeLock?: { request(k: 'screen'): Promise<Lock> } }).wakeLock?.request('screen')) ?? null; free(lock); lock = worker ? l : (free(l), null); } catch { /* not allowed, for example when the battery is low */ } }
/** the page is on the screen again */
const back = () => { if (document.hidden) return; worker?.postMessage({ back: true }); void awake(); };
function end(d: Partial<MakerState>) { run++; worker?.terminate(); worker = null; unwatch?.(); unwatch = null; document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); free(lock); lock = null; set({ on: false, step: 'off', online: 0, ...d }); }

/** starts, or throws a plain sentence. What happens then is in useMaker() */
export async function startMaking(slug = 'fork'): Promise<void> {
  if (state.on) return; if (!holder()) throw new Error('Sign in with your wallet first.'); const mine = ++run; set({ ...OFF, on: true, step: 'engine', say: 'Loading the engine.' });
  try {
    const key = await theKey(); if (mine !== run) return; if (holder()?.key !== key.address) throw new Error('Sign in with your wallet first.');
    // the chain has to know the quantum-safe key before it signs a block
    await bringKey(await openChain(slug)); if (mine !== run) return;
    const w = (worker = new Worker('/maker-worker.js')), here = () => worker === w; w.onerror = (e) => { e.preventDefault(); if (here()) end({ say: 'Making blocks could not start in this browser.' }); };
    w.onmessage = async ({ data }) => {
      if (!here()) return; const { again: more, stop, ask: person, ...d } = data as Partial<MakerState> & { again?: boolean; stop?: boolean; ask?: boolean };
      if (stop) { end(d); if (person) signOut(); return; } if (!more) return set(d);
      // the server forgot the sign in: it gets the kept one once more, and only then the person is asked
      for (;;) try { await again(slug); if (here()) w.postMessage({ go: true }); return; } catch (e) { if (!here()) return; const say = (e as Error).message, s = (e as { status?: number }).status; if (s === 401 || s === 403 || !holder()) return end({ say }); set({ say }); await new Promise((ok) => setTimeout(ok, 5000)); if (!here()) return; }
    };
    unwatch = onHolder(() => { if (here() && !holder()) end({ say: 'Sign in with your wallet again to make blocks.' }); }); document.addEventListener('visibilitychange', back); window.addEventListener('pageshow', back); void awake();
    w.postMessage({ slug, base: CHAIN_URL, key });
  } catch (e) { if (mine === run) end({ say: '' }); throw e; }
}
export function stopMaking(): void { if (state.on) end({ say: '' }); }

// ---- who makes them
type Room = { v: Makers | null; subs: Set<() => void>; stop: (() => void) | null; join: (f: () => void) => () => void; read: () => Makers | null }; const rooms = new Map<string, Room>();
function room(slug: string): Room { let r = rooms.get(slug); if (!r) { const q: Room = (r = { v: null, subs: new Set(), stop: null, read: () => q.v, join: (f) => { q.subs.add(f); q.stop ??= open(slug, q); return () => { q.subs.delete(f); if (!q.subs.size) { q.stop?.(); q.stop = null; } }; } }); rooms.set(slug, r); } return r; }
function open(slug: string, r: Room) {
  begin(); let busy = false; const put = (v: Makers) => { r.v = v; r.subs.forEach((f) => f()); };
  const load = async () => { const x = chain(slug); if (x) watch(x); if (busy || (document.hidden && r.v)) return; busy = true; try { put((await (await ask(`/c/${slug}/makers`)).json()) as Makers); } catch { /* the old answer stays */ } finally { busy = false; } };
  const quiet = hear(slug, (kind, d) => {
    if (!r.v) return; const v = r.v, n = Number(d.n), key = String(d.key ?? ''), name = String(d.name ?? '');
    if (kind === 'turn') put({ ...v, turn: { n, key, name, tries: v.turn?.n === n ? v.turn.tries + 1 : 1 } });
    else if (kind === 'thrown') put({ ...v, thrown: [{ n, key, name, why: String(d.why), time: Number(d.time), by: '' }, ...v.thrown.filter((t) => t.n !== n || t.key !== key)].slice(0, 20) });
    else { const by = String(d.maker ?? ''); put({ ...v, turn: v.turn && v.turn.n > n ? v.turn : null, thrown: v.thrown.map((t) => (t.n === n ? { ...t, by } : t)), holders: v.holders + (by ? 1 : 0), fork: v.fork + (by ? 0 : 1) }); }
  });
  void load(); const t = setInterval(load, 5000); return () => { clearInterval(t); quiet(); };
}
/** who is here, whose turn it is, what was thrown away. The list every 5 seconds, turns and thrown blocks at once */
export function useMakers(slug: string): Makers | null { const r = room(slug); return useSyncExternalStore(r.join, r.read, () => null); }
