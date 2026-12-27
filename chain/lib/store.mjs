// One folder per chain: settings.json (the exact text), page.json (about, picture, links, coin), blocks.bin (u32 length + block, only ever added to), tip.bin (the newest block, while it waits for the next one).
import { closeSync, constants, existsSync, fstatSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs'; import { open, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SEAL, sha } from './bytes.mjs';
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
const record = (block) => { const l = Buffer.alloc(4); l.writeUInt32LE(block.length); return Buffer.concat([l, block]); }, EMPTY = Buffer.alloc(0), /** so many blocks in a row may leave their signature to a later one: the engine's rule */ RUN = 63;
/** Blocks are only ever added to blocks.bin. On a quantum-safe chain the newest block waits in tip.bin when it is empty: it goes into the file without its signature if the next one is by the same maker, because that one signs for it too (docs/QUANTUM.md). To everybody who reads, both files are one */
export class BlockFile {
  constructor(path) { this.path = path; this.fd = openSync(path, 'a+'); /** bytes in blocks.bin */ this.done = fstatSync(this.fd).size; this.tipPath = join(dirname(path), 'tip.bin'); this.tipFd = 0; this.tip = EMPTY; /** blocks without a signature at the end of blocks.bin. Not known at the start, so the first one keeps it */ this.run = RUN; /** where each block starts */ this.at = []; }
  get size() { return this.done + this.tip.length; }
  #disk(from, to) { const b = Buffer.allocUnsafe(to - from); let n = 0; while (n < b.length) { const r = readSync(this.fd, b, n, b.length - n, from + n); if (!r) throw new Error('the file is shorter than it should be'); n += r; } return b; }
  read(from, to) { const { done, tip } = this; if (to <= done) return this.#disk(from, to); return Buffer.concat([from < done ? this.#disk(from, done) : EMPTY, tip.subarray(Math.max(0, from - done), to - done)]); }
  end(i) { return i + 1 < this.at.length ? this.at[i + 1] : this.size; }
  /** the i-th block of this file, with its length in front */
  raw(i, j = i) { return this.read(this.at[i], this.end(j)); }
  /** hold: an empty block with a new signature. same: the block before it is by the same maker */
  add(block, hold = false, same = false) {
    const one = record(block), out = []; let run = 0;
    if (this.tip.length) { const thin = same && this.run < RUN; out.push(thin ? record(this.tip.subarray(4, this.tip.length - SEAL)) : this.tip); if (thin) run = this.run + 1; } if (!hold) { out.push(one); run = 0; }
    const b = Buffer.concat(out); try { let n = 0; while (n < b.length) n += writeSync(this.fd, b, n); } catch (e) { try { ftruncateSync(this.fd, this.done); } catch { /* the next start cuts it off */ } throw e; }
    this.done += b.length; if (this.tip.length || !hold) this.run = run; this.at.push(hold ? this.done : this.done - one.length); this.tip = hold ? one : EMPTY; if (hold) this.#keepTip();
  }
  /** the place in blocks.bin where it belongs, its fingerprint, and the block */
  #keepTip() { const p = Buffer.alloc(8); p.writeBigUInt64LE(BigInt(this.done)); this.#tipOpen(); const b = Buffer.concat([p, sha(p, this.tip), this.tip]); let n = 0; while (n < b.length) n += writeSync(this.tipFd, b, n, b.length - n, n); }
  /** the block in tip.bin, if it belongs to the end of blocks.bin */
  #oldTip() { let b; try { b = readFileSync(this.tipPath); } catch (e) { if (e.code === 'ENOENT') return EMPTY; throw e; } if (b.length < 44 || Number(b.readBigUInt64LE(0)) !== this.done) return EMPTY; const one = b.subarray(40, 44 + b.readUInt32LE(40)); return sha(b.subarray(0, 8), one).equals(b.subarray(8, 40)) ? one : EMPTY; }
  sync() { fsyncSync(this.fd); if (this.tip.length) fsyncSync(this.#tipOpen()); }
  /** after a restart the newest block came out of tip.bin, and nobody has opened it for writing yet */
  #tipOpen() { return (this.tipFd ||= openSync(this.tipPath, constants.O_RDWR | constants.O_CREAT, 0o600)); }
  close() { closeSync(this.fd); if (this.tipFd) closeSync(this.tipFd); }
  /** takes the last blocks away. They are kept next to the file */
  cut(k) { const here = this.at[this.at.length - k]; writeFileSync(`${this.path}.cut-${Date.now()}`, this.read(here, this.size)); this.tip = EMPTY; if (here < this.done) { ftruncateSync(this.fd, here); this.done = here; } fsyncSync(this.fd); this.at.length -= k; }
  /** walks through the file from the start and finds every block. A half-written last one is cut off and kept next to the file */
  *scan() {
    let from = 0, buf = Buffer.alloc(0), pos = 0; this.at = []; this.tip = EMPTY; this.run = RUN;
    for (;;) {
      if (buf.length - pos < 4 + MAX_BLOCK && from + buf.length < this.done) { const start = from + pos; buf = this.#disk(start, Math.min(this.done, start + (1 << 20))); from = start; pos = 0; }
      const left = buf.length - pos, here = from + pos; if (!left) break; const len = left >= 4 ? buf.readUInt32LE(pos) : 0;
      if (left >= 4 && (len < 148 || len > MAX_BLOCK)) throw new Error('there is something in the file that is not a block');
      if (left < 4 || left < 4 + len) { writeFileSync(`${this.path}.cut-${Date.now()}`, buf.subarray(pos)); ftruncateSync(this.fd, here); this.done = here; fsyncSync(this.fd); break; }
      this.at.push(here); yield buf.subarray(pos + 4, pos + 4 + len); pos += 4 + len;
    }
    const tip = this.#oldTip(); if (tip.length) { this.at.push(this.done); this.tip = tip; yield tip.subarray(4); }
  }
}
