import { replay, type M } from '@/lib/chess'; import type { Level } from './engine'; import type { Ask } from './worker';
/** asks the opponent for a move. The answer comes later, from a worker. Without a worker the page thinks itself, a little less deep */
let w: Worker | null = null, off = false, id = 0; const open = new Map<number, (m: M) => void>();
async function here(q: Ask): Promise<M> { const { think } = await import('./engine'), r = replay(q.line.join(' ')); return r && !r.end ? think(r.g, q.level, q.seed, q.line, 5000) : 0; }
export function askRival(line: string[], level: Level, seed: number): Promise<M> {
  const q: Ask = { id: ++id, line, level, seed }; if (!w && !off) { try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.addEventListener('message', (e: MessageEvent<{ id: number; m: M }>) => { open.get(e.data.id)?.(e.data.m); open.delete(e.data.id); }); w.addEventListener('error', () => { off = true; w = null; }); } catch { off = true; } }
  if (!w) return here(q); return new Promise<M>((ok) => { const late = setTimeout(() => { open.delete(q.id); void here(q).then(ok); }, 6000); open.set(q.id, (m) => { clearTimeout(late); ok(m); }); w!.postMessage(q); });
}
