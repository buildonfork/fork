// What both workers share (check-worker.js, maker-worker.js): the engine, and doing a whole chain again from the first block.
// Nothing here trusts the server: the chain id comes from the settings text, every block has to follow from the one before.
const SAY = ['', 'The block is not in the right shape.', 'The block does not have the next number.', 'The block does not follow the one before it.', 'The hash does not fit what is in the block.', 'The actions did something else than the block says.', 'The state after the block is not what the block says.', 'There is an action in the block that must not be there.', 'The signature of the maker is wrong.', 'The program of an app is missing, or it is not the one the block names.'];
const hex = (b) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join(''), utf = (s) => new TextEncoder().encode(s), unhex = (s) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16)), un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const joined = (...parts) => { const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
const sha = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-256', joined(...parts)));
let base = '', x, engineHash = '', /** check-worker.js hears about every fuel action in a right block: onFuel(n, slug, chain id, transaction) */ onFuel = null, fuelProgram = null, appsProgram = null, /** hears about every new app whose files were found right: onApp(name, how many files, was its card removed) */ onApp = null;
async function get(path, kind) { let r; try { r = await fetch(base + path); } catch { throw new Error('The server does not answer.'); } if (!r.ok) { let t = ''; try { t = (await r.json()).error; } catch { /* no words */ } throw Object.assign(new Error(t || `The server answered ${r.status}.`), { status: r.status }); } return kind === 'json' ? r.json() : new Uint8Array(await r.arrayBuffer()); }
const give = (bytes, f) => { const p = x.take(bytes.length); new Uint8Array(x.memory.buffer).set(bytes, p); const r = f(p, bytes.length); x.give(p, bytes.length); return r; };
const out = () => new Uint8Array(x.memory.buffer, x.out_ptr(), x.out_len()).slice();
/** the new signatures of a chain, as the engine knows them: since which block, how many blocks at the end still wait for one, how many keys. null: it has none */
const quantumOf = (id) => { if (!x.quantum || x.quantum(id)) return null; const b = out(), v = new DataView(b.buffer); return { since: Number(v.getBigUint64(0, true)), open: v.getUint32(8, true), keys: v.getUint32(12, true) }; };
const split = (f) => { const v = new DataView(f.buffer, f.byteOffset, f.length), o = []; for (let at = 0; at + 4 <= f.length;) { const l = v.getUint32(at, true); o.push(f.subarray(at + 4, at + 4 + l)); at += 4 + l; } return o; };
const numberOf = (b) => (b.length < 8 ? -1 : Number(new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0, true))), hashOf = (b) => hex(b.subarray(112, 144));
class Wrong extends Error { constructor(n, code, say) { super(say); this.wrong = { n, code, say }; } }

/** the actions of one app in a block. A block that is cut off gives what is there */
function actsOf(b, program) { const o = []; if (b.length < 152) return o; const v = new DataView(b.buffer, b.byteOffset, b.length); for (let k = v.getUint32(144, true), at = 148; k > 0 && at + 4 <= b.length; k--) { const l = v.getUint32(at, true), t = b.subarray(at + 4, at + 4 + l); at += 4 + l; if (t.length > 203 && program.every((c, i) => t[133 + i] === c)) o.push(t); } return o; }
/** hands over the fuel actions of a block that was found right. The engine cannot look at Solana, so the page does */
function tellFuel(b, slug, chain) { if (onFuel) for (const t of actsOf(b, fuelProgram)) onFuel(numberOf(b), slug, chain, t.slice()); }

