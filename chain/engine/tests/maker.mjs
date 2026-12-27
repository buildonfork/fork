// Blocks made by a browser. node chain/engine/tests/maker.mjs
import { Engine, TAKE, assert, claim, endOf, open, paint, person, seal, settings, signBlock, tagOf, test, tx, vote } from './kit.mjs';
const T = 1.8e12, server = new Engine(), ann = person(), maker = person(), mean = person();
const same = (x, y) => { for (const app of [0, 1, 2, 3]) assert.deepEqual(server.read(x, app), server.read(y, app)); };
for (const withVotes of [false, true]) {
  const c = server.open(settings()), id = server.id(c); let time = T;
  if (withVotes) assert(server.make(c, time, [tx(ann, id, 3, open(T, 4, 'q|a|b|c|d')), tx(ann, id, 3, vote(1, tagOf(1)))]).why.every((w) => w.ok));
  const word = withVotes ? 'with votes in the state' : 'without votes';
  const acts = () => [tx(ann, id, 0, TAKE), tx(mean, id, 1, paint(3, 3, 3)), tx(mean, id, 2, claim('mean')), tx(ann, id, 3, open(T + 1e6, 3, 'next|a|b|c')), tx(ann, id, 3, vote(2, tagOf(2)))];
  const build = (txs, who = maker) => { const k = server.copy(c), r = server.makeBy(k, (time += 1000), txs, who.key); assert(r.block.subarray(-64).equals(Buffer.alloc(64))); assert(r.why.every((w) => w.ok), JSON.stringify(r.why)); const unsigned = Buffer.from(r.block); return { k, unsigned, block: signBlock(r.block, id, who) }; };
  test(`${word}: every flipped bit is caught, with the right code, and leaves no trace`, () => {
    const { k, block, unsigned } = build(acts()), end = endOf(block), twin = server.copy(c); assert.equal(block.length, end + 96);
    assert.equal(server.check(c, unsigned), 8); assert.equal(server.check(c, block.subarray(0, end)), 4); assert.equal(server.check(c, block.subarray(0, -1)), 1); assert.equal(server.check(c, Buffer.concat([block, Buffer.alloc(1)])), 1); assert.equal(server.check(c, Buffer.concat([block, block.subarray(end)])), 1);
    let n = 0;
    for (let at = 0; at < block.length; at++) for (let bit = 0; bit < 8; bit++) {
      const x = Buffer.from(block); x[at] ^= 1 << bit; const r = server.check(c, x); n++;
      const want = at < 8 ? [2] : at < 16 ? [2, 4] : at < 48 ? [3] : at < 144 ? [4] : at < 148 ? [1] : at < end ? [1, 4] : at < end + 32 ? [4] : [8];
      assert(want.includes(r), `byte ${at} bit ${bit}: ${r}`);
      // the same lie with a right hash, but nobody to sign it
      if (at >= 48 && at < 112 && !bit) assert.equal(server.check(c, seal(x)), 8);
      if (at >= end && at < end + 32) assert.equal(server.check(c, seal(x)), 8);
    }
    // a mean maker signs its own lies. It pays: the work is done, compared and undone
    const lie = (at, v = 1) => { const x = Buffer.from(block); x[at] ^= v; return server.check(c, seal(x, id, maker)); };
    for (let at = 48; at < 80; at++) assert.equal(lie(at), 5); for (let at = 80; at < 112; at++) assert.equal(lie(at), 6);
    assert.equal(lie(0), 2); assert.equal(lie(16), 3); const inside = []; for (let at = 148, i = block.readUInt32LE(144); i; i--) { const l = block.readUInt32LE(at); for (let q = 0; q < l; q += 5) inside.push(at + 4 + q); at += 4 + l; }
    for (const at of inside) assert.equal(lie(at), 7, `${at}`);
    assert.equal(lie(13, 64), 6, 'another day is another state');
    same(c, twin);
    assert.equal(server.check(c, block), 0, server.err()); same(c, k); console.log(`    ${n} single bits`);
    // the next one of the server is the same on all three
    const a = server.make(c, (time += 1000), []).block, b = server.make(k, time, []).block; assert.deepEqual(a, b);
  });
  test(`${word}: a server block with 96 bytes more, another chain, another maker`, () => {
    const k = server.copy(c), plain = server.make(k, (time += 1000), acts2()).block, tail = Buffer.concat([maker.key, Buffer.alloc(64)]);
    assert.equal(server.check(c, Buffer.concat([plain, tail])), 4); assert.equal(server.check(c, Buffer.concat([plain, Buffer.alloc(96)])), 4); assert.equal(server.check(c, signBlock(Buffer.concat([plain, tail]), id, maker)), 4);
    const { block, unsigned } = build(acts2()), end = endOf(block); time -= 1000;
    assert.equal(server.check(c, signBlock(Buffer.from(unsigned), Buffer.alloc(32, 7), maker)), 8, 'signed for another chain'); assert.equal(server.check(c, signBlock(Buffer.from(unsigned), id, mean)), 8, 'signed by somebody else');
    // keys that would accept a signature of nobody
    for (const key of [Buffer.alloc(32), Buffer.concat([Buffer.from([1]), Buffer.alloc(31)]), Buffer.concat([Buffer.from([0xec]), Buffer.alloc(30, 255), Buffer.from([0x7f])]), Buffer.from('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a', 'hex'), Buffer.alloc(32, 255)]) for (const r of [Buffer.alloc(64), Buffer.concat([Buffer.from([1]), Buffer.alloc(63)]), Buffer.concat([key, Buffer.alloc(32)])]) { const x = Buffer.from(unsigned); key.copy(x, end); r.copy(x, end + 32); const s = seal(x); assert.equal(server.check(c, s), 8); }
    // S + L is the same signature written in another way
    const L = 2n ** 252n + 27742317777372353535851937790883648493n, other = Buffer.from(block); let S = L + BigInt('0x' + Buffer.from(block.subarray(-32)).reverse().toString('hex')); for (let i = 0; i < 32; i++) { other[block.length - 32 + i] = Number(S & 255n); S >>= 8n; }
    assert.equal(server.check(c, other), 8);
    assert.equal(server.check(c, block), 0, server.err());
  });
  test(`${word}: 300 blocks by makers and the server in turn, wrong ones in between`, () => {
    const b = new Engine(), z = b.open(settings({ slug: 'long' })), y = server.open(settings({ slug: 'long' })), zid = b.id(z);
    for (let n = 1; n <= 300; n++) {
      const txs = [tx(n % 2 ? ann : mean, zid, 0, TAKE), ...(n % 50 === 5 ? [tx(ann, zid, 3, open(T, 8, 'x'))] : [])], k = server.copy(y), who = n % 3 ? maker : null;
      const r = who ? server.makeBy(k, T - 1e6 + n, txs, who.key) : server.make(k, T - 1e6 + n, txs), block = who ? signBlock(r.block, zid, who) : r.block; assert(r.why.every((w) => w.ok), JSON.stringify(r.why));
      const x = Buffer.from(block); x[90] ^= 1; assert.equal(b.check(z, seal(x, zid, who)), 6);
      assert.equal(server.check(y, block), 0); assert.equal(b.check(z, block), 0, b.err()); server.drop(k);
    }
    for (const app of [0, 1, 2, 3]) assert.deepEqual(b.read(z, app), server.read(y, app));
  });
  function acts2() { return [tx(ann, id, 1, paint(9, 9, withVotes ? 2 : 1)), tx(mean, id, 3, vote(0, tagOf(9)))]; }
}
test('make_by without a whole key is refused', () => { const c = server.open(settings()); for (const l of [0, 1, 31]) assert.equal(server.call('make_by', Buffer.alloc(l), c, 1n), 1); assert.equal(server.call('make_by', Buffer.alloc(35), c, 1n), 1); assert.equal(server.call('make_by', Buffer.alloc(32), 999, 1n), 1); assert.equal(server.x.copy(999), 0); });
