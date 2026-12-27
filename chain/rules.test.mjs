// The rules of a vote on an app, looked at a second time by somebody who did not build it. builds.test.mjs has the rest.
import assert from 'node:assert/strict'; import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { after, before, test } from 'node:test'; import { fileURLToPath } from 'node:url';
import { addData, openData, pauseData, readPolls } from './lib/builds.mjs'; import { sha } from './lib/bytes.mjs'; import { Engine } from './lib/engine.mjs'; import { Files, readApp } from './lib/files.mjs'; import { order } from './tools/build.mjs'; import { action, pause, person, server, solana, visitor } from './tools/kit.mjs';
const OUT = fileURLToPath(new URL('builds/out', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'fork-rules-')), real = join(dir, 'out'), DATA = join(dir, 'data'), HOUR = 3600;
const until = async (f, what, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await pause(80)) { const a = await f(); if (a) return a; } throw new Error('never: ' + what); };
const voteData = (n, yes, tag) => { const b = Buffer.alloc(22); b[0] = 2; b.writeUInt32LE(n, 1); b[5] = yes ? 1 : 0; tag.copy(b, 6); return b; };

// ---- the real engine and the real ballot, with a clock of our own
test('by the time of the block: a vote moves and the total stays, and from the last second on nothing counts', () => {
  const e = new Engine(new WebAssembly.Module(readFileSync(new URL('engine.wasm', import.meta.url)))), born = 1_800_000_000_000, fork = person(), mia = person(), a = readApp(OUT, 'ballot'), tag = sha('mia').subarray(0, 16), other = sha('tom').subarray(0, 16);
  const id = e.open(JSON.stringify({ v: 1, slug: 'fork', name: 'fork', ticker: '', message: '', by: fork.s, born, blockTime: 1, free: 40, apps: ['crown', 'wall', 'names'], colors: 8, parent: null })), hash = e.chainId(id).toString('hex'), ends = born / 1000 + 100; e.file(a.files[0]);
  const at = (ms, p, app, data) => { const { results } = e.make(id, ms, [action(p, hash, app, data)]); return results[0]; }, ok = (r) => assert.ok(r.ok, JSON.stringify(r)), no = (r, say) => { assert.ok(!r.ok); assert.match(r.error, say); }, count = () => { const [p] = readPolls(e.state(id, 0)); return [p.yes, p.no]; };
  ok(at(born + 1000, fork, 'apps', addData({ program: a.program, card: a.print, size: a.card.size, vote: 0, name: a.card.name, by: a.card.by }))); ok(at(born + 2000, fork, a.id, openData('00'.repeat(32), 0))); ok(at(born + 3000, fork, a.id, openData('ab'.repeat(32), ends)));
  ok(at(born + 4000, mia, a.id, voteData(1, true, tag))); assert.deepEqual(count(), [1, 0]); no(at(born + 5000, mia, a.id, voteData(1, true, tag)), /\(5\)/); ok(at(born + 6000, mia, a.id, voteData(1, false, tag))); assert.deepEqual(count(), [0, 1]);
  // the same wallet from another browser: another key, the same tag
  ok(at(born + 7000, person(), a.id, voteData(1, true, tag))); assert.deepEqual(count(), [1, 0]);
  ok(at(born + 8000, fork, 'apps', pauseData(a.id, true))); no(at(born + 9000, mia, a.id, voteData(1, false, tag)), /paused/); assert.deepEqual(count(), [1, 0]); ok(at(born + 10000, fork, 'apps', pauseData(a.id, false)));
  ok(at(ends * 1000 - 1, mia, a.id, voteData(1, false, tag))); no(at(ends * 1000, mia, a.id, voteData(1, true, tag)), /\(4\)/); no(at(ends * 1000 + 1, mia, a.id, voteData(1, true, other)), /\(4\)/); assert.deepEqual(count(), [0, 1]);
});

// ---- the real server
/** an app of our own: the program of tug of war with another card */
const card = (slug, about) => { const d = join(real, slug); mkdirSync(d, { recursive: true }); for (const n of ['app.so', 'app.rs', 'page.html']) cpSync(join(OUT, 'tug-of-war', n), join(d, n)); const c = JSON.parse(readFileSync(join(OUT, 'tug-of-war/card.json'), 'utf8')); writeFileSync(join(d, 'card.json'), JSON.stringify({ ...c, slug, name: slug, about })); };
let rpc, s, sol; const people = [], crowd = [], guest = () => { const v = visitor(s.url); crowd.push(v); return v; }, hand = (...a) => order(DATA, a);
const up = async () => { s = await server({ DATA_DIR: DATA, SOLANA_RPC: rpc.url, BUILDS_DIR: real, LIVE_WAIT: '6000' }); for (const v of crowd) v.url = s.url; }, app = async (slug) => (await sol.call('/builds')).b.apps.find((a) => a.slug === slug), sees = (slug, state) => until(async () => { const a = await app(slug); return a?.state === state && a; }, `${slug} ${state}`), added = async () => (await sol.call('/c/fork')).b.added;
const polls = async () => readPolls(Buffer.from(await (await fetch(`${s.url}/c/fork/app/ballot/state`)).arrayBuffer()));
before(async () => { cpSync(OUT, real, { recursive: true }); for (const n of ['small', 'long', 'swap']) card(n, 'The first one.'); rpc = await solana(); await up(); sol = guest(); for (let i = 0; i < 11; i++) people.push(guest()); await hand('put-in', 'ballot'); await Promise.all(people.map((p) => p.signIn())); });
after(async () => { await s?.down(); rpc?.close(); rmSync(dir, { recursive: true, force: true }); });

