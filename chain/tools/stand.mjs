// A chain server to look at the pages with: a data folder of its own, a pretend Solana, 12 test holders, the ballot, and the apps up to try. Nothing here is real.
//   node chain/tools/stand.mjs [--fresh] [--copy <folder with fork.bin and chains.json>] [--port 4700] [--wait 20]     runs until Ctrl C. --wait: seconds from a won vote to live
// --copy takes the first 5,979 real blocks: a test server has a key of its own, so it can only go on from before the first vote.
//   node chain/tools/stand.mjs show                      every app and where it is
//   node chain/tools/stand.mjs open <slug> [minutes, 5]  opens the vote
//   node chain/tools/stand.mjs vote <slug> <yes> <no>    that many of the 12 test holders vote. Again = they change their mind
//   node chain/tools/stand.mjs whole <slug>              the whole way: opens a vote of 20 seconds, 11 yes and 1 no, countdown, live
//   node chain/tools/stand.mjs act <slug> <hex> [holder 1..12] | order <what> ...     an action in a live app | the same orders as chain/tools/build.mjs
// The site next to it: NEXT_PUBLIC_CHAIN_URL=http://127.0.0.1:4700 NEXT_PUBLIC_SOLANA_RPC=http://127.0.0.1:4790
import { createServer } from 'node:http'; import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
import { order } from './build.mjs'; import { pause, server, solana, visitor } from './kit.mjs';
const A = process.argv.slice(2), flag = (n, d) => (A.includes(n) ? A[A.indexOf(n) + 1] : d), PORT = Number(flag('--port', 4700)), HAND = PORT + 91, DATA = process.env.STAND_DATA || fileURLToPath(new URL('../test-data', import.meta.url)), OUT = process.env.BUILDS_DIR || fileURLToPath(new URL('../builds/out', import.meta.url));
if (A[0] && !A[0].startsWith('--')) {
  const port = A.includes('--port'), args = port ? A.filter((_, i) => i !== A.indexOf('--port') && i !== A.indexOf('--port') + 1) : A; let r; try { r = await fetch(`http://127.0.0.1:${HAND}/`, { method: 'POST', body: JSON.stringify(args) }); } catch { console.error('The stand does not run.'); process.exit(1); } console.log(await r.text()); process.exit(r.ok ? 0 : 1);
}
if (A.includes('--fresh')) rmSync(DATA, { recursive: true, force: true });
const from = flag('--copy'); if (from && !existsSync(join(DATA, 'fork'))) {
  const c = JSON.parse(readFileSync(join(from, 'chains.json'), 'utf8')).find((x) => x.slug === 'fork'), b = readFileSync(join(from, 'fork.bin')); let at = 0; for (let n = 0; n < 5979 && at < b.length; n++) at += 4 + b.readUInt32LE(at); mkdirSync(join(DATA, 'fork'), { recursive: true });
  writeFileSync(join(DATA, 'fork/settings.json'), c.settings); writeFileSync(join(DATA, 'fork/page.json'), JSON.stringify({ about: 'A test copy.', pic: '', links: {} })); writeFileSync(join(DATA, 'fork/blocks.bin'), b.subarray(0, at));
}
const rpc = await solana(PORT + 90), run = await server({ PORT: String(PORT), DATA_DIR: DATA, SOLANA_RPC: rpc.url, LIVE_WAIT: String(Number(flag('--wait', 20)) * 1000), BUILDS_DIR: OUT }, { quiet: false }), log = (...a) => console.log('[stand]', ...a), hand = (...a) => order(DATA, a), me = visitor(run.url), apps = async () => (await me.call('/builds')).b.apps, app = async (slug) => { const b = (await apps()).find((x) => x.slug === slug); if (!b) throw new Error(`There is no app called ${slug}.`); return b; };
const holders = Array.from({ length: 12 }, () => visitor(run.url)); for (const h of holders) await h.signIn(); log('12 test holders are signed in');
const built = readdirSync(OUT).filter((s) => existsSync(join(OUT, s, 'card.json'))); for (const slug of [...built].sort((a) => (a === 'ballot' ? -1 : 1))) { const b = (await apps()).find((x) => x.slug === slug); try { if (slug === 'ballot') { if (b?.state !== 'live') await hand('put-in', slug); } else if (!b || b.state === 'try') await hand('try', slug); log(slug, (await app(slug)).state); } catch (e) { log(slug, 'NOT IN:', e.message); } }
const ballot = async () => (await app('ballot')).id;
async function vote(slug, yes, no) {
  const b = await app(slug); if (b.state !== 'vote') throw new Error(`There is no open vote on ${slug}. It is in the state "${b.state}".`); if (yes + no > 12) throw new Error('There are only 12 test holders.'); const id = await ballot();
  const l = await Promise.all(holders.slice(0, yes + no).map((h, i) => h.vote(id, b.poll.n, i < yes))); await pause(1100); return { said: [...new Set(l.filter((r) => r.s !== 200).map((r) => r.b.error))], poll: (await app(slug)).poll };
}
const until = async (slug, states, ms) => { for (const t = Date.now(); Date.now() - t < ms; await pause(300)) { const b = await app(slug); if (states.includes(b.state)) return b; } throw new Error(`${slug} is still in the state "${(await app(slug)).state}".`); };
async function command([what, slug, a, b]) {
  if (what === 'show') return (await apps()).map((x) => `${x.slug.padEnd(16)} ${x.state}${x.paused ? ', paused' : ''}${x.poll ? `, vote ${x.poll.n}: ${x.poll.yes} yes, ${x.poll.no} no` : ''}${x.block ? `, block ${x.block}` : ''}`).join('\n');
  if (what === 'open') return hand('vote', slug, String(Number(a ?? 5) / 60)); if (what === 'vote') return vote(slug, Number(a), Number(b ?? 0));
  if (what === 'whole') { await hand('vote', slug, String(20 / 3600)); await vote(slug, 11, 1); return until(slug, ['live', 'lost'], 60000 + Number(flag('--wait', 20)) * 1000); }
  if (what === 'act') return (await holders[Number(b ?? 1) - 1].act('fork', (await app(slug)).id, Buffer.from(a, 'hex'))).b; if (what === 'order') return hand(slug, ...[a, b].filter((x) => x !== undefined)); throw new Error('I do not know this command.');
}
const desk = createServer(async (q, r) => { let t = ''; for await (const d of q) t += d; try { if (q.headers.origin) throw new Error('Not from a page.'); const o = await command(JSON.parse(t)); r.end(typeof o === 'string' ? o : JSON.stringify(o, null, 2)); } catch (e) { r.writeHead(400); r.end(e.message); } }); desk.listen(HAND, '127.0.0.1', () => log(`ready: ${run.url}, pretend Solana ${rpc.url}`));
let ending = false; const end = async () => { if (ending) return; ending = true; desk.close(); rpc.close(); await run.down(); process.exit(0); }; process.on('SIGINT', end); process.on('SIGTERM', end); run.p.on('exit', (c) => { if (ending) return; log('the server ended', c); process.exit(1); });
