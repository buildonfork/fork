import assert from 'node:assert/strict'; import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'; import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { createServer } from 'node:http'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { after, before, beforeEach, mock, test } from 'node:test';
import { b58, readBlock, readTx, sha, signed } from './lib/bytes.mjs'; import { Engine } from './lib/engine.mjs'; import { Holders, holderWords, proofWords } from './lib/holders.mjs'; import { Store } from './lib/store.mjs'; import { Votes, checkVote, openTx } from './lib/votes.mjs';
const MINT = '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork', COIN = 10n ** 6n, dir = mkdtempSync(join(tmpdir(), 'fork-holders-')), logs = [];
const person = () => { const k = generateKeyPairSync('ed25519'), a = k.publicKey.export({ type: 'spki', format: 'der' }).subarray(12); return { k: k.privateKey, a, s: b58(a) }; };
// a small Solana: coins per wallet, two addresses, each can be broken
const coins = new Map(); let asked = [0, 0], broken = [0, 0], slow = 0, most = 0, now = 0, servers, urls, h, forged = null;
const solana = (i) => new Promise((r) => { const s = createServer(async (req, res) => {
  asked[i]++; most = Math.max(most, ++now); let t = ''; for await (const d of req) t += d; if (slow) await new Promise((go) => setTimeout(go, slow)); now--;
  if (broken[i] === 1) { res.writeHead(429); return res.end('{}'); } if (broken[i] === 2) return res.end('{"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"no"}}'); if (broken[i] === 3) return req.socket.destroy();
  const { method, params: [wallet, by, how] } = JSON.parse(t); assert.equal(method, 'getTokenAccountsByOwner'); assert.deepEqual([by, how], [{ mint: MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: (coins.get(wallet) ?? []).map((n) => ({ account: { data: { parsed: { info: { mint: MINT, owner: forged ?? wallet, tokenAmount: { amount: String(n), decimals: 6 } } } } } })) } }));
}).listen(0, '127.0.0.1', () => r(s)); });
const make = (more = {}) => new Holders({ dir, mint: MINT, min: 10000, rpc: urls, log: (...a) => logs.push(a.join(' ')), ...more });
function form(w, k, at = Date.now(), more = {}) { return { wallet: w.s, key: k.s, at, sig: sign(null, Buffer.from(holderWords(w.s, k.s, at)), w.k).toString('base64'), proof: sign(null, Buffer.from(proofWords(w.s, at)), k.k).toString('base64'), ...more }; }
const no = (p, code, words = /./) => assert.rejects(p, (e) => { assert.equal(e.name === 'Error' && e.code, code, e.stack); assert.match(e.message, /^[A-Z].*\.$/); assert.match(e.message, words); return true; });
const rich = (...n) => { const w = person(); coins.set(w.s, n.length ? n : [20000n * COIN]); return w; };
before(async () => { servers = [await solana(0), await solana(1)]; urls = servers.map((s) => `http://127.0.0.1:${s.address().port}/?key=hidden`); });
beforeEach(() => { asked = [0, 0]; broken = [0, 0]; slow = 0; forged = null; h = make(); });
after(() => { mock.timers.reset(); servers.forEach((s) => { s.closeAllConnections(); s.close(); }); rmSync(dir, { recursive: true }); });

