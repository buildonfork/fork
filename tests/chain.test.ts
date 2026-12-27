import { createHash } from 'node:crypto'; import { describe, expect, it, vi } from 'vitest';
import { sha256 } from '../src/lib/sha256'; import { BrowserChain, firstBroken, hashOf } from '../src/lib/browser-chain';
describe('sha256', () => { it('matches Node for 2,000 texts of every length', () => { for (let i = 0; i < 2000; i++) { const s = 'aé→'.repeat(i % 97) + i + 'x'.repeat(i % 131); expect(sha256(s)).toBe(createHash('sha256').update(s).digest('hex')); } }); });
describe('the chain in the hero', () => {
  const run = (n: number) => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] }); vi.stubGlobal('document', { hidden: false }); const c = new BrowserChain(); c.start('toastchain'); vi.advanceTimersByTime(n * 1000); c.stop(); vi.useRealTimers(); return c; };
  it('links every block to the one before', () => { const c = run(20); expect(c.blocks.length).toBe(21); expect(firstBroken(c.blocks)).toBe(-1); c.blocks.forEach((b, i) => { expect(b.hash).toBe(hashOf(b)); if (i) expect(b.parent).toBe(c.blocks[i - 1].hash); }); });
  it('notices one changed letter and can be put right', () => { const c = run(12), h = c.blocks[4].hash; const r = c.tamper(4)!; expect(r.before).not.toBe(r.after); expect(c.blocks[4].hash).not.toBe(h); expect(c.broken).toBe(5); c.heal(); expect(c.broken).toBe(-1); expect(c.blocks[4].hash).toBe(h); });
});
