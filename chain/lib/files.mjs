// The files of new apps: program, page, source and card, each named by its fingerprint. Written once and never changed. Only the card of a post goes, when the post has to go. See docs/BUILD.md
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'; import { join } from 'node:path';
import { sha } from './bytes.mjs'; import { safe } from './store.mjs';
export const MOST = { program: 65536, state: 131072, page: 200 * 1024, card: 4096, source: 1 << 20 };
const OLD = new Set(['crown', 'wall', 'names', 'vote', 'fuel', 'apps', 'island', 'arena']), PRINT = /^[0-9a-f]{64}$/;
/** all of it or nothing, also when the power goes out in the middle */
export function save(dir, name, data) { const t = join(dir, `.new-${name}`); safe(t, data); renameSync(t, join(dir, name)); const fd = openSync(dir, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } }
export const idOf = (program, card) => sha(Buffer.from(program, 'hex'), Buffer.from(card, 'hex')).toString('hex');

export class Files {
  constructor(dir) { this.dir = dir; /** cards that were taken away -> what is left of them */ this.gone = new Map(); mkdirSync(dir, { recursive: true }); for (const n of readdirSync(dir)) if (n.startsWith('.new-')) rmSync(join(dir, n)); }
  /** keeps the bytes and answers their fingerprint */
  put(bytes) { const print = sha(bytes).toString('hex'); if (!this.get(print)) save(this.dir, print, bytes); return print; }
  drop(print) { if (PRINT.test(print)) rmSync(join(this.dir, print), { force: true }); }
  /** the bytes with this fingerprint. null = not here, or not the right ones any more */
  get(print) { if (!PRINT.test(print)) return null; let b; try { b = readFileSync(join(this.dir, print)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } return sha(b).toString('hex') === print ? b : null; }
  /** the card of an app, when all of its files are here. Throws a sentence that names the one that is not */
  card(print) { const need = (what, p) => { const b = this.get(p); if (!b) throw new Error(`${what} of an app is missing, or it is not the right one: ${p}`); return b; }, card = this.gone.get(print) ?? JSON.parse(need('the card', print).toString('utf8')); if (card.page) need('the page', card.page); need('the source', card.source); return card; }
}

const plain = (t, most) => typeof t === 'string' && t.length <= most && /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(t);
/** reads the finished files of an app from out/<slug>. Throws a sentence when they do not fit together */
export function readApp(out, slug) {
  const no = (why) => { throw new Error(`${slug}: ${why}`); }; if (!/^[a-z][a-z0-9-]{1,23}$/.test(slug ?? '') || OLD.has(slug)) throw new Error('This is not a name for an app.');
  const dir = join(out, slug), read = (n) => { try { return readFileSync(join(dir, n)); } catch { return no(`the file ${n} is not there.`); } }; if (!existsSync(dir)) no('there is no such app in builds/out.');
  const program = read('app.so'), source = read('app.rs'), card = read('card.json'), hex = (b) => sha(b).toString('hex'); if (card.length > MOST.card) no('the card is too big.'); if (program.length > MOST.program) no('the program is too big.'); if (source.length > MOST.source) no('the source is too big.');
  let c; try { c = JSON.parse(card.toString('utf8')); } catch { no('the card is not JSON.'); }
  if (c?.v !== 1 || c.slug !== slug || !plain(c.name, 24) || !plain(c.by, 30) || typeof c.idea !== 'string' || typeof c.about !== 'string' || !Array.isArray(c.rules)) no('the card is not right.'); if (!Number.isInteger(c.size) || c.size < 1 || c.size > MOST.state) no('the size of the state is not right.');
  const page = c.page === null ? null : read('page.html'); if (page && (page.length > MOST.page || hex(page) !== c.page)) no('the page is too big, or not the one in the card.'); if (hex(source) !== c.source) no('the source is not the one in the card.');
  // when the idea came and when the files were made, if somebody wrote it down
  const times = {}; try { const t = JSON.parse(readFileSync(join(dir, 'times.json'), 'utf8')); for (const k of ['idea', 'built']) if (Number.isSafeInteger(t[k]) && t[k] > 0) times[k] = t[k]; } catch { /* nobody did */ }
  const prints = { program: hex(program), card: hex(card), page: c.page, source: c.source }; return { ...prints, print: prints.card, card: c, id: idOf(prints.program, prints.card), times, files: [program, source, ...(page ? [page] : []), card] };
}
