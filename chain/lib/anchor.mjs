// Writes every chain into Solana: once in a while one tiny transaction with a memo. In it stands one fingerprint over the newest block of every chain. From then on nobody can change a block before it without everybody seeing it, Fork included.
// It costs the fee of a Solana transaction (5,000 lamports), so it only runs with ANCHOR=1 and a little SOL on the address it names. See docs/ANCHOR.md
import { createPrivateKey, createPublicKey, sign } from 'node:crypto'; import { mkdirSync, readFileSync, readdirSync } from 'node:fs'; import { join } from 'node:path';
import { b58, sha, unb58 } from './bytes.mjs'; import { keep } from './holders.mjs'; import { safe } from './store.mjs';
export const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', LEAF = 'fork anchor leaf', NODE = 'fork anchor node';
const DER = Buffer.from('302e020100300506032b657004220420', 'hex'), u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
/** one chain in the tree: which chain, which block, its hash */
export const leafOf = (id, height, hash) => sha(LEAF, Buffer.from(id, 'hex'), u64(height), Buffer.from(hash, 'hex'));
/** all layers of the tree, the leaves first. A last one without a partner goes up as it is */
export function tree(leaves) { const l = [leaves]; while (l[l.length - 1].length > 1) { const a = l[l.length - 1], b = []; for (let i = 0; i < a.length; i += 2) b.push(i + 1 < a.length ? sha(NODE, a[i], a[i + 1]) : a[i]); l.push(b); } return l; }
/** what has to be hashed with a leaf to get to the root: [on the left?, hash] */
export const pathOf = (layers, i) => { const p = []; for (const l of layers.slice(0, -1)) { const j = i ^ 1; if (j < l.length) p.push([j < i ? 1 : 0, l[j].toString('hex')]); i >>= 1; } return p; };
export const climb = (leaf, path) => path.reduce((h, [left, x]) => (left ? sha(NODE, Buffer.from(x, 'hex'), h) : sha(NODE, h, Buffer.from(x, 'hex'))), leaf);
export const wordsOf = (count, root) => `fork anchor v1 ${count} ${root.toString('hex')}`;
/** the whole transaction: one signer, who also pays, and one memo */
export function memoTx(secret, words, blockhash) { const k = createPrivateKey({ key: Buffer.concat([DER, secret]), format: 'der', type: 'pkcs8' }), pub = createPublicKey(k).export({ type: 'spki', format: 'der' }).subarray(12), d = Buffer.from(words); if (d.length > 127) throw new Error('too long'); const m = Buffer.concat([Buffer.from([1, 0, 1, 2]), pub, unb58(MEMO), unb58(blockhash), Buffer.from([1, 1, 1, 0, d.length]), d]), s = sign(null, m, k); return { tx: Buffer.concat([Buffer.from([1]), s, m]), sig: b58(s) }; }

export class Anchor {
  /** o: dir, solana (asks Solana), chains() -> [{slug, id, height, hash}], every (ms), log */
  constructor(o) { Object.assign(this, o); mkdirSync(this.dir, { recursive: true, mode: 0o700 }); this.secret = keep(this.dir, 'key'); this.address = b58(createPublicKey(createPrivateKey({ key: Buffer.concat([DER, this.secret]), format: 'der', type: 'pkcs8' })).export({ type: 'spki', format: 'der' }).subarray(12)); this.busy = false; /** what Solana has said yes to, newest last */ this.done = []; for (const n of readdirSync(this.dir).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)).slice(-500)) try { this.done.push(JSON.parse(readFileSync(join(this.dir, n), 'utf8'))); } catch { /* cut off by a power cut: it is only a note, Solana has the real one */ } }
  get due() { return !this.busy && Date.now() >= (this.later ?? 0) && Date.now() - (this.done.at(-1)?.time ?? 0) >= this.every; }
  async write() {
    if (this.busy) return null; this.busy = true; try {
      const list = this.chains().sort((a, b) => (a.id < b.id ? -1 : 1)), last = this.done.at(-1); if (!list.length || (last && list.length === last.list.length && list.every((c, i) => c.id === last.list[i].id && c.hash === last.list[i].hash))) return null;
      const layers = tree(list.map((c) => leafOf(c.id, c.height, c.hash))), root = layers.at(-1)[0], { value } = await this.solana.ask('getLatestBlockhash', [{ commitment: 'finalized' }]), { tx, sig } = memoTx(this.secret, wordsOf(list.length, root), value.blockhash), raw = tx.toString('base64');
      // the same signed transaction can be sent as often as we like: Solana takes it once
      let said = ''; for (let i = 0; i < 40; i++) { if (i % 5 === 0) try { await this.solana.ask('sendTransaction', [raw, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3 }]); } catch (e) { said = e.message; } const s = (await this.solana.ask('getSignatureStatuses', [[sig], { searchTransactionHistory: true }]))?.value?.[0]; if (s?.err) throw new Error('Solana refused it'); if (s?.confirmationStatus === 'finalized') { const a = { time: Date.now(), slot: s.slot, sig, root: root.toString('hex'), list }; safe(join(this.dir, `${a.time}.json`), Buffer.from(JSON.stringify(a))); this.done.push(a); this.log('written into Solana', list.length, 'chains', sig); return a; } await new Promise((r) => setTimeout(r, this.pause ?? 1500)); }
      throw new Error(said || 'Solana did not finish it');
    } finally { this.busy = false; }
  }
  /** the newest proof for one chain: block, hash, the way to the fingerprint, and the transaction it stands in */
  proof(id) { for (let k = this.done.length - 1; k >= 0; k--) { const a = this.done[k], i = a.list.findIndex((c) => c.id === id); if (i < 0) continue; const { height, hash } = a.list[i]; return { sig: a.sig, slot: a.slot, time: a.time, count: a.list.length, root: a.root, height, hash, path: pathOf(tree(a.list.map((c) => leafOf(c.id, c.height, c.hash))), i), by: this.address }; } return null; }
}