test('the exact words', () => assert.equal(holderWords('W', 'K', 0), 'buildonfork.com checks that you hold $FORK.\n\nThis is only a signature. It moves nothing and costs nothing.\n\nWallet: W\nBrowser key: K\nTime: 1970-01-01T00:00:00.000Z'));
test('a right sign in', async () => { const w = rich(12345678901n), k = person(), at = Date.now(), r = await h.signIn('fork', form(w, k, at)); assert.deepEqual(r, { tag: r.tag, amount: 12345, until: at + 7 * 864e5 }); assert.match(r.tag, /^[0-9a-f]{32}$/); assert.deepEqual(h.pass(k.s), { wallet: w.s, ...r }); assert.equal(h.pass(person().s), null); });
test('wrong signature, other browser key, changed time', async () => {
  const w = rich(), k = person(), x = person(), at = Date.now(), f = form(w, k, at);
  await no(h.signIn('fork', { ...f, sig: form(x, k, at).sig }), 400, /wallet/); await no(h.signIn('fork', { ...f, key: x.s }), 400, /wallet/); await no(h.signIn('fork', { ...f, proof: form(w, x, at).proof }), 400, /browser/); await no(h.signIn('fork', { ...f, at: at - 1 }), 400);
  for (const bad of [undefined, null, 1, [], {}, { ...f, sig: 5 }, { ...f, sig: 'x' }, { ...f, at: '1' }, { ...f, at: 1e300 }, { ...f, wallet: '0' }, { ...f, wallet: { a: 1 } }, { ...f, proof: undefined }]) await no(h.signIn('fork', bad), 400);
  assert.deepEqual(asked, [0, 0]); assert.equal(h.pass(k.s), null);
});
test('an address without a real key cannot sign in', async () => { const k = person(), at = Date.now(), wallet = '1'.repeat(32), f = { ...form(k, k, at), wallet }; coins.set(wallet, [10n ** 12n]); for (let i = 0; i < 20; i++) await no(h.signIn('fork', { ...f, sig: Buffer.concat([Buffer.from([1]), Buffer.alloc(63)]).toString('base64') }), 400, /address/); });
test('too old and from the future', async () => { const w = rich(), k = person(), t = Date.now(); await no(h.signIn('fork', form(w, k, t - 7 * 864e5 - 1)), 401, /7 days/); await no(h.signIn('fork', form(w, k, t + 6 * 60e3)), 400, /clock/); await h.signIn('fork', form(w, k, t + 4 * 60e3)); await h.signIn('fork', form(w, k, t - 6 * 864e5)); });
test('too little, exactly enough, two accounts summed', async () => {
  await no(h.signIn('fork', form(rich(10000n * COIN - 1n), person())), 403, /10,000 \$FORK.*9,999/); await no(h.signIn('fork', form(person(), person())), 403, /holds 0/);
  assert.equal((await h.signIn('fork', form(rich(10000n * COIN), person()))).amount, 10000); assert.equal((await h.signIn('fork', form(rich(4000n * COIN + 1n, 6000n * COIN - 1n), person()))).amount, 10000);
});
test('an answer about another wallet is not taken', async () => { forged = person().s; await no(h.signIn('fork', form(rich(), person())), 503); });
test('the second address is used, and Solana down says so', async () => {
  for (const kind of [1, 2, 3]) { h = make(); asked = [0, 0]; broken = [kind, 0]; await h.signIn('fork', form(rich(), person())); assert.deepEqual(asked, [1, 1]); await h.signIn('fork', form(rich(), person())); assert.deepEqual(asked, [1, 2], 'the broken one rests'); }
  broken = [3, 1]; await no(h.signIn('fork', form(rich(), person())), 503, /Solana/); broken = [0, 0]; await h.signIn('fork', form(rich(), person()));
});
test('asked once at a time, kept, a few at a time', async () => {
  slow = 60; const w = rich(), ks = [person(), person(), person()]; const tags = await Promise.all(ks.map((k) => h.signIn('fork', form(w, k)))); assert.deepEqual(asked, [1, 0]); assert.equal(new Set(tags.map((t) => t.tag)).size, 1); await h.signIn('fork', form(w, person())); assert.deepEqual(asked, [1, 0]);
  most = 0; await Promise.all(Array.from({ length: 15 }, () => h.signIn('fork', form(rich(), person())))); assert.ok(most <= 4 && most > 1, String(most)); assert.equal(h.busy, 0);
});
test('one wallet one tag, also after a restart. Other wallets, other tags', async () => { const w = rich(), a = await h.signIn('fork', form(w, person())), old = h.key; h = make(); const b = await h.signIn('fork', form(w, person())), c = await h.signIn('fork', form(rich(), person())); assert.equal(a.tag, b.tag); assert.notEqual(a.tag, c.tag); assert.ok(old.equals(h.key)); });
test('checked again: sold, Solana down for an hour, end of the week', async () => {
  const w = rich(), k = person(), k2 = person(), start = Date.now(); mock.timers.enable({ apis: ['Date'], now: start });
  try {
    await h.signIn('fork', form(w, k)); await h.signIn('fork', form(w, k2)); coins.set(w.s, [30000n * COIN]); assert.equal(await h.recheck(k.s), true); assert.equal(h.pass(k.s).amount, 20000);
    mock.timers.setTime(start + 61e3); assert.equal(await h.recheck(k.s), true); assert.equal(h.pass(k.s).amount, 30000);
    broken = [1, 3]; mock.timers.setTime(start + 61e3 + 59 * 60e3); assert.equal(await h.recheck(k.s), true); mock.timers.setTime(start + 61e3 + 61 * 60e3); assert.equal(await h.recheck(k.s), false); assert.equal(h.pass(k.s), null);
    broken = [0, 0]; await h.signIn('fork', form(w, k)); coins.set(w.s, [1n]); mock.timers.setTime(start + 3 * 36e5); assert.equal(await h.recheck(k.s), false); assert.equal(h.pass(k.s), null); assert.equal(h.pass(k2.s), null); assert.equal(await h.recheck(person().s), false);
    coins.set(w.s, [20000n * COIN]); const at = Date.now(); mock.timers.setTime(at + 61e3); await h.signIn('fork', form(w, k, at)); mock.timers.setTime(at + 7 * 864e5); assert.equal(h.pass(k.s), null);
  } finally { mock.timers.reset(); }
});
test('the files: private, made once, never replaced, not a chain', () => {
  const f = join(dir, '.fork'); assert.equal(statSync(f).mode & 0o777, 0o700); assert.deepEqual(readdirSync(f).sort(), ['key', 'secret']); for (const n of ['key', 'secret']) assert.equal(statSync(join(f, n)).mode & 0o777, 0o600);
  assert.deepEqual(new Store(dir).list(), []); assert.equal(readdirSync(f).length, 2); const secret = readFileSync(join(f, 'secret')); writeFileSync(join(f, 'secret'), 'short'); assert.throws(() => make(), /damaged/); writeFileSync(join(f, 'secret'), secret); make(); assert.ok(!JSON.stringify(h).includes(secret.toString('hex')));
});
test('no wallet, key or address in the log', async () => { const w = rich(); broken = [1, 3]; await no(h.signIn('fork', form(w, person())), 503); assert.ok(logs.length); for (const l of logs) assert.match(l, /^solana [12] (status \d+|answer [\w -]+|too slow|no answer)$/); });