test('one wallet in two browsers has one vote, too few coins have none, and /builds shows the count of the chain', async () => {
  await hand('try', 'long'); await hand('vote', 'long', '1'); const { id } = await app('ballot'), n = (await app('long')).poll.n, two = guest(); two.wallet = people[0].wallet; await two.signIn(); assert.equal(two.tag, people[0].tag); const poor = guest(); rpc.coins.set(poor.wallet.s, 9999); await assert.rejects(poor.signIn(), /at least 10,000/); poor.tag = people[1].tag; assert.equal((await poor.vote(id, n, true)).s, 401);
  for (const [v, yes] of [[people[0], true], [people[1], true], [people[2], false], [two, false]]) assert.equal((await v.vote(id, n, yes)).s, 200); await pause(1200); const p = (await polls()).find((x) => x.n === n), b = (await app('long')).poll; assert.deepEqual([p.yes, p.no], [1, 2]); assert.deepEqual([b.yes, b.no, b.voters, b.ends, b.opened], [p.yes, p.no, 3, p.ends, p.opened]);
});
test('files that change during the vote: the app people voted on goes live, and nothing else', async () => {
  const first = readApp(real, 'small'); await hand('try', 'small'); await hand('vote', 'small', String(6 / HOUR)); const { id } = await app('ballot'), v = await app('small'); assert.equal(v.id, first.id);
  card('small', 'Something nobody voted on.'); assert.notEqual(readApp(real, 'small').id, first.id); await assert.rejects(hand('try', 'small'), /state "vote"/); for (const r of await Promise.all(people.slice(0, 10).map((p) => p.vote(id, v.poll.n, true)))) assert.equal(r.s, 200, JSON.stringify(r.b));
  assert.equal((await polls()).find((x) => x.n === v.poll.n).id, first.id); await sees('small', 'won'); await assert.rejects(hand('try', 'small'), /state "won"/); const held = await hand('pause', 'small'); assert.deepEqual([held.state, held.paused], ['won', true]); await s.down(); await up(); await pause(Math.max(0, held.at - Date.now()) + 2500); assert.equal((await app('small')).state, 'won'); assert.ok(!(await added()).some((a) => a.slug === 'small'), 'paused, but live'); await hand('go-on', 'small');
  const l = await sees('small', 'live'), a = (await added()).filter((x) => x.slug === 'small'); assert.equal(a.length, 1); assert.deepEqual([l.id, a[0].id, a[0].program, a[0].card, a[0].vote], [first.id, first.id, first.program, first.print, v.poll.n]); assert.equal(new Files(join(DATA, 'files')).card(a[0].card).about, 'The first one.');
});
test('a paused version stays paused when another version was up to try in between', async () => {
  await hand('try', 'swap'); await hand('pause', 'swap'); const { id } = await app('swap'); card('swap', 'The second one.'); await hand('try', 'swap'); assert.equal((await app('swap')).paused, false); card('swap', 'The first one.'); await hand('try', 'swap'); const a = await app('swap'); assert.equal(a.id, id); assert.equal(a.paused, true);
});
test('280 letters are fine and 281 are not, and a refused idea is not counted', async () => {
  const v = guest(), send = async (text) => (await v.call('/ideas', { text, by: '' })).s, tell = async (why) => (await v.call('/report', { app: 'ballot', why })).s;
  assert.deepEqual([await send('a'.repeat(281)), await send('a'.repeat(280)), await send('two'), await send('three'), await send('four')], [400, 201, 201, 201, 429]); assert.deepEqual([await tell('a'.repeat(281)), await tell('a'.repeat(280))], [400, 200]); assert.deepEqual((await v.call('/builds')).b.ideas, []);
});
test('the limit of a day is still there after a restart', { todo: 'LIMITS in server.mjs is only in memory' }, async () => {
  const v = guest(); for (let i = 0; i < 3; i++) assert.equal((await v.call('/ideas', { text: 'an idea', by: '' })).s, 201); await s.down(); await up(); assert.equal((await v.call('/ideas', { text: 'one more', by: '' })).s, 429);
});
test('who sold the coins after signing in has no vote: the wallet is asked again when the last look is over a minute old', async () => {
  const p = people[5], { id } = await app('ballot'), n = (await app('long')).poll.n; await p.signIn(); const at = Date.now(), old = (await polls()).find((x) => x.n === n); rpc.coins.set(p.wallet.s, 9999); await pause(at + 61000 - Date.now()); const r = await p.vote(id, n, true); assert.equal(r.s, 403, JSON.stringify(r.b)); assert.match(r.b.error, /not hold enough/); const now = (await polls()).find((x) => x.n === n); assert.deepEqual([now.yes, now.no], [old.yes, old.no]);
});
