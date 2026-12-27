// One folder per chain: settings.json (the exact text), page.json (about, picture, links, coin), blocks.bin (u32 length + block, only ever added to).
import { closeSync, existsSync, fstatSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs'; import { open, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
export const MAX_BLOCK = 1 << 18;
export const safe = (path, data) => { const fd = openSync(path, 'w'); try { writeSync(fd, data); fsyncSync(fd); } finally { closeSync(fd); } };
/** one piece of saving at a time, and in between every chain whose time has come makes its block */
let last = Promise.resolve(); export const breath = () => (last = last.then(() => new Promise((go) => setImmediate(go))));
/** a small file that changes often. It is written beside everything else, always with its newest words. put() answers when they are safely on the disk */
export class Later {
  #run = null; #next = null;
  constructor(path) { this.path = path; }
  put(words) { this.words = words; return (this.#next ??= (async () => { await this.#run?.catch(() => {}); this.#run = this.#next; this.#next = null; await this.#write(this.words()); })()); }
  async #write(data) { const t = this.path + '.new', f = await open(t, 'w', 0o600); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); } await rename(t, this.path); const d = await open(dirname(this.path), 'r'); try { await d.sync(); } finally { await d.close(); } }
  /** waits for what is still being written */
  async done() { await (this.#next ?? this.#run)?.catch(() => {}); }
}
export class Store {
  constructor(dir) { this.dir = dir; mkdirSync(dir, { recursive: true }); for (const n of readdirSync(dir)) if (n.startsWith('.new-')) rmSync(join(dir, n), { recursive: true }); }
  /** the folders coins, splits, builds and files are not chains: prepared coins, hard forks and new apps live there */
  list() { return readdirSync(this.dir, { withFileTypes: true }).filter((d) => d.isDirectory() && /^[a-z0-9-]{2,20}$/.test(d.name) && (!/^(coins|splits|builds|files)$/.test(d.name) || existsSync(join(this.dir, d.name, 'settings.json')))).map((d) => d.name).sort(); }
  /** [mint, slug] of every coin that has a chain, also when the chain is not served */
  coins() { return this.list().flatMap((slug) => { try { const { coin } = JSON.parse(readFileSync(join(this.dir, slug, 'page.json'), 'utf8')); return coin ? [[coin.mint, slug]] : []; } catch { return []; } }); }
  has(slug) { return existsSync(join(this.dir, slug)); }
  /** all at once or not at all */
  create(slug, settings, page) { const t = join(this.dir, `.new-${slug}`); mkdirSync(t); safe(join(t, 'settings.json'), settings); safe(join(t, 'page.json'), JSON.stringify(page)); writeFileSync(join(t, 'blocks.bin'), ''); renameSync(t, join(this.dir, slug)); return this.open(slug); }
  /** another page.json for a chain that is there: the old one or the new one, never half of it */
  page(slug, page) { const d = join(this.dir, slug), t = join(d, 'page.new'); safe(t, JSON.stringify(page)); renameSync(t, join(d, 'page.json')); }
  open(slug) { const d = join(this.dir, slug); return { settings: readFileSync(join(d, 'settings.json'), 'utf8'), page: JSON.parse(readFileSync(join(d, 'page.json'), 'utf8')), file: new BlockFile(join(d, 'blocks.bin')) }; }
}
export class BlockFile {
  constructor(path) { this.path = path; this.fd = openSync(path, 'a+'); this.size = fstatSync(this.fd).size; /** where each block starts */ this.at = []; }
  read(from, to) { const b = Buffer.allocUnsafe(to - from); let n = 0; while (n < b.length) { const r = readSync(this.fd, b, n, b.length - n, from + n); if (!r) throw new Error('the file is shorter than it should be'); n += r; } return b; }
  end(i) { return i + 1 < this.at.length ? this.at[i + 1] : this.size; }
  /** the i-th block of this file, with its length in front */
  raw(i, j = i) { return this.read(this.at[i], this.end(j)); }
  add(block) {
    const l = Buffer.alloc(4); l.writeUInt32LE(block.length); const b = Buffer.concat([l, block]);
    try { let n = 0; while (n < b.length) n += writeSync(this.fd, b, n); } catch (e) { try { ftruncateSync(this.fd, this.size); } catch { /* the next start cuts it off */ } throw e; }
    this.at.push(this.size); this.size += b.length;
  }
  sync() { fsyncSync(this.fd); }
  close() { closeSync(this.fd); }
  /** walks through the file from the start and finds every block. A half-written last one is cut off and kept next to the file */
  *scan() {
    let from = 0, buf = Buffer.alloc(0), pos = 0; this.at = [];
    for (;;) {
      if (buf.length - pos < 4 + MAX_BLOCK && from + buf.length < this.size) { const start = from + pos; buf = this.read(start, Math.min(this.size, start + (1 << 20))); from = start; pos = 0; }
      const left = buf.length - pos, here = from + pos; if (!left) return; const len = left >= 4 ? buf.readUInt32LE(pos) : 0;
      if (left >= 4 && (len < 148 || len > MAX_BLOCK)) throw new Error('there is something in the file that is not a block');
      if (left < 4 || left < 4 + len) { writeFileSync(`${this.path}.cut-${Date.now()}`, buf.subarray(pos)); ftruncateSync(this.fd, here); this.size = here; fsyncSync(this.fd); return; }
      this.at.push(here); yield buf.subarray(pos + 4, pos + 4 + len); pos += 4 + len;
    }
  }
}
