// Fork's hand on new apps. It only works on the computer the server runs on: it leaves one file for the server and waits for the answer.
//   node chain/tools/build.mjs <data dir> ideas | show | reports
//   open-idea <id> | no-idea <id> | build-idea <id> <slug>     an idea: show it, not this one, we are building it as <slug>
//   try <slug> | vote <slug> [hours, 48] | put-in <slug>       put it up to try, open the vote, put it in without a vote
//   take-back <slug> <number>                                  a quiz day with a wrong question counts for nobody
//   pause <slug> | go-on <slug>                                works in every state: a paused app that won waits too
import { randomBytes } from 'node:crypto'; import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
export async function order(data, args, wait = 60000) {
  const dir = join(data, '.fork/orders'); if (!existsSync(dir)) throw new Error('The server did not run on this data folder yet.'); const id = `${Date.now()}-${randomBytes(4).toString('hex')}`, f = join(dir, id);
  writeFileSync(`${f}.new`, JSON.stringify(args)); renameSync(`${f}.new`, `${f}.json`);
  for (const t = Date.now(); Date.now() - t < wait; await new Promise((r) => setTimeout(r, 100))) if (existsSync(`${f}.done`)) { const a = JSON.parse(readFileSync(`${f}.done`, 'utf8')); rmSync(`${f}.done`); if (a.error) throw new Error(a.error); return a.ok; }
  if (existsSync(`${f}.json`)) { rmSync(`${f}.json`); throw new Error('The server does not answer. Nothing was done.'); } throw new Error('The server is still working on it. Look with "show".');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [data, ...args] = process.argv.slice(2); if (!data || !args.length) { console.error('node chain/tools/build.mjs <data dir> ideas|show|reports|open-idea <id>|no-idea <id>|build-idea <id> <slug>|try <slug>|vote <slug> [hours]|put-in <slug>|pause <slug>|go-on <slug>'); process.exit(1); }
  try { console.log(JSON.stringify(await order(data, args), null, 2)); } catch (e) { console.error(e.message); process.exit(1); }
}
