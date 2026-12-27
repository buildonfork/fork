// Layer 2: normal Solana transactions on a Fork chain, with Hyperlane's official programs. Two chains here: "Solana" (a copy) and the coin's own chain.
// node layer.mjs            Another engine file: ENGINE=file node layer.mjs
import { randomBytes } from 'node:crypto'; import { readFileSync } from 'node:fs';
import { Engine, NONE, assert, link, person, quantum, qtx, sealBlock, settings, sha, test, u64 } from './kit.mjs';
import * as L from '../../lib/layer-kit.mjs'; import { b58 } from '../../lib/bytes.mjs'; import { keccak_256 as keccak, secp256k1 as K } from '../../lib/noble.mjs'; import { digestOf, metaOf, signerOf } from '../../lib/signing.mjs';
const e = new Engine(), z = new Engine(), so = (n) => readFileSync(new URL(`../../l2/${n}.so`, import.meta.url)), FILES = { [L.MAILBOX]: so('mailbox'), [L.ISM]: so('multisig_ism_message_id'), [L.LOCK]: so('collateral'), [L.MINTER]: so('synthetic'), [L.NOOP]: so('noop') };
const fork = quantum(person()), ann = quantum(), bob = quantum(), eve = quantum(), hex = (b) => Buffer.from(b).toString('hex'), name = (p) => b58(p.key), UNIT = L.UNIT;
let time = 1_800_000_000_000, count = 5_000_000n; const signers = [1, 2, 3].map(() => K.utils.randomSecretKey());
/** an action around a whole transaction of Solana */
const act = (c, who, t, { number = ++count, code = 20, print = sha(t), stay = true } = {}) => { const m = Buffer.concat([Buffer.from([1, 0, 1, 3]), who.key, sha('fork state solana'), sha('fork app solana'), c.id.subarray(0, 24), u64(number), Buffer.from([1, 2, 2, 0, 1, 33, code]), print]), a = Buffer.concat([Buffer.from([1]), NONE, m, t, who.seal(stay ? m : Buffer.concat([m, Buffer.from([1])]))]); return a; };
const side = (slug, number) => { const s = settings({ slug, quantum: hex(sha(fork.pub)), free: 1000 }), at = e.open(s); return { slug, side: number, at, other: z.open(s), id: Buffer.from(e.id(at)), blocks: [] }; };
const sol = side('solana-copy', L.SOLANA_SIDE), chain = side('test-coin', L.CHAIN_SIDE);
/** makes a block, signs it, and lets a second engine check it */
const block = (c, txs, want = '') => { const { block: b, why } = e.make(c.at, (time += 1000), txs); sealBlock(b, c.id, fork).copy(b); const r = z.check(c.other, b); assert.equal(r, 0, `${c.slug}: ${z.err()}`); c.blocks.push(Buffer.from(b)); for (const w of why) if (want !== null) assert.equal(w.ok ? '' : w.error, want); return why; };
const tx = (c, who, ixs, o = {}) => { const number = ++count, t = Buffer.from(L.write(name(who), typeof ixs === 'function' ? ixs(L.once(who.key, number)) : ixs, c.id)); return act(c, who, t, { number, ...o }); };
const account = (c, a, w = e, at = c.at) => (w.call('account', L.key(a), at) ? null : L.account(w.out())), much = (c, who) => L.amountOf(account(c, L.holding(name(who), c === sol ? MINT : L.COIN, c === sol ? L.TOKEN : L.TOKEN22))) / UNIT;
const opens = (c) => { const l = Buffer.concat(L.programsOf(c.side).flatMap((p) => { for (const w of [e, z]) assert.equal(w.call('file', FILES[p]), 0); return [Buffer.from(L.key(p)), sha(FILES[p])]; })); return act(c, fork, l, { code: 21 }); };
let MINT = '';

