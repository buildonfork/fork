import { allTxs, chain, loaded, newApp, type Chain, type Tx } from '@/lib/chains'; import { appProgram } from '@/lib/wire';
/** every action of one app, oldest first, up to the newest block. A fork starts with what its parent had. The list stays the same object until something is added, so React notices */
const all = new Map<string, { id: string; size: number; last: string; of: Map<string, Tx[]> }>(), NONE: Tx[] = [];
export function history(x: Chain, app: string): Tx[] {
  const l = allTxs(x), last = l[l.length - 1]?.id ?? ''; let h = all.get(x.slug); if (!h || h.id !== x.id || h.size !== l.length || h.last !== last) all.set(x.slug, (h = { id: x.id, size: l.length, last, of: new Map() }));
  if (!l.length) return NONE; const own = app.endsWith('-' + x.slug) ? newApp(x, app.slice(0, -x.slug.length - 1)) : undefined, kind = own ? own.id : app.split('-')[0]; let o = h.of.get(kind);
  // an action in a new app only holds the address of the app
  if (!o) { const at = own && appProgram(own.id); h.of.set(kind, (o = l.filter(at ? (t) => t.kind === 'new' && t.data.program === at : (t) => t.kind === kind))); } return o;
}

// ---- slow work in small pieces, one after another, while the browser has nothing else to do
const jobs: (() => boolean)[] = []; let on = false;
const gap = (f: () => void) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(f, { timeout: 250 }); else setTimeout(f, 30); };
const step = () => { const t = performance.now(); while (jobs.length && performance.now() - t < 6) { const j = jobs[0]; if (j()) { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1); } } on = jobs.length > 0; if (on) gap(step); };
/** a job says true when it is finished. Gives back a way to call it off */
export function later(job: () => boolean): () => void { jobs.push(job); if (!on) { on = true; gap(step); } return () => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1); }; }
/** true when the actions of this chain are here. A chain that does not exist yet has none */
export const ripe = (x: Chain) => !chain(x.slug) || loaded(x);
export const grown = (x: Chain) => { if (!ripe(x)) allTxs(x); return ripe(x); };
/** calls done as soon as the actions are here */
export const ripen = (x: Chain, done: () => void) => { let t: ReturnType<typeof setTimeout> | undefined; const f = () => { if (grown(x)) done(); else t = setTimeout(f, 200); }; t = setTimeout(f, 0); return () => clearTimeout(t); };
