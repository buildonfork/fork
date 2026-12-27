// Everything for local work, stops on Ctrl C: a pretend Solana (4790), the chain server (4700) on a copy of the live chain `fork`, the site (4620).
// node tests/holders/stand.mjs [--fresh] [--no-site] [--port 4700] [--burn] [--launch]
// --burn: a real local copy of Solana (surfpool, 8899, never connected to the real one) with a test coin under the address of $FORK. POST 4790/set {wallet, amount} gives a wallet test coins and test SOL.
// --launch: like --burn, and the local copy knows every program of the real Solana, so coins can be launched on Raydium LaunchLab with play money. It only reads from the real one, nothing is ever sent there.
import { spawn } from 'node:child_process'; import { createServer } from 'node:http'; import { connect } from 'node:net'; import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path'; import { homedir } from 'node:os'; import { bundle } from './bundle.mjs';
const A = process.argv.slice(2), ROOT = fileURLToPath(new URL('../..', import.meta.url)), DATA = process.env.STAND_DATA || join(ROOT, 'test-data'), LIVE = 'https://chain.buildonfork.com';
const PORT = A.includes('--port') ? Number(A[A.indexOf('--port') + 1]) : 4700, SITE = !A.includes('--no-site'), LAUNCH = A.includes('--launch'), BURN = LAUNCH || A.includes('--burn'), LOCAL = 'http://127.0.0.1:8899', RPC = 4790, MINT = '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork', TOKENS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const taken = (p) => new Promise((r) => { const s = connect(p, '127.0.0.1'); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
for (const p of [RPC, PORT, ...(LAUNCH ? [4791] : []), ...(SITE ? [4620] : [])]) if (await taken(p)) { console.error(`port ${p} is taken, maybe the stand already runs`); process.exit(1); }

// ---- the copy, made once
const dir = join(DATA, 'fork'); if (A.includes('--fresh')) rmSync(DATA, { recursive: true, force: true });
if (!existsSync(dir)) {
  const get = async (p) => { const r = await fetch(LIVE + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; }, i = await (await get('/c/fork')).json(), all = []; /* the test server has a key of its own, so the copy ends before the first vote */ i.height = Math.min(i.height, 5979);
  for (let n = 1; n <= i.height; ) { const b = Buffer.from(await (await get(`/c/fork/blocks?from=${n}&to=${Math.min(i.height, n + 1999)}`)).arrayBuffer()); if (!b.length) throw new Error(`no block ${n}`); all.push(b); for (let at = 0; at < b.length; at += 4 + b.readUInt32LE(at)) n++; }
  const t = join(DATA, '.new-fork'); mkdirSync(t, { recursive: true }); writeFileSync(join(t, 'settings.json'), i.settings); writeFileSync(join(t, 'page.json'), JSON.stringify({ about: i.about, pic: i.pic, links: i.links })); writeFileSync(join(t, 'blocks.bin'), Buffer.concat(all)); renameSync(t, dir); console.log(`copied ${i.height} blocks from ${LIVE}`);
}

// ---- the pretend Solana
const coins = new Map(), body = (q) => new Promise((r) => { let s = ''; q.on('data', (d) => (s += d)); q.on('end', () => { try { r(JSON.parse(s)); } catch { r({}); } }); });
/** 50,000 whole $FORK for every wallet, until POST /set {wallet, amount}. {down: true} = Solana does not answer */
let down = false;
const rpc = createServer(async (q, r) => {
  const b = await body(q), out = (c, x) => { r.writeHead(c, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); r.end(JSON.stringify(x)); }; if (q.method === 'OPTIONS') return out(200, {});
  if (q.url === '/set' && BURN && b.wallet) { try { await local('requestAirdrop', [b.wallet, b.sol ?? 1e9]); await local('surfnet_setTokenAccount', [b.wallet, MINT, { amount: Math.round(Number(b.amount) * 1e6) }, TOKENS]); return out(200, { ok: true }); } catch (e) { return out(500, { error: e.message }); } }
  if (q.url === '/set') { if (b.wallet) coins.set(b.wallet, Number(b.amount)); if ('down' in b) down = !!b.down; return out(200, { ok: true }); } if (down) return out(503, {}); if (BURN) try { return out(200, await (await fetch(LOCAL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json()); } catch { return out(503, {}); }
  const one = (m) => {
    const say = (result) => ({ jsonrpc: '2.0', id: m.id, result }), w = m.params?.[0], n = coins.get(w) ?? 50000, raw = String(Math.round(n * 1e6)), context = { slot: 1, apiVersion: '3.0.0' }, amount = { amount: raw, decimals: 6, uiAmount: n, uiAmountString: String(n) };
    if (m.method === 'getTokenAccountsByOwner') { const f = m.params[1] ?? {}; return say({ context, value: n && (!f.mint || f.mint === MINT) ? [{ pubkey: '1'.repeat(32), account: { lamports: 2039280, owner: TOKENS, executable: false, rentEpoch: 0, space: 165, data: { program: 'spl-token', space: 165, parsed: { type: 'account', info: { isNative: false, mint: MINT, owner: w, state: 'initialized', tokenAmount: amount } } } } }] : [] }); }
    if (m.method === 'getHealth') return say('ok'); return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } };
  }; out(200, Array.isArray(b) ? b.map(one) : one(b));
}); rpc.listen(RPC, '127.0.0.1');

// ---- the two real ones
const kids = []; let ending = false; const local = async (method, params) => { const j = await (await fetch(LOCAL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
const run = (name, cmd, args, env, cwd = ROOT) => { const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => process.stdout.write(String(d).replace(/^(?=.)/gm, `[${name}] `))); p.on('exit', (c) => { if (!ending) { console.log(`[${name}] ended (${c})`); end(1); } }); kids.push(p); };
function end(code = 0) { if (ending) return; ending = true; rpc.close(); rpc.closeAllConnections(); ask?.close(); ask?.closeAllConnections(); for (const k of kids) k.kill('SIGTERM'); setTimeout(() => { for (const k of kids) if (k.exitCode === null) k.kill('SIGKILL'); process.exit(code); }, 3500); }
process.on('SIGINT', () => end()); process.on('SIGTERM', () => end());
const ask = LAUNCH ? bundle(4791) : null;
if (BURN) {
  if (!(await taken(8899))) run('solana', join(homedir(), '.local/bin/surfpool'), ['start', ...(LAUNCH ? ['-u', 'http://127.0.0.1:4791'] : ['--offline']), '--no-tui', '--no-studio', '--no-deploy', '-y', '-p', '8899', '-w', '8900', '-t', '200', '--log-level', 'warn'], {}, DATA); for (let i = 0; i < 80 && !(await taken(8899)); i++) await new Promise((r) => setTimeout(r, 250));
  // the test coin: 6 decimals, nobody can make more of it, like the real one. Only in the memory of this computer
  const m = Buffer.alloc(82); m.writeBigUInt64LE(10n ** 15n, 36); m[44] = 6; m[45] = 1; await local('surfnet_setAccount', [MINT, { lamports: 1461600, owner: TOKENS, executable: false, data: m.toString('hex') }]); console.log('the test coin is on the local Solana');
}
run('chain', process.execPath, ['--import', './tests/holders/places.mjs', 'chain/server.mjs'], { SOLANA_RPC: `http://127.0.0.1:${RPC}`, DATA_DIR: DATA, PORT: String(PORT), HOLDER_CHAINS: 'fork', /* see places.mjs */ TRUST_PROXY: '1' });
if (SITE) run('site', process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', '4620'], { NEXT_PUBLIC_CHAIN_URL: `http://127.0.0.1:${PORT}`, NEXT_PUBLIC_SOLANA_RPC: `http://127.0.0.1:${RPC}` });