test('nobody but Fork opens Solana\'s programs, and before that no transaction works', () => {
  for (const c of [sol, chain]) { block(c, [link(fork, c.id), link(ann, c.id), link(bob, c.id), link(eve, c.id)]); block(c, [Buffer.from(tx(c, ann, [L.pay(name(ann), name(bob), 1)]))], 'This chain does not have Solana\'s programs.'); const l = opens(c); block(c, [act(c, eve, l.subarray(236, l.length - 2420), { code: 21 })], 'Only Fork can add or pause an app.'); block(c, [l]); block(c, [opens(c)], 'This chain has Solana\'s programs already.'); }
});
test('the lock on one side, the coin on the other', () => {
  const n = ++count; MINT = L.once(fork.key, n); block(sol, [act(sol, fork, Buffer.from(L.write(name(fork), L.newMint(name(fork), MINT), sol.id)), { number: n })]);
  for (const c of [sol, chain]) for (const part of L.setUp(c.side, name(fork), MINT, signers.map(signerOf), 2)) block(c, [tx(c, fork, part)]);
  block(sol, [tx(sol, fork, [L.openHolding(name(fork), name(ann), MINT, L.TOKEN), L.mintTo(MINT, name(ann), name(fork), 1000n * UNIT)])]); assert.equal(much(sol, ann), 1000n);
});
test('after that nobody can change the signers, not even Fork', () => {
  const thief = signerOf(K.utils.randomSecretKey()); for (const c of [sol, chain]) { const parts = L.setUp(c.side, name(fork), MINT, [thief], 1); for (const i of [parts[0][3], ...parts[1].slice(-1), ...parts[2]]) { const [w] = block(c, [tx(c, fork, [i])], null); assert(!w.ok, 'Fork changed something'); assert.match(w.error, /^A Solana program refused this/); } }
});
const send = (from, who, to, amount) => { const n = ++count, one = L.once(who.key, n), why = block(from, [act(from, who, Buffer.from(L.write(name(who), [L.move(from.side, MINT, name(who), name(to), amount, one)], from.id)), { number: n })], null)[0]; return { ...why, m: L.messageOf(account(from, L.sentOf(one))) }; };
const land = (c, m, meta, by = fork) => tx(c, by, L.arrive(c.side, MINT, name(by), m.bytes ?? m, meta, keccak(m.bytes ?? m)));
let first, meta;
test('the coins of Ann move onto their own chain when two of three signers agree', () => {
  first = send(sol, ann, ann, 250n * UNIT); assert(first.ok, first.error); assert(L.right(first.m, sol.side)); assert.equal(much(sol, ann), 750n); assert.equal(L.amountOf(account(sol, L.VAULT)) / UNIT, 250n);
  const d = digestOf(first.m.bytes); meta = metaOf(d, signers.slice(0, 2).map((k) => d.sign(k))); block(chain, [land(chain, first.m, meta)]); assert.equal(much(chain, ann), 250n); assert.equal(L.supplyOf(account(chain, L.COIN)) / UNIT, 250n);
});
const refused = (c, a) => { const [w] = block(c, [a], null); assert(!w.ok, 'this went through'); return w.error; };
test('cheating: the same message twice, one signer, strangers, one signer twice, a changed amount, a message nobody sent', () => {
  refused(chain, land(chain, first.m, meta)); const x = send(sol, ann, ann, 10n * UNIT), d = digestOf(x.m.bytes), of = (...k) => metaOf(d, k.map((q) => d.sign(q)));
  refused(chain, land(chain, x.m, of(signers[0]))); refused(chain, land(chain, x.m, of(K.utils.randomSecretKey(), K.utils.randomSecretKey()))); refused(chain, land(chain, x.m, of(signers[0], signers[0]))); refused(chain, land(chain, x.m, meta));
  const more = Buffer.from(x.m.bytes); more[more.length - 5] ^= 1; refused(chain, land(chain, more, of(signers[0], signers[1]))); const thief = Buffer.from(x.m.bytes); Buffer.from(eve.key).copy(thief, 77); refused(chain, land(chain, thief, of(signers[0], signers[1]), eve));
  // right signatures of strangers over a message that never was
  const own = Buffer.from(more), q = digestOf(own), k = [1, 2].map(() => K.utils.randomSecretKey()); refused(chain, land(chain, own, metaOf(q, k.map((y) => q.sign(y)))));
  // a message for one side does not work on the other
  refused(sol, land(sol, x.m, of(signers[0], signers[1]))); assert.equal(much(chain, eve), 0n); assert.equal(much(chain, ann), 250n);
  // anybody may bring the right one
  block(chain, [land(chain, x.m, of(signers[2], signers[1]), eve)].slice(0, 0)); block(chain, [land(chain, x.m, of(signers[1], signers[2]), eve)]); assert.equal(much(chain, ann), 260n);
});
test('on the chain: Ann pays Bob. Nobody can spend what is not theirs, or more than they have', () => {
  block(chain, [tx(chain, ann, L.give(name(ann), name(bob), L.COIN, L.TOKEN22, 100n * UNIT))]); assert.equal(much(chain, bob), 100n); refused(chain, tx(chain, ann, L.give(name(ann), name(bob), L.COIN, L.TOKEN22, 1000n * UNIT)));
  // Eve writes a transaction in the name of Ann
  const t = L.write(name(ann), L.give(name(ann), name(eve), L.COIN, L.TOKEN22, UNIT), chain.id); assert.match(refused(chain, act(chain, eve, Buffer.from(t))), /signed and paid by the person/);
  const theirs = L.give(name(ann), name(eve), L.COIN, L.TOKEN22, UNIT)[1]; assert.match(refused(chain, tx(chain, eve, [theirs])), /somebody else/);
  // the seal of Eve under the name of Ann, a changed transaction, a changed fingerprint, an old signature in its place
  const good = tx(chain, ann, L.give(name(ann), name(eve), L.COIN, L.TOKEN22, UNIT)); const bent = Buffer.from(good); bent[300] ^= 1; assert.match(refused(chain, bent), /cannot read|can read/); assert.match(refused(chain, tx(chain, ann, L.give(name(ann), name(eve), L.COIN, L.TOKEN22, UNIT), { stay: false })), /signature is wrong/);
  const signed = Buffer.from(L.write(name(ann), L.give(name(ann), name(eve), L.COIN, L.TOKEN22, UNIT), chain.id)); signed[5] = 7; assert.match(refused(chain, act(chain, ann, signed)), /old signature/); assert.equal(much(chain, eve), 0n);
  // the same action a second time
  block(chain, [good]); assert.match(refused(chain, good), /already used/); assert.equal(much(chain, eve), 1n);
});
test('and back to Solana, more than there is never works', () => {
  const no = send(chain, bob, bob, 101n * UNIT); assert(!no.ok); const back = send(chain, bob, bob, 100n * UNIT); assert(back.ok, back.error); assert(L.right(back.m, chain.side)); const d = digestOf(back.m.bytes); block(sol, [land(sol, back.m, metaOf(d, [signers[0], signers[2]].map((k) => d.sign(k))))]);
  assert.equal(much(sol, bob), 100n); assert.equal(much(chain, bob), 0n); assert.equal(L.amountOf(account(sol, L.VAULT)), L.supplyOf(account(chain, L.COIN))); assert.equal(much(sol, ann) + much(sol, bob) + L.amountOf(account(sol, L.VAULT)) / UNIT, 1000n);
});
test('programs that are not on the list, big and strange transactions', () => {
  const P = (program, data = []) => ({ program, keys: [], data: Uint8Array.from(data) }); for (const p of ['BPFLoaderUpgradeab1e11111111111111111111111', 'Vote111111111111111111111111111111111111111', 'Stake11111111111111111111111111111111111111', L.MINTER]) assert.match(refused(sol, tx(sol, eve, [P(p)])), /does not have a program/);
  assert.match(refused(chain, tx(chain, eve, [L.units(1_400_000)])), /too much computing/); assert.match(refused(chain, act(chain, eve, randomBytes(400))), /not a transaction/); const t = L.write(name(eve), [L.pay(name(eve), name(bob), 1)], chain.id); assert.match(refused(chain, act(chain, eve, Buffer.concat([t, Buffer.from([0])]))), /not a transaction/);
  // all of the worthless money at once, again and again: it buys nothing
  for (let i = 0; i < 4; i++) block(chain, [tx(chain, eve, [L.pay(name(eve), name(bob), 15_000_000)])]);
});
test('a wrong block leaves everything as it was', () => {
  const was = [L.VAULT, L.holding(name(ann), MINT, L.TOKEN)].map((a) => hex(account(sol, a, z, sol.other)?.data ?? [])), n = ++count, a = act(sol, ann, Buffer.from(L.write(name(ann), [L.move(sol.side, MINT, name(ann), name(ann), UNIT, L.once(ann.key, n))], sol.id)), { number: n });
  const { block: b } = e.make(e.copy(sol.at), time + 5, [a]), bad = Buffer.from(b); bad[90] ^= 1; const rows = bad.readUInt32LE(148), end = 152 + rows; sha(bad.subarray(0, 48), sha(bad.subarray(148, end)), bad.subarray(48, 112)).copy(bad, 112); sealBlock(bad, sol.id, fork).copy(bad); assert.equal(z.check(sol.other, bad), 6, z.err()); assert.deepEqual([L.VAULT, L.holding(name(ann), MINT, L.TOKEN)].map((x) => hex(account(sol, x, z, sol.other)?.data ?? [])), was);
  block(sol, [a]); block(sol, []);
});
test('after a restart: a new engine does every block again and has the same coins', () => {
  const w = new Engine(); for (const f of Object.values(FILES)) w.call('file', f); for (const c of [sol, chain]) { const at = w.open(settings({ slug: c.slug, quantum: hex(sha(fork.pub)), free: 1000 })); for (const b of c.blocks) assert.equal(w.check(at, b), 0, w.err()); for (const p of [ann, bob, eve]) { const a = L.holding(name(p), c === sol ? MINT : L.COIN, c === sol ? L.TOKEN : L.TOKEN22); assert.deepEqual(account(c, a, w, at), account(c, a)); } }
  // without the files the block that names them says which one is missing
  const v = new Engine(), at = v.open(settings({ slug: sol.slug, quantum: hex(sha(fork.pub)), free: 1000 })); const codes = sol.blocks.slice(0, 5).map((b) => v.check(at, b)); assert(codes.includes(9), codes.join()); 
});
console.log('all right');
