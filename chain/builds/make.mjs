// Makes the files of an app: node chain/builds/make.mjs [slug ...]     (without a slug: all of them)
// In:  chain/builds/<slug>/{app.rs, page.html, meta.json}    Out: chain/builds/out/<slug>/{app.so, app.rs, page.html, card.json, times.json}
// Needs Solana's compiler, platform-tools v1.59: PLATFORM_TOOLS=<folder>, else ~/Library/Caches/fork-platform-tools/v1.59
// The files that go live are made on a Mac. macOS and Linux do not give the same bytes.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { homedir, tmpdir } from 'node:os'; import { join } from 'node:path';
const HERE = new URL('.', import.meta.url).pathname, TOOLS = process.env.PLATFORM_TOOLS || join(homedir(), 'Library/Caches/fork-platform-tools/v1.59');
const sha = (b) => createHash('sha256').update(b).digest(), hex = (b) => b.toString('hex'), TAKEN = ['crown', 'wall', 'names', 'vote', 'fuel', 'apps', 'island', 'arena'];
export const MOST = { program: 65536, state: 131072, page: 200 * 1024, card: 4096 };
const plain = (t, most) => typeof t === 'string' && t.length >= 1 && t.length <= most && /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(t);
/** everything that is wrong with a card and its page. [] = fine */
export function faults(m, page) {
  const bad = [], say = (ok, t) => { if (!ok) bad.push(t); }, words = (o, most) => o && typeof o === 'object' && Object.entries(o).every(([k, v]) => /^\d{1,10}$/.test(k) && typeof v === 'string' && v.length > 0 && v.length <= most);
  say(/^[a-z][a-z0-9-]{1,23}$/.test(m.slug) && !TAKEN.includes(m.slug), 'slug'); say(plain(m.name, 24), 'name: 1 to 24 plain letters'); say(plain(m.by, 30), 'by: 1 to 30 plain letters');
  say(typeof m.idea === 'string' && m.idea.length > 0 && m.idea.length <= 280, 'idea: 1 to 280 letters'); say(typeof m.about === 'string' && m.about.length > 0 && m.about.length <= 140, 'about: 1 to 140 letters');
  say(Array.isArray(m.rules) && m.rules.length <= 6 && m.rules.every((r) => typeof r === 'string' && r.length <= 160), 'rules: at most 6, each at most 160 letters');
  say(Number.isInteger(m.size) && m.size >= 1 && m.size <= MOST.state, 'size'); say(words(m.says, 40), 'says: number -> at most 40 letters'); say(words(m.no, 120), 'no: number -> at most 120 letters');
  say(m.height && ['phone', 'wide'].every((k) => Number.isInteger(m.height[k]) && m.height[k] >= 240 && m.height[k] <= 1000), 'height: phone and wide, 240 to 1000');
  say(Array.isArray(m.try) && m.try.every((t) => Number.isInteger(t.day) && t.day >= 0 && /^([0-9a-f]{2}){1,127}$/.test(t.data)), 'try');
  if (page !== null) { say(Buffer.byteLength(page) <= MOST.page, 'page: at most 200 KB'); const t = page.replaceAll('http://www.w3.org/2000/svg', '').replaceAll('http://www.w3.org/1999/xlink', ''); say(!/(https?:|wss?:)?\/\/[a-z0-9-]+\.[a-z]/i.test(t), 'page: no outside address'); /* the same list the box on the site refuses, src/lib/box.ts */ say(!/<(?=(?:iframe|frame|frameset|fencedframe|portal|object|embed|applet|link|base|form)(?:[\s/>]|$)|template[^>]*shadowroot)/i.test(page), 'page: no iframe, frame, object, embed, link, base, form or shadow root, also not inside a script'); }
  return bad;
}
export function make(slug) {
  const from = join(HERE, slug), to = join(HERE, 'out', slug), m = JSON.parse(readFileSync(join(from, 'meta.json'), 'utf8')), page = existsSync(join(from, 'page.html')) ? readFileSync(join(from, 'page.html'), 'utf8') : null, bad = faults(m, page);
  if (m.slug !== slug) bad.push('the slug is not the name of the folder'); if (bad.length) throw new Error(`${slug}: ${bad.join('; ')}`);
  // from inside an empty folder with plain file names, so no path of this computer gets into the program
  const work = mkdtempSync(join(tmpdir(), 'fork-app-')); let so;
  try {
    copyFileSync(join(from, 'app.rs'), join(work, 'app.rs')); copyFileSync(join(HERE, 'kit/entry.rs'), join(work, 'entry.rs'));
    execFileSync(join(TOOLS, 'rust/bin/rustc'), ['--edition', '2021', '--crate-type', 'cdylib', '--target', 'sbpf-solana-solana', '-C', 'opt-level=2', '-C', 'panic=abort', '-C', 'lto=fat', '-C', 'strip=symbols', '-C', `linker=${join(TOOLS, 'llvm/bin/ld.lld')}`, '-o', 'app.so', 'app.rs'], { cwd: work, stdio: 'inherit' });
    so = readFileSync(join(work, 'app.so'));
  } finally { rmSync(work, { recursive: true }); }
  if (so.length > MOST.program) throw new Error(`${slug}: the program has ${so.length} bytes, at most ${MOST.program}`);
  const source = `// ===== app.rs =====\n${readFileSync(join(from, 'app.rs'), 'utf8')}\n// ===== entry.rs =====\n${readFileSync(join(HERE, 'kit/entry.rs'), 'utf8')}`;
  const card = JSON.stringify({ v: 1, slug, name: m.name, by: m.by, idea: m.idea, about: m.about, rules: m.rules, size: m.size, page: page === null ? null : hex(sha(page)), source: hex(sha(source)), says: m.says, no: m.no, height: m.height, keeper: m.keeper ?? null, try: m.try });
  if (Buffer.byteLength(card) > MOST.card) throw new Error(`${slug}: the card has ${Buffer.byteLength(card)} bytes, at most ${MOST.card}`);
  // real times for the story of an app. "built" only moves when the program or the card did, "idea" is `asked` in meta.json
  const had = (f) => (existsSync(join(to, f)) ? readFileSync(join(to, f)) : null), old = had('times.json') ? JSON.parse(had('times.json')) : {}, same = had('app.so')?.equals(so) && had('card.json')?.equals(Buffer.from(card));
  const times = { ...(Number.isInteger(m.asked) ? { idea: m.asked } : {}), built: same && old.built ? old.built : Date.now() };
  mkdirSync(to, { recursive: true }); writeFileSync(join(to, 'app.so'), so); writeFileSync(join(to, 'app.rs'), source); if (page !== null) writeFileSync(join(to, 'page.html'), page); writeFileSync(join(to, 'card.json'), card); writeFileSync(join(to, 'times.json'), JSON.stringify(times));
  return { slug, id: hex(sha(Buffer.concat([sha(so), sha(card)]))), program: so.length, state: m.size, page: page === null ? 0 : Buffer.byteLength(page) };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const all = process.argv.slice(2); for (const slug of all.length ? all : readdirSync(HERE, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(HERE, d.name, 'meta.json'))).map((d) => d.name)) console.log(JSON.stringify(make(slug)));
}