/** is this really the next block, with the right hash? The files of an app are only looked at then, so a changed block is never blamed on a file */
async function follows(b, n, last) { const v = new DataView(b.buffer, b.byteOffset, b.length); let at = 148; for (let k = v.getUint32(144, true); k > 0 && at + 4 <= b.length; k--) at += 4 + v.getUint32(at, true); /* behind the actions: the address of a browser that made it, and a signature of 64 or 2,420 bytes. Only the address is part of the hash */ const by = [32, 96, 2452].includes(b.length - at) ? b.subarray(at, at + 32) : new Uint8Array(0); return numberOf(b) === n && hex(b.subarray(16, 48)) === last && at <= b.length && hex(await sha(b.subarray(0, 48), await sha(b.subarray(148, at)), b.subarray(48, 112), by)) === hashOf(b); }
/** one file of a new app, compared with its fingerprint. A server that does not answer is no proof of anything, so that is a normal error and never Wrong */
async function fileOf(n, what, print, /** 410 is an answer here */ may = false) {
  let f; try { f = await get('/file/' + print); } catch (e) { if (e.status === 404 || (e.status === 410 && !may)) throw new Wrong(n, 9, `${what} is missing. The server does not have the file this block names.`); throw Object.assign(new Error(`Block ${n.toLocaleString('en-US')} could not be checked: ${what[0].toLowerCase() + what.slice(1)} could not be loaded. ${e.message}`), { status: e.status }); }
  if (hex(await sha(f)) !== print) throw new Wrong(n, 9, `${what} is not the one the block names. Its fingerprint is different.`); return f;
}
/** the files of one new app: program, card, page and source. The program goes to the engine */
async function files(n, t) {
  const d = t.subarray(203, 203 + t[202]), v = new DataView(d.buffer, d.byteOffset, d.length), words = new TextDecoder(), name = words.decode(d.subarray(72, 72 + d[71])), by = words.decode(d.subarray(72 + d[71])), all = async (l) => { const done = await Promise.allSettled(l); /* a file that is wrong says more than one that did not come */ const bad = done.filter((q) => q.status === 'rejected').map((q) => q.reason); if (bad.length) throw bad.find((e) => e instanceof Wrong) ?? bad[0]; return done.map((q) => q.value); };
  /* the card of a forked post is taken away when the post has to go. The block only has its fingerprint, so everything but the card is still checked, and the page says that this file could not be compared */
  let gone = false; const [program, raw] = await all([fileOf(n, `The program of ${name}`, hex(d.subarray(1, 33))), fileOf(n, `The card of ${name}`, hex(d.subarray(33, 65)), true).catch((e) => { if (e.status !== 410) throw e; gone = true; return null; })]);
  if (gone) { if (x.file) give(program, x.file); return () => onApp?.(name, 1, true); }
  let c; try { c = JSON.parse(words.decode(raw)); } catch { /* said below */ } const print = (h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
  if (!c || !print(c.source) || !(c.page === null || print(c.page))) throw new Wrong(n, 9, `The card of ${name} cannot be read.`); if (c.name !== name || c.by !== by || c.size !== v.getUint32(65, true)) throw new Wrong(n, 9, `The card of ${name} says something else than the block.`);
  await all([...(c.page ? [fileOf(n, `The page of ${name}`, c.page)] : []), fileOf(n, `The source text of ${name}`, c.source)]);
  if (x.file) give(program, x.file); return () => onApp?.(name, c.page ? 4 : 3);
}
/** does one block again. Before a block with a new app its files are fetched. Gives back when it is right, throws Wrong when it is not */
async function does(id, b, n, last) {
  const found = [], news = b.length > 276 ? actsOf(b, appsProgram).filter((t) => t[203] === 8 && t.length >= 277) : []; if (news.length && (await follows(b, n, last))) for (const t of news) found.push(await files(n, t));
  const check = () => give(b, (a, l) => x.check(id, a, l)); let code = check();
  // the engine names a program we did not see: get it and ask once more. Still 9 = never right
  // a block of Layer 2 can name several, so it asks until the engine has all of them. The same one twice = never right
  for (const had = new Set(); code === 9; ) { const print = hex(out()); if (had.has(print)) break; had.add(print); const p = await fileOf(n, 'The program of an app', print); if (x.file) give(p, x.file); code = check(); }
  if (code) throw new Wrong(n, code, SAY[code] ?? 'The block is not right.'); for (const f of found) f();
}
/** fetches the engine and starts it. Gives back how big the file is */
/** A page that was open during an update still runs the old engine, and new kinds of actions look wrong to it. Then it says so instead of blaming a block. It never says "right" */
const NEWER = 'Fork has a new engine since you opened this page. Reload the page, then every block is checked with the new one.';
async function renewed() { try { const h = await get('/health', 'json'); return typeof h.engine === 'string' && !!engineHash && h.engine !== engineHash; } catch { return false; } }
async function engine() { const file = await get('/engine.wasm'); engineHash = hex(await sha(file)); fuelProgram = await sha(utf('fork app fuel')); appsProgram = await sha(utf('fork app apps')); x = (await WebAssembly.instantiate(file, {})).instance.exports; x.start?.(); return file.length; }

/** does the whole line of a chain again: the chain itself, the one it left, up to the very first. tell(n, slug, hash, ms, checked, of, last) after every block; tamper changes one bit. Throws Wrong at the first block that does not fit */
async function walk(slug, tell, tamper) {
  const path = []; for (let s = slug, to = Infinity; s;) { if (path.length > 50) throw new Error('This chain has too many parents.'); const i = await get(`/c/${s}`, 'json'), set = JSON.parse(i.settings); path.unshift({ slug: s, i, set, to: Math.min(to, i.height), need: to }); to = set.parent ? set.parent.block : 0; s = set.parent?.slug; }
  let id = 0, last = '', next = 1, of = 0, checked = 0, chain; for (const p of path) of += Math.max(0, p.to - (p.set.parent?.block ?? 0));
  for (const p of path) {
    const first = (p.set.parent?.block ?? 0) + 1, own = p.slug === slug && p === path[path.length - 1], settings = utf(p.i.settings);
    if (p.set.parent && p.set.parent.hash !== last) throw new Wrong(p.set.parent.block, 3, `This chain says it left ${p.set.parent.slug} at a block that is not there.`);
    const old = id; id = give(settings, (a, n) => (old ? x.fork(old, a, n) : x.open(a, n))); if (!id) throw new Wrong(first, 1, 'The engine refuses the settings of this chain.'); if (old) x.drop_chain(old);
    const should = hex(await (p.set.parent ? sha(utf('fork from'), unhex(p.set.parent.hash), settings) : sha(utf('fork chain v1'), settings))); x.chain_id(id); if (hex(out()) !== should || p.i.id !== should) throw new Wrong(first, 3, 'The id of the chain does not fit its settings.'); chain = last = should; next = first;
    for (let to = p.to, more = 0; ;) {
      // While a long chain is checked, new blocks are made. Then the signature that also covers the last block of this walk is in one of them, at most 63 further
      if (next > to) { if (!own || !quantumOf(id)?.open || ++more > 4) break; to = next + 63; }
      const blocks = split(await get(`/c/${p.slug}/blocks?from=${next}&to=${Math.min(to, next + 1999)}`)); if (!blocks.length) { if (more) break; throw new Wrong(next, 2, 'The server did not hand over this block.'); } let pause = performance.now(); if (more) { to = next + blocks.length - 1; of += blocks.length; }
      for (let b of blocks) {
        if (own && tamper?.n === next) { b = b.slice(); const at = ((tamper.byte % b.length) + b.length) % b.length; b[at] ^= 1; }
        const t = performance.now(); await does(id, b, next, last);
        tellFuel(b, p.slug, chain); checked++; last = hashOf(b); const now = performance.now(); tell(next, p.slug, last, now - t, checked, of, own && next === to); next++; if (now - pause > 200) { await new Promise((r) => setTimeout(r)); pause = performance.now(); }
      }
    }
    if (p.need !== Infinity && next - 1 !== p.need) throw new Wrong(p.need, 2, `${p.slug} does not have the block this chain left from.`);
  }
  if (quantumOf(id)?.open) throw new Wrong(next - 1, 8, 'The signature of the newest blocks is missing.');
  return new Line(slug, id, chain, next, last, checked);
}
/** a chain that was done again, and goes on with every new block */
class Line {
  constructor(slug, id, chain, next, last, checked) { this.slug = slug; this.id = id; this.chain = chain; /** the number of the next block */ this.next = next; /** the hash of the newest one */ this.last = last; this.checked = checked; this.seen = new Map([[next - 1, last]]); }
  /** checks one new block. One that is here already is fine as long as it is the same one. true if it was new. One after the other: never call it again before it is done */
  async one(b) {
    const n = numberOf(b), hash = hashOf(b); if (n < this.next) { if (this.seen.has(n) && this.seen.get(n) !== hash) throw new Wrong(n, 3, 'The server changed a block that was made before.'); return false; }
    await does(this.id, b, this.next, this.last);
    tellFuel(b, this.slug, this.chain); this.checked++; this.next = n + 1; this.last = hash; this.seen.set(n, hash); this.seen.delete(n - 100); return true;
  }
  /** The signature of the newest block, which can come after it: most empty blocks are sent without one, and one signature is good for all of them */
  seal(n, bytes) { if (n === this.next - 1 && x.finish && give(bytes, (a, l) => x.finish(this.id, a, l))) throw new Wrong(n, 8, SAY[8]); }
  get quantum() { return quantumOf(this.id); }
  /** fetches what is missing before block `to` */
  async catchUp(to, each) { while (this.next < to) { const l = split(await get(`/c/${this.slug}/blocks?from=${this.next}&to=${Math.min(to - 1, this.next + 1999)}`)); if (!l.length) throw new Wrong(this.next, 2, 'The server did not hand over this block.'); let pause = performance.now(); for (const b of l) { await each(b); if (performance.now() - pause > 200) { await new Promise((r) => setTimeout(r)); pause = performance.now(); } } } }
}
