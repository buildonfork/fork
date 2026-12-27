import { b58 } from './bytes.mjs';
// The engine: one wasm file, numbers in, numbers out. The browsers run the very same file.
export const WRONG = {
  1: 'The block is not in the right shape.', 2: 'The block does not have the next number.', 3: 'The block does not follow the one before it.',
  4: 'The hash does not fit what is in the block.', 5: 'The actions did something else than the block says.', 6: 'The state after the block is not what the block says.', 7: 'There is an action in the block that must not be there.',
  8: 'The signature of the maker is wrong.', 9: 'The program of an app is missing, or it is not the one the block names.',
};
export class Engine {
  /** files: where the programs of new apps are, by fingerprint */
  constructor(module, files = null) { this.files = files; /** the fingerprint of the program that check could not find */ this.missing = ''; this.x = new WebAssembly.Instance(module, {}).exports; this.x.start?.(); }
  #with(bytes, f) { const { x } = this, p = x.take(bytes.length); new Uint8Array(x.memory.buffer).set(bytes, p); const r = f(p, bytes.length); x.give(p, bytes.length); return r; }
  #out() { const { x } = this; return Buffer.from(new Uint8Array(x.memory.buffer, x.out_ptr(), x.out_len())); }
  #err() { const { x } = this; return Buffer.from(new Uint8Array(x.memory.buffer, x.err_ptr(), x.err_len())).toString('utf8'); }
  open(settings) { const id = this.#with(Buffer.from(settings), (p, n) => this.x.open(p, n)); if (!id) throw new Error(`The engine refused these settings. ${this.#err()}`); return id; }
  fork(from, settings) { const id = this.#with(Buffer.from(settings), (p, n) => this.x.fork(from, p, n)); if (!id) throw new Error(`The engine refused this fork. ${this.#err()}`); return id; }
  /** a second one with all of its state, to try something out */
  copy(id) { const n = this.x.copy(id); if (!n) throw new Error(`The engine could not copy a chain. ${this.#err()}`); return n; }
  drop(id) { this.x.drop_chain(id); }
  chainId(id) { this.x.chain_id(id); return this.#out(); }
  /** makes the next block. Answers the block and one result per action. The place of its signature is left empty: the last 2,420 bytes, or 64 when a browser makes it on a chain that has not switched */
  make(id, time, txs, maker = null) {
    const parts = maker ? [maker] : []; for (const t of txs) { const l = Buffer.alloc(4); l.writeUInt32LE(t.length); parts.push(l, t); }
    const r = this.#with(Buffer.concat(parts), (p, n) => (maker ? this.x.make_by : this.x.make)(id, BigInt(time), p, n)), block = this.#out(), why = () => { this.x.why(); return JSON.parse(this.#out().toString('utf8')); };
    return { r, block, results: txs.length ? why() : [], err: this.#err() };
  }
  /** the fuel of a key (32 bytes), in base units of the coin. null = this chain has no gas */
  fuel(id, key) { if (this.#with(key, (p, n) => this.x.fuel(id, p, n))) return null; const b = this.#out(); return { price: b.readBigUInt64LE(32), total: b.readBigUInt64LE(40), left: b.readBigUInt64LE(56) }; }
  /** the new signatures: since which block, how many blocks at the end wait for one, how many people have a key, and the address that signs for Fork's server. null = not yet */
  quantum(id) { if (this.x.quantum(id)) return null; const b = this.#out(); return { since: Number(b.readBigUInt64LE(0)), open: b.readUInt32LE(8), keys: b.readUInt32LE(12), guard: b.subarray(16, 48) }; }
  /** the new public key of an address on this chain. null = it has none */
  key(id, address) { return this.#with(address, (p, n) => this.x.key(id, p, n)) ? null : this.#out(); }
  /** the signature of the newest block, when it comes after it. true = no block waits for one */
  finish(id, seal) { return this.#with(seal, (p, n) => this.x.finish(id, p, n)) === 0; }
  /** does a block again. 0 = right */
  check(id, block) {
    for (let last = ''; ;) {
      const r = this.#with(block, (p, n) => this.x.check(id, p, n)); if (r !== 9) return r;
      // a new app: its program comes from the disk, then the same block is checked once more
      this.missing = this.#out().toString('hex'); const f = this.missing === last ? null : this.files?.get(this.missing); if (!f) return r; last = this.missing; this.file(f);
    }
  }
  /** keeps a program in memory, so that a block can name it */
  file(program) { if (this.#with(program, (p, n) => this.x.file(p, n))) throw new Error('This program is too big.'); return this.#out().toString('hex'); }
  /** why this program would not be taken in. '' = it would */
  look(program) { return this.#with(program, (p, n) => this.x.look(p, n)) ? this.#err() || 'No reason was given.' : ''; }
  /** the new apps of a chain, in the order they came */
  apps(id) {
    if (this.x.apps(id)) return []; const b = this.#out(), l = []; let at = 0; const hex = () => b.toString('hex', at, (at += 32)), text = () => { const n = b[at++]; return b.toString('latin1', at, (at += n)); };
    while (at < b.length) { const a = { i: l.length, id: hex(), program: hex(), card: hex(), size: b.readUInt32LE(at), vote: b.readUInt16LE(at + 4), paused: b[at + 6] === 1, block: Number(b.readBigUInt64LE(at + 7)) }; at += 15; a.name = text(); a.by = text(); l.push(a); } return l;
  }
  /** Solana's programs on this chain: how many accounts, their bytes, and what Fork took in. null = it has none. See docs/LAYER2.md */
  world(id) { if (this.x.world(id)) return null; const b = this.#out(), programs = []; for (let i = 12; i < b.length; i += 64) programs.push({ address: b58(b.subarray(i, i + 32)), print: b.toString('hex', i + 32, i + 64) }); return { accounts: b.readUInt32LE(0), bytes: Number(b.readBigUInt64LE(4)), programs }; }
  /** lamports u64, executable u8, owner 32, data. null = there is no such account */
  account(id, address) { return this.#with(address, (p, n) => this.x.account(id, p, n)) ? null : this.#out(); }
  /** the addresses of all accounts of a program */
  owned(id, program) { if (this.#with(program, (p, n) => this.x.owned(id, p, n))) return []; const b = this.#out(), l = []; for (let i = 0; i < b.length; i += 32) l.push(b58(b.subarray(i, i + 32))); return l; }
  /** the raw state of an app: 0 to 3 are the old ones, 16 and up the new ones. null = this chain does not have it */
  read(id, app) { return this.x.read(id, app) ? null : this.#out(); }
  /** the raw state of the i-th new app */
  state(id, i) { if (this.x.read(id, 16 + i)) throw new Error('This chain does not have that app.'); return this.#out(); }
}
