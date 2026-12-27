import { vi } from 'vitest'; import { sha256Bytes } from '@/lib/sha256'; import { fromB64, fromHex, readAct, toB64, toHex } from '@/lib/wire'; import type { Info } from '@/lib/chains';
/** a tiny stand-in for the chain server. Its blocks have real hashes and real parents, only the engine is missing */
export const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
export const join = (...l: Uint8Array[]) => Uint8Array.from(l.flatMap((b) => [...b]));
export function makeBlock(n: number, time: number, parent: string, txs: Uint8Array[], maker: Uint8Array = new Uint8Array(0)) { const head = new Uint8Array(16), v = new DataView(head.buffer); v.setBigUint64(0, BigInt(n), true); v.setBigInt64(8, BigInt(time), true); const list = join(...txs.flatMap((t) => [u32(t.length), t])), a = join(head, fromHex(parent)), z = new Uint8Array(64).fill(7), hash = sha256Bytes(a, sha256Bytes(list), z, maker); return { hash: toHex(hash), raw: join(a, z, hash, u32(txs.length), list, maker, new Uint8Array(maker.length * 2)) }; }
export class Fake {
  id = toHex(sha256Bytes(new TextEncoder().encode('test'))); blocks: { raw: Uint8Array; hash: string; busy: boolean; time: number }[] = []; streams: Record<string, (e: { data: string }) => void>[] = []; no = ''; /** more fields for Info */ extra: Partial<Info> = {}; /** the key of the browser that makes the next blocks */ maker?: Uint8Array; /** what /fuel, /burn (GET, POST) and /lost answer. A POST gets the signature */ gas: { fuel?: unknown; burn?: unknown; lost?: unknown; post?: (sig: string) => unknown } = {};
  constructor(public slug = 'moss', public first = 1, public parent: Info['parent'] = null) { this.id = toHex(sha256Bytes(new TextEncoder().encode(slug))); }
  get height() { return this.first - 1 + this.blocks.length; }
  get info(): Info { const l = this.blocks[this.blocks.length - 1]; return { slug: this.slug, name: this.slug, ticker: 'MOSS', message: '', by: '11111111111111111111111111111112', born: 1000, blockTime: 1, free: 3, apps: ['crown', 'wall', 'names'], colors: 8, parent: this.parent, id: this.id, settings: '{}', height: this.height, hash: l?.hash ?? this.id, lastTime: l?.time ?? 1000, status: 'live', people: 0, today: 0, quantum: { since: 0, keys: 1, by: '1'.repeat(32) }, actions: this.blocks.filter((b) => b.busy).length, about: '', ...this.extra }; }
  make(...txs: Uint8Array[]) { const n = this.height + 1, time = Date.now() + this.blocks.length, b = makeBlock(n, time, this.blocks[this.blocks.length - 1]?.hash ?? this.id, txs, this.maker); this.blocks.push({ ...b, busy: txs.length > 0, time }); this.send('block', toB64(b.raw)); return n; }
  send(name: string, data: string) { for (const s of this.streams) s[name]?.({ data }); }
}
export function serve(...chains: Fake[]) {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  vi.stubGlobal('window', globalThis); vi.stubGlobal('document', { hidden: false, addEventListener() {} });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const u = new URL(url), [, , slug, what] = u.pathname.split('/'), c = chains.find((q) => q.slug === slug), q = (k: string) => Number(u.searchParams.get(k)); if (u.pathname === '/chains') return json(chains.map((x) => x.info)); if (!c) return json({ error: 'No such chain.' }, 404);
    const some = (f: (n: number, busy: boolean) => boolean) => new Response(join(...c.blocks.filter((b, i) => f(c.first + i, b.busy)).flatMap((b) => [u32(b.raw.length), b.raw])));
    if (what === 'blocks') return some((n) => n >= q('from') && n <= q('to')); if (what === 'actions') return some((n, busy) => busy && n >= q('from'));
    if (what === 'burn' && init?.method === 'POST') { const a = c.gas.post?.(JSON.parse(String(init.body)).sig) as { error?: string }; return json(a, a?.error ? 400 : 200); } if (what === 'fuel' || what === 'burn' || what === 'lost') return json(c.gas[what] ?? { error: 'nothing' }, c.gas[what] ? 200 : 404);
    if (what === 'act') { if (c.no) return json({ error: c.no }, 400); const o = JSON.parse(String(init!.body)) as { tx: string; link?: string }, tx = fromB64(o.tx), link = o.link ? fromB64(o.link) : null; if (!readAct(tx)?.safe || (link && !readAct(link)?.pub)) return json({ error: 'Not an action.' }, 400); return json({ n: link ? c.make(link, tx) : c.make(tx) }); } return json(c.info);
  });
  vi.stubGlobal('EventSource', class { readyState = 1; on: Record<string, (e: { data: string }) => void> = {}; c: Fake; constructor(url: string) { this.c = chains.find((q) => url.includes(`/c/${q.slug}/`))!; this.c.streams.push(this.on); setTimeout(() => this.on.hello?.({ data: JSON.stringify(this.c.info) })); } addEventListener(n: string, f: (e: { data: string }) => void) { this.on[n] = f; } close() { this.readyState = 2; this.c.streams = this.c.streams.filter((s) => s !== this.on); } });
}
export const until = async (f: () => unknown, ms = 5000) => { for (const t = Date.now(); !f(); ) { if (Date.now() - t > ms) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 20)); } };
