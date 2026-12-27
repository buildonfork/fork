import { sha256 } from './sha256';
/** The small chain in the hero. It really runs, inside the visitor's browser. Every block holds the hash of the one before it. */
export type Action = { kind: 'message'; text: string } | { kind: 'rule'; key: 'block_time'; from: number; to: number };
export type Block = { n: number; time: number; chain: string; actions: Action[]; parent: string; hash: string; ms: number };
export const ZERO = '0'.repeat(64);
/** exactly what gets hashed */
export const body = (b: Pick<Block, 'n' | 'time' | 'chain' | 'actions' | 'parent'>) => JSON.stringify({ n: b.n, time: b.time, chain: b.chain, actions: b.actions, parent: b.parent });
export const hashOf = (b: Parameters<typeof body>[0]) => sha256(body(b));
/** number of the first block that no longer fits, or -1 */
export function firstBroken(blocks: Block[]) { for (let i = 0; i < blocks.length; i++) { const b = blocks[i]; if (hashOf(b) !== b.hash) return b.n; if (i && b.parent !== blocks[i - 1].hash) return b.n; } return -1; }
const KEY = 'fork.my-chain', KEEP = 240;

export class BrowserChain {
  name = ''; blocks: Block[] = []; blockTime = 1; pending: Action[] = []; broken = -1; private saved: { i: number; b: Block } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null; private next = 0; private subs = new Set<() => void>(); version = 0;
  onBlock?: (b: Block) => void;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  private emit() { this.version++; this.subs.forEach((f) => f()); }
  get running() { return this.name !== ''; }
  get last(): Block | undefined { return this.blocks[this.blocks.length - 1]; }
  start(name: string) { this.stop(); this.name = name; this.blocks = []; this.pending = []; this.blockTime = 1; this.broken = -1; this.saved = null; this.make(); this.loop(); }
  restore(): boolean { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (!s?.name || !Array.isArray(s.blocks) || firstBroken(s.blocks) !== -1) return false; this.name = s.name; this.blocks = s.blocks; this.blockTime = s.blockTime; this.emit(); return true; } catch { return false; } }
  resume() { if (this.running && !this.timer) this.loop(); }
  forget() { this.stop(); this.name = ''; this.blocks = []; this.broken = -1; this.saved = null; try { localStorage.removeItem(KEY); } catch { /* storage is off */ } this.emit(); }
  private save() { if (this.broken === -1) try { localStorage.setItem(KEY, JSON.stringify({ name: this.name, blocks: this.blocks.slice(-KEEP), blockTime: this.blockTime })); } catch { /* storage is off */ } }
  private make() {
    const t0 = performance.now(), p = this.last, b = { n: p ? p.n + 1 : 0, time: Date.now(), chain: this.name, actions: this.pending, parent: p ? p.hash : ZERO }, hash = hashOf(b), full: Block = { ...b, hash, ms: performance.now() - t0 };
    this.pending = []; this.blocks.push(full); if (this.blocks.length > KEEP) this.blocks.shift(); this.save(); this.onBlock?.(full); this.emit();
  }
  /** a steady clock: each beat is planned from the last one, so delays never add up */
  private loop() { this.next = performance.now() + this.blockTime * 1000; const go = () => { const now = performance.now(); if (now - this.next > 3000) this.next = now; if (this.broken === -1 && !document.hidden) this.make(); this.next += this.blockTime * 1000; this.timer = setTimeout(go, Math.max(0, this.next - performance.now())); }; this.timer = setTimeout(go, this.blockTime * 1000); }
  stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  write(text: string) { this.pending.push({ kind: 'message', text: text.slice(0, 60) }); this.emit(); }
  setBlockTime(v: number) { v = Math.min(5, Math.max(0.2, Math.round(v * 10) / 10)); if (v === this.blockTime || !Number.isFinite(v)) return; this.pending.push({ kind: 'rule', key: 'block_time', from: this.blockTime, to: v }); this.blockTime = v; if (this.timer) { this.stop(); this.loop(); } this.emit(); }
  /** change one letter in an old block, exactly what a cheater would do */
  tamper(n: number): { before: string; after: string } | null {
    const i = this.blocks.findIndex((b) => b.n === n); if (i < 0 || this.broken !== -1) return null; const b = this.blocks[i]; this.saved = { i, b };
    const mi = b.actions.findIndex((a) => a.kind === 'message'), src = mi >= 0 ? (b.actions[mi] as { text: string }).text : b.chain, at = Math.max(0, src.search(/[a-z0-9]/i)), ch = src[at], to = ch.toLowerCase() === 'x' ? 'y' : 'x', after = src.slice(0, at) + to + src.slice(at + 1);
    const fake = mi >= 0 ? { ...b, actions: b.actions.map((a, j) => (j === mi ? { kind: 'message' as const, text: after } : a)) } : { ...b, chain: after };
    this.blocks = this.blocks.slice(); this.blocks[i] = { ...fake, hash: hashOf(fake) }; this.broken = firstBroken(this.blocks); this.emit(); return { before: src, after };
  }
  heal() { if (!this.saved) return; this.blocks = this.blocks.slice(); this.blocks[this.saved.i] = this.saved.b; this.saved = null; this.broken = firstBroken(this.blocks); this.emit(); }
}
let one: BrowserChain | null = null;
export const myChain = () => (one ??= new BrowserChain());
