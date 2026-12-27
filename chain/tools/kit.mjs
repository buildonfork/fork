// For tests and the stand only: a pretend Solana, people with throwaway keys, and the server in a process of its own.
import { spawn } from 'node:child_process'; import { generateKeyPairSync, sign } from 'node:crypto'; import { createServer } from 'node:http'; import { fileURLToPath } from 'node:url';
import { b58, sha } from '../lib/bytes.mjs'; import { holderWords, proofWords } from '../lib/holders.mjs'; import { placeOf } from '../lib/builds.mjs';
export const MINT = '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork', pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const person = () => { const k = generateKeyPairSync('ed25519'), a = k.publicKey.export({ type: 'spki', format: 'der' }).subarray(12); return { k: k.privateKey, a, s: b58(a) }; };
/** every wallet holds 50,000 coins, or what `coins` says */
export function solana(port = 0) {
  const coins = new Map(), s = createServer(async (q, r) => {
    let t = ''; for await (const d of q) t += d; const head = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (q.method === 'OPTIONS') { r.writeHead(200, head); return r.end(); } let m; try { m = JSON.parse(t); } catch { r.writeHead(400); return r.end(); }
    const w = m.params?.[0], n = coins.get(w) ?? 50000, tokenAmount = { amount: String(n * 1e6), decimals: 6, uiAmount: n, uiAmountString: String(n) }, value = [{ pubkey: '1'.repeat(32), account: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { program: 'spl-token', parsed: { type: 'account', info: { mint: MINT, owner: w, tokenAmount } } } } }];
    r.writeHead(200, head); r.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(m.method === 'getTokenAccountsByOwner' ? { result: { context: { slot: 1 }, value } } : { error: { code: -32601, message: 'Method not found' } }) }));
  }); return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok({ coins, url: `http://127.0.0.1:${s.address().port}`, close() { s.closeAllConnections(); s.close(); } })));
}
/** the chain server. `log` grows with everything it says */
export async function server(env, { quiet = true } = {}) {
  const p = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { env: { ...process.env, PORT: '0', TRUST_PROXY: '1', HIDE: '', PRICES: '0', MINT, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }), x = { p, log: '', url: '' };
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { x.log += d; if (!quiet) process.stdout.write(d); }); x.down = () => (p.exitCode !== null || p.signalCode ? Promise.resolve() : new Promise((r) => { p.on('exit', r); p.kill('SIGTERM'); })); x.kill = () => new Promise((r) => { p.on('exit', r); p.kill('SIGKILL'); });
  for (let i = 0; ; i++) { x.url ||= x.log.match(/listening on (\S+)/)?.[1] ?? ''; if (x.url && (await (await fetch(x.url + '/health')).json()).ready) return x; if (p.exitCode !== null || i > 1200) throw new Error('the server did not start: ' + x.log); await pause(50); }
}
let count = 0;
/** a signed action. app = the name of an old app, or the id of a new one */
export function action(p, chainId, app, data) {
  const at = /^[0-9a-f]{64}$/.test(app) ? placeOf(app) : { program: sha('fork app ' + app), state: sha('fork state ' + app) }, n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(Date.now()) * 1000n + BigInt(count++ % 1000));
  const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), p.a, at.state, at.program, Buffer.from(chainId, 'hex').subarray(0, 24), n, Buffer.from([1, 2, 2, 0, 1, data.length]), Buffer.from(data)]); return Buffer.concat([Buffer.from([1]), sign(null, m, p.k), m]);
}
/** what one visitor can do. Everybody has an address of their own */
export function visitor(url, p = person(), ip = `10.${(count >> 8) & 255}.${count++ & 255}.1`) {
  const v = { p, tag: '', wallet: person(), url };
  v.call = async (path, body) => { const h = { 'content-type': 'application/json', 'x-real-ip': ip }, r = await fetch(v.url + path, body === undefined ? { headers: h } : { method: 'POST', headers: h, body: JSON.stringify(body) }); return { s: r.status, b: await r.json(), h: r.headers }; };
  v.act = async (slug, app, data) => { v.id ??= (await v.call(`/c/${slug}`)).b.id; const id = slug === 'fork' ? v.id : (await v.call(`/c/${slug}`)).b.id; return v.call(`/c/${slug}/act`, { tx: action(p, id, app, data).toString('base64') }); };
  v.signIn = async () => { const at = Date.now(), w = v.wallet, sg = (k, t) => sign(null, Buffer.from(t), k).toString('base64'), r = await v.call('/c/fork/holder', { wallet: w.s, key: p.s, at, sig: sg(w.k, holderWords(w.s, p.s, at)), proof: sg(p.k, proofWords(w.s, at)) }); if (r.s !== 200) throw new Error(JSON.stringify(r.b)); v.tag = r.b.tag; return r.b; };
  v.vote = (ballot, n, yes) => { const b = Buffer.alloc(22); b[0] = 2; b.writeUInt32LE(n, 1); b[5] = yes ? 1 : 0; Buffer.from(v.tag, 'hex').copy(b, 6); return v.act('fork', ballot, b); };
  return v;
}
