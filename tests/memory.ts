/** as much of IndexedDB as src/lib/key.ts uses, in memory. Transactions that write run one after the other, like in a browser */
export class Memory {
  all = new Map<string, unknown>(); private line: Promise<void> = Promise.resolve(); put(k: string, v: unknown) { this.all.set(k, v); }
  open() {
    const o: Record<string, unknown> = {}; const db = { close() {}, transaction: () => { const t: Record<string, () => void> = {}, asked: (() => void)[] = []; const store = { get: (k: string) => { const r: Record<string, unknown> = {}; asked.push(() => { r.result = this.all.get(k); (r.onsuccess as () => void)?.(); }); return r; }, put: (v: unknown, k: string) => { this.all.set(k, v); return {}; } }; this.line = this.line.then(async () => { await new Promise((ok) => setTimeout(ok)); for (const f of asked) f(); t.oncomplete?.(); }); return Object.assign(t, { objectStore: () => store }); } };
    o.result = db; setTimeout(() => (o.onsuccess as () => void)?.()); return o;
  }
}
