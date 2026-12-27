// Every block of every public chain through the old and the new engine file.
//   node chain/engine/tests/live.mjs get <folder>          downloads the blocks, the settings and the files of the apps (read only)
//   node chain/engine/tests/live.mjs <folder> <old.wasm> [names, with commas]   checks them, and the forks that leave from them
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Engine, assert, endOf, load, sha, txsOf } from './kit.mjs';
const [a, b, only] = process.argv.slice(2), URL_ = 'https://chain.buildonfork.com';
const get = async (p) => { for (let i = 0; ; i++) { const r = await fetch(URL_ + p, { signal: AbortSignal.timeout(20000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); if (i > 8) throw new Error(`${p} ${r.status} ${await r.text()}`); await new Promise((f) => setTimeout(f, 2000 * (i + 1))); } };
if (a === 'get') {
  mkdirSync(b, { recursive: true });
  // the chains of posts are not in the list, only on the wall
  const all = JSON.parse(await get('/chains')), wall = async (q = '') => { const r = await fetch(URL_ + '/this' + q); return r.ok ? r.json() : { list: [], next: 0 }; };
  for (let w = await wall(); ; w = await wall('?before=' + w.next)) { for (const x of w.list) if (!all.some((c) => c.slug === x.slug)) all.push(JSON.parse(await get('/c/' + x.slug))); if (!w.next) break; }
  // without these files nobody can run a chain that has a new app in a block
  const prints = new Set(); for (const x of [...JSON.parse(await get('/builds')).apps, ...all.flatMap((c) => c.added ?? [])]) for (const k of ['program', 'card', 'page', 'source']) if (x[k]) prints.add(x[k]);
  mkdirSync(`${b}/files`, { recursive: true }); for (const f of prints) { const d = await get('/file/' + f); assert.equal(sha(d).toString('hex'), f); writeFileSync(`${b}/files/${f}`, d); }
  const chains = all.map((c) => ({ about: c.about, pic: c.pic, links: c.links, coin: c.coin, slug: c.slug, settings: c.settings, id: c.id, parent: c.parent, height: c.height, hash: c.hash, first: c.parent ? c.parent.block + 1 : 1 }));
  for (const c of chains) {
    const parts = []; let n = c.first;
    while (n <= c.height) { const d = await get(`/c/${c.slug}/blocks?from=${n}&to=${Math.min(n + 1999, c.height)}`); assert(d.length); parts.push(d); for (let at = 0; at < d.length; n++) at += 4 + d.readUInt32LE(at); }
    writeFileSync(`${b}/${c.slug}.bin`, Buffer.concat(parts)); console.log(c.slug, c.first, c.height, c.parent ? `from ${c.parent.slug} ${c.parent.block}` : '');
  }
  writeFileSync(`${b}/chains.json`, JSON.stringify(chains)); console.log(chains.length, 'chains,', prints.size, 'files of apps');
} else {
  const all = JSON.parse(readFileSync(`${a}/chains.json`)), chains = only ? all.filter((c) => only.split(',').includes(c.parent?.slug ?? c.slug)) : all, now = new Engine(), old = new Engine(load(b)), t = performance.now(); let blocks = 0, made = 0, actions = 0, done = 0;
  if (existsSync(`${a}/files`)) for (const n of readdirSync(`${a}/files`)) { const f = readFileSync(`${a}/files/${n}`); if (f.length <= 400000 && f.readUInt32BE(0) === 0x7f454c46) for (const e of [now, old]) if (e.x.file) assert.equal(e.call('file', f), 0); }
  /** three copies: the new engine checks, the new engine makes, the old engine makes */
  const play = (c, ids) => {
    done++; const file = readFileSync(`${a}/${c.slug}.bin`); assert.equal(now.id(ids[0]).toString('hex'), c.id); assert.deepEqual(old.id(ids[2]), now.id(ids[1]));
    const kids = chains.filter((k) => k.parent?.slug === c.slug), born = (n) => { for (const k of kids) if (k.parent.block === n) play(k, [now.fork(ids[0], k.settings), now.fork(ids[1], k.settings), old.fork(ids[2], k.settings)]); };
    let hash;
    for (let at = 0, n = c.first; at < file.length; n++) {
      const block = file.subarray(at + 4, (at += 4 + file.readUInt32LE(at))), txs = txsOf(block), time = block.readBigInt64LE(8); hash = block.subarray(112, 144).toString('hex');
      assert.equal(now.check(ids[0], block), 0, `${c.slug} ${n}: ${now.err()}`);
      const end = endOf(block), maker = [32, 96, 2452].includes(block.length - end) ? block.subarray(end, end + 32) : null; if (maker) made++;
      // a holder's block is made again with the holder's key. Only the holder can sign, so the signature is taken over
      // The same for the new signatures, and a block in a list may have left its own to a later one
      const again = (e, id) => { const m = maker ? e.makeBy(id, time, txs, maker) : e.make(id, time, txs), b = Buffer.from(m.block), open = end + (maker ? 32 : 0); block.copy(b, open, open); return { ...m, block: b.length === open + 2420 ? b.subarray(0, block.length) : b }; };
      const x = again(now, ids[1]), y = again(old, ids[2]);
      assert.deepEqual(x.block, block, `${c.slug} ${n} new`); assert.deepEqual(y.block, block, `${c.slug} ${n} old`); assert.deepEqual(x.why, y.why); blocks++; actions += txs.length; born(n);
    }
    assert.equal(hash, c.hash);
    for (const app of [0, 1, 2, 3]) { const s = now.read(ids[0], app); assert.deepEqual(now.read(ids[1], app), s); assert.deepEqual(old.read(ids[2], app), s); }
    now.drop(ids[0]); now.drop(ids[1]); old.drop(ids[2]);
  };
  for (const c of chains) if (!c.parent) play(c, [now.open(c.settings), now.open(c.settings), old.open(c.settings)]);
  assert.equal(done, chains.length, 'a chain has a parent that is not public');
  console.log(`${chains.length} chains (${chains.filter((c) => c.parent).length} forks), ${blocks} blocks (${made} made by holders), ${actions} actions: checked by the new engine, made again by both, all the same bytes. ${Math.round((performance.now() - t) / 1000)} s`);
}
