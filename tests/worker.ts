import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const PUBLIC = new URL('../public/', import.meta.url);
type Answer = Promise<Response> | Response | Uint8Array | object | number | null;
/** runs one of the workers of public/ in node. serve answers a path: bytes, JSON, a status, or null for a server that cannot be reached */
export class TestWorker {
  static serve: (path: string, init?: RequestInit) => Answer = () => 404; /** an EventSource for tests with a real server */ static Lines: unknown = null; static all: TestWorker[] = [];
  onmessage: ((e: { data: any }) => void) | null = null; onerror: ((e: unknown) => void) | null = null; got: any[] = []; asked: string[] = []; lines: Record<string, (e: { data: string }) => void>[] = []; dead = false; private box: any;
  constructor(file: string, serve = TestWorker.serve, /** hears what is sent */ sent: ((path: string, body: unknown) => void) | null = null) {
    TestWorker.all.push(this); const run = (f: string) => vm.runInContext(readFileSync(new URL('.' + f, PUBLIC), 'utf8'), this.box, { filename: f }), lines = this.lines;
    this.box = vm.createContext({ navigator: {}, crypto, TextEncoder, TextDecoder, performance, setTimeout, clearTimeout, setInterval, clearInterval, atob, btoa, URL, AbortController, /* node wants whole numbers here, a browser rounds */ AbortSignal: { timeout: (ms: number) => AbortSignal.timeout(Math.ceil(ms)) }, importScripts: (...l: string[]) => l.forEach(run),
      postMessage: (d: unknown) => { if (this.dead) return; const data = structuredClone(d); this.got.push(data); this.onmessage?.({ data }); },
      fetch: async (url: string, init?: RequestInit) => { const path = url.replace(/^https?:\/\/[^/]+/, ''); this.asked.push(path); if (init?.body && sent && !path.endsWith('/make')) { sent(path, init.body); return new Response('{}'); } const a = await serve(path, init); if (a === null) throw new TypeError('no line'); return a instanceof Response ? (init?.signal && a.body ? new Response(a.body.pipeThrough(new TransformStream(), { signal: init.signal })) : a) : typeof a === 'number' ? new Response(JSON.stringify({ error: '' }), { status: a }) : a instanceof Uint8Array ? new Response(a as BodyInit) : new Response(JSON.stringify(a)); },
      EventSource: TestWorker.Lines ?? class { readyState = 1; on: Record<string, (e: { data: string }) => void> = {}; constructor() { lines.push(this.on); } addEventListener(n: string, f: (e: { data: string }) => void) { this.on[n] = f; } close() { this.readyState = 2; } } });
    this.box.self = this.box; run(file);
  }
  postMessage(d: unknown) { this.box.onmessage({ data: structuredClone(d) }); }
  terminate() { this.dead = true; }
  async until(kind: string, ms = 20000) { for (const t = Date.now(); ;) { const m = this.got.find((d) => d.kind === kind); if (m) return m; if (Date.now() - t > ms) throw new Error(`no ${kind}: ${JSON.stringify(this.got.slice(-3))}`); await new Promise((r) => setTimeout(r, 10)); } }
}
