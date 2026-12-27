import type { Anchor } from './anchor'; import { checkBurn, type Checked, type GasChain } from './burn'; import { readAct, type Data } from './wire';
/** The check in the browser. public/check-worker.js runs the same engine.wasm as the server and does every block again. */
export const CHAIN_URL = (process.env.NEXT_PUBLIC_CHAIN_URL || 'http://127.0.0.1:4700').replace(/\/+$/, '');
export type Wrong = { /** the block */ n: number; /** the number the engine gives, 1 to 9. 9: a file of a new app is missing or is not the right one, say names which */ code: number; say: string };
/** n: the block, on the chain called slug (first the line it left, then its own). checked: how many are done. of: how many there are in all */
export type Progress = { n: number; of: number; checked: number; slug: string; ok: boolean; hash: string; /** for this one block */ ms: number; wrong?: Wrong };
export type Result = { ok: boolean; checked: number; wrong?: Wrong; ms: number; /** sha256 of the engine file this browser ran */ engineHash: string; /** the quantum-safe signatures it found: since which block, and how many keys. null: this chain has none */ quantum?: { since: number; keys: number } | null; /** the block of this chain that the server says stands in Solana, the hash this browser worked out for it, and the id of the chain. null: none yet */ anchor?: (Anchor & { mine: string; id: string }) | null; /** new apps whose files were compared with their fingerprints */ apps: AppFiles };
/** names: the apps. files: how many files in all (program, card, page, source text). gone: apps whose card was removed together with the post in it, so only their program could be compared */
export type AppFiles = { names: string[]; files: number; gone: string[] };
export type CheckOptions = {
  onProgress?: (p: Progress) => void; onEngine?: (e: { engineHash: string; bytes: number }) => void;
  /** with this, the check goes on after the result and does every new block too, until signal stops it */
  onLive?: (p: Progress) => void;
  /** every fuel action, in the order of the blocks, as soon as its block is right. Give them to a BurnCheck */
  onFuel?: (f: FuelAction) => void;
  /** every time the files of one more new app were found right */
  onApp?: (a: AppFiles) => void;
  /** a new block could not be checked, for example because the server does not answer. That says nothing about the block. It is tried again with the next one, and onLive tells when it worked */
  onStuck?: (say: string) => void;
  signal?: AbortSignal;
  /** flips one bit in one block, only in this browser, to show that cheating is caught. A byte below 0 counts from the end */
  tamper?: { n: number; byte: number };
};
/** Does the whole chain again. Rejects only when the check could not run (no server, stopped); a wrong block is a result. */
export function checkChain(slug: string, o: CheckOptions = {}): Promise<Result> {
  return new Promise((done, fail) => {
    const stopped = () => new DOMException('The check was stopped.', 'AbortError'); if (o.signal?.aborted) return fail(stopped());
    let apps: AppFiles = { names: [], files: 0, gone: [] }; const w = new Worker('/check-worker.js'), end = () => { w.terminate(); o.signal?.removeEventListener('abort', stop); }, stop = () => { end(); fail(stopped()); }; o.signal?.addEventListener('abort', stop);
    w.onerror = () => { end(); fail(new Error('The check could not start in this browser.')); };
    w.onmessage = ({ data }) => {
      const { kind, ...d } = data; if (kind === 'engine') o.onEngine?.(d); else if (kind === 'progress') o.onProgress?.(d); else if (kind === 'fuel') o.onFuel?.(d); else if (kind === 'app') { apps = { names: [...apps.names, d.name], files: apps.files + d.files, gone: d.gone ? [...apps.gone, d.name] : apps.gone }; o.onApp?.(apps); } else if (kind === 'stuck') o.onStuck?.(d.say); else if (kind === 'live') { o.onLive?.(d); if (!d.ok) end(); }
      else if (kind === 'failed') { end(); fail(new Error(d.say)); } else if (kind === 'done') { if (!d.ok || !o.onLive) end(); done({ ...d, apps }); }
    };
    w.postMessage({ slug, base: CHAIN_URL, tamper: o.tamper, follow: !!o.onLive });
  });
}

/** a fuel action out of a block this browser did again. slug and id: the chain it was made on, which can be a parent */
export type FuelAction = { n: number; slug: string; id: string; raw: Uint8Array };
export type BurnRow = { n: number; slug: string; sig: string; key: string; /** base units */ amount: string; /** wait: not asked yet. unknown: could not be asked, which is not the same as right */ state: 'wait' | 'right' | 'wrong' | 'unknown'; why: string };
export type BurnSum = { of: number; /** asked, whatever came out */ asked: number; right: number; wrong: BurnRow[]; unknown: BurnRow[]; rows: BurnRow[] };
const AT_ONCE = 4;
/** Looks every burn up on Solana, from this browser, at most four at a time. Which coin is the gas comes from the blocks too, not from the server's page. */
export class BurnCheck {
  private rows: (BurnRow & { x: GasChain; data: Data })[] = []; private mint = ''; private going = false; private open = 0;
  constructor(private tell: (s: BurnSum) => void, private signal?: AbortSignal, private look: (x: GasChain, act: { data: Data }) => Promise<Checked> = checkBurn) {}
  add(f: FuelAction): void {
    const d = readAct(f.raw)?.data; if (d?.gas) { this.mint = String(d.mint); return; }
    const x = { id: f.id, slug: f.slug, gas: this.mint ? { mint: this.mint } : null }; this.rows.push(d ? { n: f.n, slug: f.slug, sig: String(d.burn), key: String(d.key), amount: String(d.amount), state: 'wait', why: '', x, data: d } : { n: f.n, slug: f.slug, sig: '', key: '', amount: '0', state: 'wrong', why: 'This fuel action cannot be read.', x, data: {} }); if (this.going) { this.say(); this.next(); }
  }
  /** begins when the blocks are right */
  start(): void { this.going = true; this.say(); this.next(); }
  /** asks once more for those that could not be asked */
  again(): void { for (const r of this.rows) if (r.state === 'unknown') { r.state = 'wait'; r.why = ''; } this.start(); }
  private busy = new Set<BurnRow>();
  private next(): void {
    while (this.open < AT_ONCE && !this.signal?.aborted) {
      const r = this.rows.find((q) => q.state === 'wait' && !this.busy.has(q)); if (!r) return; this.busy.add(r); this.open++;
      void this.look(r.x, { data: r.data }).catch((): Checked => ({ ok: null, why: 'This burn could not be looked up.' })).then((c) => { this.open--; this.busy.delete(r); r.state = c.ok ? 'right' : c.ok === null ? 'unknown' : 'wrong'; r.why = c.ok ? '' : c.why; this.say(); this.next(); });
    }
  }
  private say(): void { if (this.signal?.aborted) return; const rows = this.rows.map(({ x: _x, data: _d, ...r }) => r), is = (s: BurnRow['state']) => rows.filter((r) => r.state === s); this.tell({ of: rows.length, asked: rows.length - is('wait').length, right: is('right').length, wrong: is('wrong'), unknown: is('unknown'), rows }); }
}
