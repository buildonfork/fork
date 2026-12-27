// Burning for fuel, with a made-up coin on a local copy of Solana. Never touches the real Solana.
//   surfpool start --offline --no-tui --no-studio --no-deploy -y -p 8899 -w 8900 -t 100      then: node --test chain/burn.test.mjs
import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'; import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { createServer } from 'node:http'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { after, before, test } from 'node:test'; import { fileURLToPath } from 'node:url';
import { person, place, tx, withLink } from './tools/quantum-kit.mjs';
import { MEMO, TOKENS, fuelWords, readFuel, readSolana, rightBurn } from './lib/burn.mjs'; import { b58, readBlock, readTx, sha, unb58 } from './lib/bytes.mjs'; import { Engine } from './lib/engine.mjs';
const REAL = process.env.SURFPOOL || 'http://127.0.0.1:8899'; if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(REAL)) throw new Error('Only a local copy of Solana.');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }, u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, many = (n) => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]), SYSTEM = '1'.repeat(32), COIN = 1_000_000n;
const rpc = async (method, params, url = REAL) => { const j = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error).slice(0, 300)}`); return j.result; };
/** steps: {program, accounts: [[address, signs, writes]], data}. The first signer pays */
async function send(signers, steps, { skipPreflight = false } = {}) {
  const flags = new Map([[signers[0].s, [true, true]]]); for (const s of steps) { for (const [a, g, w] of s.accounts) { const f = flags.get(a) ?? [false, false]; flags.set(a, [f[0] || !!g, f[1] || !!w]); } if (!flags.has(s.program)) flags.set(s.program, [false, false]); }
  const rank = ([, [g, w]]) => (g ? 0 : 2) + (w ? 0 : 1), l = [...flags].sort((a, b) => rank(a) - rank(b)), keys = l.map(([a]) => a), count = (f) => l.filter(([, x]) => f(x)).length, hash = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;
  const m = Buffer.concat([Buffer.from([count(([g]) => g), count(([g, w]) => g && !w), count(([g, w]) => !g && !w), keys.length]), ...keys.map(unb58), unb58(hash), Buffer.from([steps.length]), ...steps.flatMap((s) => [Buffer.from([keys.indexOf(s.program), s.accounts.length, ...s.accounts.map(([a]) => keys.indexOf(a)), ...many(s.data.length)]), s.data])]);
  const need = keys.slice(0, m[0]).map((a) => signers.find((s) => s.s === a)), raw = Buffer.concat([Buffer.from([need.length]), ...need.map((s) => sign(null, m, s.k)), m]); return rpc('sendTransaction', [raw.toString('base64'), { encoding: 'base64', skipPreflight }]);
}
const settled = async (sig) => { for (let i = 0; i < 100; i++) { const r = (await rpc('getSignatureStatuses', [[sig]])).value[0]; if (r) return r; await pause(100); } throw new Error('not on the local Solana: ' + sig); };
const rich = async () => { const p = person(); await settled(await rpc('requestAirdrop', [p.s, 2e9])); return p; };
const token = (accounts, ...data) => ({ program: TOKENS, accounts, data: Buffer.concat(data.map((d) => (typeof d === 'number' ? Buffer.from([d]) : d))) }), create = (payer, x, space, lamports) => ({ program: SYSTEM, accounts: [[payer.s, 1, 1], [x.s, 1, 1]], data: Buffer.concat([u32(0), u64(lamports), u64(space), unb58(TOKENS)]) });
/** a made-up coin, all of it in one account of the owner */
async function coin(owner, amount) { const mint = person(), acc = person(); await settled(await send([owner, mint, acc], [create(owner, mint, 82, 2e6), token([[mint.s, 0, 1]], 20, 6, owner.a, 0), create(owner, acc, 165, 3e6), token([[acc.s, 0, 1], [mint.s]], 18, owner.a), token([[mint.s, 0, 1], [acc.s, 0, 1], [owner.s, 1]], 7, u64(amount))])); return { mint: mint.s, acc: acc.s }; }
const burnStep = (c, owner, amount) => token([[c.acc, 0, 1], [c.mint, 0, 1], [owner.s, 1]], 15, u64(amount), 6), memo = (owner, text) => ({ program: MEMO, accounts: [[owner.s, 1]], data: Buffer.from(text) }), left = async (c) => BigInt((await rpc('getTokenAccountBalance', [c.acc])).value.amount);

// between the server and the local Solana: can hold something back, lie, or be away
let hide = new Set(), lie = null, away = false, asked = 0; const between = createServer(async (q, r) => {
  let t = ''; for await (const d of q) t += d; const b = JSON.parse(t); asked++; if (away) { r.writeHead(503); return r.end('{}'); } if (b.method === 'getTransaction' && hide.has(b.params[0])) return r.end(JSON.stringify({ jsonrpc: '2.0', id: b.id, result: null })); if (b.method === 'getTransaction') assert.equal(b.params[1].commitment, 'finalized');
  if (b.method === 'getTransaction' && lie) b.params[0] = lie; const a = await fetch(REAL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); r.end(await a.text());
});
const dir = mkdtempSync(join(tmpdir(), 'fork-burn-')); let run, base, visitor = 1, count = 0, owner, good, other, chain, me, log = '';
async function up() { run = spawn(process.execPath, [fileURLToPath(new URL('server.mjs', import.meta.url))], { env: { ...process.env, PORT: '0', DATA_DIR: dir, TRUST_PROXY: '1', HIDE: '', MINT: good.mint, SOLANA_RPC: `http://127.0.0.1:${between.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] }); base = await new Promise((ok, no) => { let t = ''; run.stdout.on('data', (d) => { t += d; log += d; const m = t.match(/listening on (\S+)/); if (m) ok(m[1]); }); run.on('exit', () => no(new Error('server stopped: ' + t))); }); for (let i = 0; i < 100; i++) { if ((await call('/c/fork')).s === 200) return; await pause(100); } throw new Error('no chain'); }
const down = () => new Promise((r) => { run.on('exit', r); run.kill('SIGTERM'); });
const call = async (path, body) => { const h = { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${visitor++ % 250}` }, r = await fetch(base + path, body === undefined ? { headers: h } : { method: 'POST', headers: h, body: JSON.stringify(body) }); return { s: r.status, b: await r.json() }; };
const words = (key, id = chain.id, slug = 'fork') => fuelWords(slug, id, key), tell = async (sig) => { for (let i = 0; i < 60; i++) { const r = await call('/c/fork/burn', { sig }); if (r.b.state !== 'wait') return r; await pause(200); } throw new Error('still waiting'); };
const fuelOf = async (key) => (await call('/c/fork/fuel?key=' + key)).b, gasNow = async () => (await call('/c/fork')).b.gas, no = async (sig, say) => { const before = (await gasNow()).burned, r = await tell(sig); assert.ok(r.s >= 400, JSON.stringify(r)); assert.match(r.b.error, say); assert.equal((await gasNow()).burned, before, 'nothing was counted'); };
const act = (p, app, data) => call('/c/fork/act', withLink({ tx: tx(p, chain.id, place(app), data) }));
let spot = 0; const paint = (p) => { spot++; return act(p, 'wall', [2, spot % 64, (spot >> 6) % 64, 1 + (spot % 7)]); };
const allBlocks = async () => { const o = [], h = (await call('/c/fork')).b.height; for (let n = 1; n <= h; ) { const f = Buffer.from(await (await fetch(`${base}/c/fork/blocks?from=${n}&to=${h}`)).arrayBuffer()); for (let at = 0; at < f.length; n++) { const l = f.readUInt32LE(at); o.push(f.subarray(at + 4, at + 4 + l)); at += 4 + l; } } return o; };

before(async () => { await new Promise((r) => between.listen(0, '127.0.0.1', r)); owner = await rich(); good = await coin(owner, 1_000_000n * COIN); other = await coin(owner, 1_000_000n * COIN); me = person(); await up(); chain = (await call('/c/fork')).b; });
after(async () => { if (run?.exitCode === null) await down(); between.closeAllConnections(); between.close(); rmSync(dir, { recursive: true }); });

let first;
test('the page gets what it needs for a burn, and the coin is written into a block once', async () => {
  const r = await call('/c/fork/burn?wallet=' + owner.s); assert.equal(r.s, 200, JSON.stringify(r.b)); assert.deepEqual([r.b.account, r.b.amount, r.b.all], [good.acc, String(1_000_000n * COIN), String(1_000_000n * COIN)]); assert.equal(unb58(r.b.blockhash).length, 32);
  const poor = (await call('/c/fork/burn?wallet=' + person().s)).b; assert.deepEqual([poor.account, poor.amount, poor.all], ['', '0', '0']); for (let i = 0; i < 40 && !(await gasNow()); i++) await pause(100); assert.deepEqual(await gasNow(), { mint: good.mint, price: String(100n * COIN), decimals: 6, burned: '0', burns: 0 });
});
test('a right burn becomes fuel, and the coins are really gone', async () => {
  first = await send([owner], [burnStep(good, owner, 250n * COIN), memo(owner, words(me.s))]); await settled(first); const r = await tell(first); assert.equal(r.s, 200, JSON.stringify(r.b)); assert.deepEqual([r.b.state, r.b.key, r.b.amount, r.b.actions], ['done', me.s, String(250n * COIN), 2]);
  assert.equal(await left(good), 999_750n * COIN); assert.deepEqual(await fuelOf(me.s), { left: String(250n * COIN), actions: 2, burned: String(250n * COIN) }); const g = await gasNow(); assert.deepEqual([g.burned, g.burns], [String(250n * COIN), 1]);
  const b = readBlock((await allBlocks())[r.b.n - 1]), f = b.txs.map((t) => readFuel(readTx(t).data)).find((x) => x?.sig); assert.deepEqual([f.sig, f.key, f.amount], [first, me.s, 250n * COIN], 'the block itself names the burn');
});
test('the same burn again: one after the other, ten at once, and by somebody else', async () => {
  const a = await tell(first), ten = await Promise.all(Array.from({ length: 10 }, () => tell(first))); for (const r of [a, ...ten]) assert.deepEqual([r.s, r.b.state, r.b.n], [200, 'done', a.b.n]); assert.deepEqual([(await gasNow()).burned, (await gasNow()).burns, (await fuelOf(me.s)).left], [String(250n * COIN), 1, String(250n * COIN)]);
  const sig = await send([owner], [burnStep(good, owner, 100n * COIN), memo(owner, words(person().s))]); await settled(sig); const race = await Promise.all(Array.from({ length: 10 }, () => tell(sig))); assert.equal(new Set(race.map((r) => r.b.n)).size, 1); assert.deepEqual([(await gasNow()).burned, (await gasNow()).burns], [String(350n * COIN), 2]);
});
test('a made-up burn', async () => {
  const r = await call('/c/fork/burn', { sig: b58(randomBytes(64)) }); assert.deepEqual([r.s, r.b.state], [200, 'wait']); for (const sig of ['', 'x', 5, null, 'l'.repeat(88), b58(randomBytes(40)), '1'.repeat(88)]) assert.equal((await call('/c/fork/burn', { sig })).s, 400);
  const real = await send([owner], [burnStep(good, owner, 100n * COIN), memo(owner, words(me.s))]); await settled(real); lie = real; try { const x = await call('/c/fork/burn', { sig: b58(randomBytes(64)) }); assert.equal(x.s, 502); assert.match(x.b.error, /another transaction/); } finally { lie = null; } assert.equal((await gasNow()).burns, 2);
});
test('the wrong coin', async () => { const sig = await send([owner], [burnStep(other, owner, 5000n * COIN), memo(owner, words(me.s))]); await settled(sig); await no(sig, /another coin/); });
test('a burn that failed on Solana', async () => { const sig = await send([owner], [burnStep(good, owner, 9_000_000n * COIN), memo(owner, words(me.s))], { skipPreflight: true }); assert.ok((await settled(sig)).err); await no(sig, /failed on Solana/); });
test('no burn at all: sent to somebody, or only the words', async () => {
  const to = person(); await settled(await send([owner, to], [create(owner, to, 165, 3e6), token([[to.s, 0, 1], [good.mint]], 18, owner.a)])); const a = await send([owner], [token([[good.acc, 0, 1], [to.s, 0, 1], [owner.s, 1]], 3, u64(500n * COIN)), memo(owner, words(me.s))]); await settled(a); await no(a, /Nothing was burned/);
  const b = await send([owner], [memo(owner, words(me.s) )]); await settled(b); await no(b, /Nothing was burned/); const c = await send([owner], [burnStep(good, owner, 0), memo(owner, words(me.s))]); await settled(c); await no(c, /Nothing was burned/);
});
test('wrong words: none, another chain, another key shape, two of them, two burns', async () => {
  const go = async (steps, say) => { const sig = await send([owner], steps); await settled(sig); await no(sig, say); }, burn = () => burnStep(good, owner, 100n * COIN);
  await go([burn()], /who gets the fuel/); await go([burn(), memo(owner, 'gm')], /who gets the fuel/); await go([burn(), memo(owner, words(me.s, 'ab'.repeat(32)))], /another chain/); await go([burn(), memo(owner, words(me.s, chain.id, 'one'))], /another chain/); await go([burn(), memo(owner, words('abc'))], /who gets the fuel/); await go([burn(), memo(owner, words(me.s) + ' x')], /who gets the fuel/);
  await go([burn(), memo(owner, words(me.s)), memo(owner, words(person().s))], /who gets the fuel/); await go([burn(), burnStep(good, owner, 1n), memo(owner, words(me.s))], /more than one burn/);
});
test('not finished on Solana yet: it waits, and counts later', async () => { const sig = await send([owner], [burnStep(good, owner, 100n * COIN), memo(owner, words(me.s))]); hide.add(sig); await settled(sig); for (let i = 0; i < 3; i++) assert.equal((await call('/c/fork/burn', { sig })).b.state, 'wait'); const b = (await gasNow()).burns; hide.clear(); assert.equal((await tell(sig)).b.state, 'done'); assert.equal((await gasNow()).burns, b + 1); assert.equal((await fuelOf(me.s)).left, String(350n * COIN)); });
test('Solana is away: said so, nothing lost', async () => { const sig = await send([owner], [burnStep(good, owner, 50n * COIN), memo(owner, words(me.s))]); await settled(sig); away = true; const r = await call('/c/fork/burn', { sig }); assert.equal(r.s, 503); assert.match(r.b.error, /Solana does not answer/); away = false; assert.equal((await tell(sig)).b.state, 'done'); assert.equal((await fuelOf(me.s)).actions, 4); });
test('a page that closed too early finds its burn again', async () => { const key = person().s, sig = await send([owner], [burnStep(good, owner, 100n * COIN), memo(owner, words(key))]); await settled(sig); let l = []; for (let i = 0; i < 40 && !l.length; i++) { const r = await call('/c/fork/lost?wallet=' + owner.s); assert.equal(r.s, 200, JSON.stringify(r.b)); l = r.b.burns.filter((b) => b.sig === sig); await pause(100); } assert.equal(l.length, 1); await tell(sig); assert.ok(!(await call('/c/fork/lost?wallet=' + owner.s)).b.burns.some((b) => b.sig === sig)); });
test('nobody else can write fuel', async () => { const thief = person(), data = [7, ...thief.a, ...u64(1_000_000n * COIN), ...randomBytes(64)], r = await act(thief, 'fuel', data); assert.equal(r.s, 400, JSON.stringify(r.b)); assert.equal((await fuelOf(thief.s)).left, '0'); });
test('40 free ones first, then exactly 4 with fuel, then no more', async () => {
  for (let g = 0; g < 10; g++) for (const r of await Promise.all(Array.from({ length: 4 }, () => paint(me)))) assert.equal(r.s, 200, JSON.stringify(r.b)); assert.equal((await fuelOf(me.s)).actions, 4, 'free ones do not touch the fuel');
  for (let i = 3; i >= 0; i--) { const r = await paint(me); assert.equal(r.s, 200, JSON.stringify(r.b)); assert.equal((await fuelOf(me.s)).actions, i); } const r = await paint(me); assert.equal(r.s, 400); assert.match(r.b.error, /no fuel left/); const f = await fuelOf(me.s); assert.deepEqual([f.left, f.burned], ['0', String(400n * COIN)]);
});
test('after a restart everything is still counted, and an old burn stays used', async () => { const g = await gasNow(); await down(); await up(); assert.deepEqual(await gasNow(), g); assert.equal((await tell(first)).b.state, 'done'); assert.deepEqual(await gasNow(), g); assert.equal((await fuelOf(me.s)).left, '0'); });
test('a stranger checks it all: every block again, and every burn on Solana', async () => {
  const e = new Engine(new WebAssembly.Module(readFileSync(new URL('engine.wasm', import.meta.url)))), id = e.open(chain.settings), l = await allBlocks(); let total = 0n, n = 0; for (const b of l) { assert.equal(e.check(id, b), 0);
    for (const t of readBlock(b).txs) { const f = readFuel(readTx(t).data); if (!f?.sig) continue; const x = await rpc('getTransaction', [f.sig, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 0 }]), r = rightBurn({ raw: Buffer.from(x.transaction[0], 'base64'), err: x.meta.err, sig: f.sig, mint: good.mint, slug: 'fork', id: chain.id }); assert.deepEqual([r.key, r.amount], [f.key, f.amount]); total += f.amount; n++; } }
  const g = await gasNow(); assert.deepEqual([String(total), n], [g.burned, g.burns]); console.log(`${l.length} blocks, ${n} burns, ${total / COIN} test coins burned`);
});
test('nonsense instead of a transaction', () => { for (let i = 0; i < 20000; i++) readSolana(randomBytes(Math.random() * 400 | 0)); });