// votes: the same actions go through the real program and through votes.mjs
const u32 = (b, at) => b.readUInt32LE(at); let num = Date.now() * 1000;
function act(p, id, data) { const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(num++)); const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), p.a, sha('fork state vote'), sha('fork app vote'), id.subarray(0, 24), n, Buffer.from([1, 2, 2, 0, 1, data.length]), data]); return Buffer.concat([Buffer.from([1]), sign(null, m, p.k), m]); }
const open = (ends, choices, text) => { const b = Buffer.alloc(11); b[0] = 4; b.writeBigInt64LE(BigInt(ends), 2); b[10] = choices; return Buffer.concat([b, Buffer.from(text)]); }, vote = (c, tag) => Buffer.concat([Buffer.from([5, c]), tag]);
test('counted exactly like the real program', () => {
  const eng = new Engine(new WebAssembly.Module(readFileSync(new URL('engine.wasm', import.meta.url)))), T = 1_800_000_000_000, id = eng.open(JSON.stringify({ v: 1, name: 'x', ticker: 'X', message: '', by: '1'.repeat(32), born: T, blockTime: 1, free: 500, colors: 16, apps: ['crown', 'wall', 'names'], parent: null })), chain = eng.chainId(id), v = new Votes(); let time = T;
  const same = () => { assert.equal(eng.x.read(id, 3), 0); const s = Buffer.from(new Uint8Array(eng.x.memory.buffer, eng.x.out_ptr(), eng.x.out_len())), l = v.list().reverse(); assert.equal(u32(s, 32), l.length); l.forEach((p, i) => { const at = 40 + i * 168; assert.deepEqual([Number(s.readBigUInt64LE(at)), Number(s.readBigInt64LE(at + 8)) * 1000, Array.from({ length: s[at + 48] }, (_, j) => u32(s, at + 16 + j * 4)), s.toString('utf8', at + 50, at + 50 + s[at + 49])], [p.opened, p.ends, p.counts, p.text]); }); };
  const go = (txs, want) => { time += 1000; const m = eng.make(id, time, txs); assert.equal(m.r, 0); const b = readBlock(m.block), did = txs.map((t) => v.note(t, b.n, b.time)); assert.deepEqual(did, m.results.map((r) => r.ok), JSON.stringify(m.results.find((r, i) => r.ok !== did[i]))); if (want) assert.deepEqual(did, want); };
  const a = person(), b = person(), tag = () => randomBytes(16), t1 = tag(), t2 = tag(), end = T / 1000 + 20; t1.writeUInt16LE(4000, 0); t2.writeUInt16LE(4001, 0); // away from the stretch that is filled below
  assert.ok(v.due()); go([act(a, chain, vote(0, t1))], [false]);
  const first = openTx(chain, h, num++, T), ft = readTx(first); assert.ok(signed(ft)); assert.ok(ft.signer.equals(h.key));
  // the server opens, nobody else can
  go([first, act(b, chain, open(end, 2, 'x|a|b'))], [true, false]); assert.ok(!v.due()); assert.deepEqual(v.list(), [{ n: 1, text: 'Which app do we build next?|The Island|The Arena|Chess|Trivia', choices: 4, ends: T + 3 * 864e5, counts: [0, 0, 0, 0], voters: 0, opened: v.list()[0].opened }]); same();
  go([act(a, chain, vote(1, t1)), act(b, chain, vote(1, t2)), act(a, chain, vote(1, t1)), act(a, chain, vote(4, t1)), act(a, chain, vote(3, t1)), act(a, chain, Buffer.from([5, 1])), act(a, chain, Buffer.from([9]))], [true, true, false, false, true, false, false]); assert.deepEqual(v.list()[0].counts, [0, 1, 0, 1]); same();
  // a full stretch of rows, over the end of the table
  const near = () => { const t = tag(); t.writeUInt16LE(0xe000 | 8190, 0); return t; }, full = Array.from({ length: 256 }, near); go(full.map((t) => act(a, chain, vote(0, t)))); go([act(b, chain, vote(0, near())), act(b, chain, vote(2, full[255]))], [false, true]); same();
  // a new vote: the full rows are free again. Only the same key opens
  const s = { k: null, a: h.key }, srv = (d) => { const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(num++)); const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), s.a, sha('fork state vote'), sha('fork app vote'), chain.subarray(0, 24), n, Buffer.from([1, 2, 2, 0, 1, d.length]), d]); return Buffer.concat([Buffer.from([1]), h.sign(m), m]); };
  go([srv(open(end, 1, 'q|a')), srv(open(end, 9, 'q')), srv(open(end, 2, '')), srv(open(end, 2, 'x'.repeat(113))), srv(open(end, 2, 'q|ä|b'))], [false, false, false, false, true]); same();
  go([act(b, chain, vote(0, near())), act(b, chain, vote(1, full[0])), act(a, chain, vote(2, t1)), act(a, chain, vote(1, t1))], [true, true, false, true]); assert.deepEqual(v.list()[0].counts, [1, 2]); same();
  // over at the very second
  time = end * 1000 - 1001; go([act(b, chain, vote(0, tag()))], [true]); time = end * 1000 - 1000; go([act(b, chain, vote(0, tag()))], [false]); same();
  go(Array.from({ length: 31 }, (_, i) => srv(open(end + 9999, 2, `q${i}|a|b`)))); assert.equal(v.list().length, 32); go([act(a, chain, vote(0, t1))], [true]); same();
});
test('who may send a vote', () => {
  const p = person(), id = Buffer.alloc(32), tag = randomBytes(16), pass = { tag: tag.toString('hex') }, ask = (d, q) => async () => checkVote(readTx(act(p, id, d)), q); checkVote(readTx(act(p, id, vote(0, tag))), pass);
  return Promise.all([no(ask(vote(0, tag), null), 401), no(ask(vote(0, randomBytes(16)), pass), 403), no(ask(open(1, 2, 'q|a|b'), pass), 403), no(ask(Buffer.from([5]), pass), 400)]);
});
