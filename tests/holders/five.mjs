// Five browsers make blocks at once. 1 and 2 honest (Edge), 3 lies, 4 closes in the middle of its turn, 5 is a phone (WebKit).
// A sixth visitor plays. Everything is proven from the server's blocks, not from what the pages say. Needs the stand. node tests/holders/five.mjs
import { chromium, devices, webkit } from 'playwright'; import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'; import { mkdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
import { link, person, place, tx as newTx } from '../../chain/tools/quantum-kit.mjs';
const SITE = process.env.SITE || 'http://127.0.0.1:4620', API = process.env.API || 'http://127.0.0.1:4700', C = `${API}/c/fork`, SHOTS = process.env.SHOTS || 'test-pictures', RUN = Number(process.env.RUN_MS || 38000);
const T0 = Date.now(), nap = (ms) => new Promise((r) => setTimeout(r, ms)), secs = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(5), say = (...a) => console.log(secs(), ...a), WALLET = fileURLToPath(new URL('wallet.js', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const json = async (p) => { const r = await fetch(C + p); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); }, until = async (f, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error('waited too long for ' + what); await nap(60); } };
const guard = setTimeout(() => { console.log('STOP: too slow'); process.exit(2); }, Number(process.env.MAX_MS || 115000));

// ---- reading blocks by hand, not with the server's own code
const sha = (...p) => { const h = createHash('sha256'); for (const q of p) h.update(q); return h.digest(); }, ABC = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', DER = Buffer.from('302a300506032b6570032100', 'hex'), PQ = Buffer.from('30820532300b06096086480165030403110382052100', 'hex'), keys = new Map();
const b58 = (b) => { let n = BigInt('0x' + b.toString('hex')), s = ''; while (n) { s = ABC[Number(n % 58n)] + s; n /= 58n; } for (const v of b) { if (v) break; s = '1' + s; } return s; };
function open(b, chainId) {
  let at = 148; const txs = []; for (let i = b.readUInt32LE(144); i; i--) { const l = b.readUInt32LE(at); txs.push(b.subarray(at + 4, at + 4 + l)); at += 4 + l; } const more = b.length - at; if (![0, 32, 96, 2420, 2452].includes(more)) throw new Error('a block of a strange length');
  for (const t of txs) if (t.length > 3700) keys.set(t.subarray(69, 101).toString('hex'), t.subarray(t.length - 3732, t.length - 2420));
  const maker = more && more !== 2420 ? b.subarray(at, at + 32) : null, hash = b.subarray(112, 144), own = sha(b.subarray(0, 48), sha(b.subarray(148, at)), b.subarray(48, 112), ...(maker ? [maker] : []));
  // a new signature is good for the empty blocks of the same maker before it too, so a block without one says so and the next ones are looked at
  const words = Buffer.concat([Buffer.from('fork: I made this block '), chainId, hash]), pub = maker && keys.get(maker.toString('hex')), signed = more === 96 ? verify(null, words, createPublicKey({ key: Buffer.concat([DER, maker]), format: 'der', type: 'spki' }), b.subarray(at + 32)) : more === 2452 ? !!pub && verify(null, words, { key: createPublicKey({ key: Buffer.concat([PQ, pub]), format: 'der', type: 'spki' }), context: maker }, b.subarray(at + 32)) : true;
  return { n: Number(b.readBigUInt64LE(0)), time: Number(b.readBigInt64LE(8)), parent: b.subarray(16, 48).toString('hex'), hash: hash.toString('hex'), maker: maker ? b58(maker) : '', safe: more >= 2420, txs, ok: own.equals(hash) && signed };
}
const blocksFrom = async (n, id) => { const b = Buffer.from(await (await fetch(`${C}/blocks?from=${n}`)).arrayBuffer()), out = []; for (let at = 0; at < b.length; ) { const l = b.readUInt32LE(at); out.push(open(b.subarray(at + 4, at + 4 + l), id)); at += 4 + l; } return out; };

// ---- what the bad ones put in front of the page and of its worker: fetch, wrapped
function trick({ lies, hold }) {
  const real = self.fetch.bind(self), H = async (...p) => { const n = p.reduce((a, q) => a + q.length, 0), o = new Uint8Array(n); let i = 0; for (const q of p) { o.set(q, i); i += q.length; } return new Uint8Array(await crypto.subtle.digest('SHA-256', o)); };
  const key = () => new Promise((ok, no) => { const o = indexedDB.open('fork'); o.onerror = () => no(o.error); o.onsuccess = () => { const r = o.result.transaction('key').objectStore('key').get('me'); r.onsuccess = () => { o.result.close(); ok(r.result.seed); }; }; });
  self.fetch = async (u, o) => {
    const url = String(u?.url ?? u); if (!/\/c\/fork\/block$/.test(url)) return real(u, o); if (hold) return new Promise(() => {});
    let b = new Uint8Array(await new Response(o?.body ?? (await u.clone().arrayBuffer())).arrayBuffer()).slice(); const v = new DataView(b.buffer), many = v.getUint32(144, true), lie = lies.find((l) => l !== 'left' || many > 0); if (!lie) return new Promise(() => {});
    if (lie === 'sig') b[b.length - 1] ^= 1;
    else {
      if (lie === 'state') b[80] ^= 1; else { let at = 148; for (let i = 1; i < many; i++) at += 4 + v.getUint32(at, true); v.setUint32(144, many - 1, true); const c = new Uint8Array(at + 2452); c.set(b.subarray(0, at)); c.set(b.subarray(b.length - 2452), at); b = c; }
      const end = b.length - 2452, hash = await H(b.slice(0, 48), await H(b.slice(148, end)), b.slice(48, 112), b.slice(end, end + 32)); b.set(hash, 112);
      const id = Uint8Array.from((await (await real(url.replace(/\/block$/, ''))).json()).id.match(/../g), (h) => parseInt(h, 16)), words = new Uint8Array([...new TextEncoder().encode('fork: I made this block '), ...id, ...hash]); b.set(mlDsa44.sign(words, mlDsa44.keygen(await key()).secretKey, { context: b.slice(end, end + 32) }), end + 32);
    }
    return real(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: b });
  };
}
const NAMES = { left: 'left an action out', state: 'wrong state, real signature', sig: 'wrong signature' };

// ---- the browsers
let edge, phone, ip = 10; const errors = [], wallets = [];
async function browser(who, b, opts, bad) {
  const c = await b.newContext({ ...opts, userAgent: `${opts.userAgent ?? `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${b.version().split('.')[0]}.0.0.0 Safari/537.36 Edg/${b.version()}`} place/${ip++}` }), p = { who, c, key: '', page: null }; await c.addInitScript({ path: WALLET });
  // the worker starts with the trick in front. Not with a Playwright route: that one breaks the download of engine.wasm in the worker
  if (bad) await c.addInitScript({ content: `(() => { const code = ${JSON.stringify(`(${trick})(${JSON.stringify(bad)});`)}, W = window.Worker; window.Worker = function (u, o) { const at = JSON.stringify(new URL(u, location.href).href); return /maker-worker/.test(at) ? new W(URL.createObjectURL(new Blob([code + 'const load = self.importScripts.bind(self); self.importScripts = (...l) => load(...l.map((x) => new URL(x, ' + at + ').href)); load(' + at + ');'], { type: 'text/javascript' })), o) : new W(u, o); }; })();` });
  p.page = await c.newPage(); p.page.on('pageerror', (e) => errors.push(`${who}: ${e.message.slice(0, 200)}`)); return p;
}
/** DRY=1, without the pages: signs in by hand and starts the worker itself */
const byHand = (api) => (async () => {
  const w = await new Promise((ok) => { const f = (e) => e.detail({ register: ok }); addEventListener('wallet-standard:register-wallet', f); dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: { register: ok } })); }), [acc] = (await w.features['standard:connect'].connect()).accounts, A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']), raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)); let n = 0n, key = ''; for (const v of raw) n = n * 256n + BigInt(v); while (n) { key = A[Number(n % 58n)] + key; n /= 58n; } for (const v of raw) { if (v) break; key = '1' + key; }
  await new Promise((ok, no) => { const o = indexedDB.open('fork', 1); o.onupgradeneeded = () => o.result.createObjectStore('key'); o.onerror = no; o.onsuccess = () => { const t = o.result.transaction('key', 'readwrite'); t.objectStore('key').put({ address: key, priv: pair.privateKey }, 'me'); t.oncomplete = ok; }; });
  const at = Date.now(), wallet = acc.address, b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))), words = `buildonfork.com checks that you hold $FORK.\n\nThis is only a signature. It moves nothing and costs nothing.\n\nWallet: ${wallet}\nBrowser key: ${key}\nTime: ${new Date(at).toISOString()}`;
  const sig = b64((await w.features['solana:signMessage'].signMessage({ account: acc, message: new TextEncoder().encode(words) }))[0].signature), proof = b64(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(`fork: my wallet is ${wallet} ${at}`)));
  const r = await fetch(api + '/c/fork/holder', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet, key, at, sig, proof }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); localStorage.setItem('fork-holder', JSON.stringify({ wallet, key, at, sig, proof, tag: j.tag, amount: j.amount }));
  const k = new Worker('/maker-worker.js'); window.__log = []; k.onmessage = (e) => window.__log.push(e.data); k.postMessage({ base: api, slug: 'fork', key: { address: key, priv: pair.privateKey } });
})();
/** the way a person does it: open the page, sign in with the wallet, press the button */
async function join(p) {
  const { page } = p; await page.goto(process.env.DRY ? `${SITE}/terms` : `${SITE}/make`, { waitUntil: 'domcontentloaded', timeout: 60000 }); if (process.env.DRY) await page.evaluate(byHand, API);
  if (!process.env.DRY) await fetch('http://127.0.0.1:4790/set', { method: 'POST', body: JSON.stringify({ wallet: await page.evaluate(() => window.__testWallet.address()), amount: 50000 }) }).catch(() => {}); // on the stand with --burn a new wallet is empty
  const go = page.getByRole('button', { name: /make blocks/i }).first(), wallet = page.getByRole('button', { name: /test wallet/i }).first(), sign = page.getByRole('button', { name: /sign in|connect|holder/i }).first();
  if (!process.env.DRY) await until(async () => (await wallet.isVisible()) || (await go.isVisible()) || (await sign.isVisible()), 20000, `${p.who}: a button`);
  if (!process.env.DRY && !(await wallet.isVisible())) await (await go.isVisible() ? go : sign).click(); if (!(await page.evaluate(() => localStorage.getItem('fork-holder')))) await wallet.click({ timeout: 10000 });
  p.key = await until(() => page.evaluate(() => JSON.parse(localStorage.getItem('fork-holder') ?? 'null')?.key), 15000, `${p.who}: the sign in`); wallets.push(await page.evaluate(() => JSON.parse(localStorage.getItem('fork-holder')).wallet));
  const sits = async () => events.some((e) => e.kind === 'turn' && e.key === p.key) || (await json('/makers')).online.some((o) => o.key === p.key);
  await until(async () => { if (await sits()) return true; if (await go.isVisible()) await go.click({ timeout: 1000 }).catch(() => {}); await nap(500); return sits(); }, 60000, `${p.who}: a seat`); say(`${p.who} has a seat, key ${p.key.slice(0, 6)}`); return p;
}
const shot = (p, name) => p.page.screenshot({ path: `${SHOTS}/five_${name}.jpg`, type: 'jpeg', quality: 80 }).catch((e) => errors.push(`picture ${name}: ${e.message.slice(0, 80)}`));

// ---- the server's own line, the moment things happen
const events = [], onTurn = new Map(), off = new AbortController();
async function listen() { const r = await fetch(`${C}/live`, { signal: off.signal }); let s = ''; for await (const d of r.body.pipeThrough(new TextDecoderStream())) { s += d; let i; while ((i = s.indexOf('\n\n')) >= 0) { const m = s.slice(0, i), kind = /^event: (.*)$/m.exec(m)?.[1], data = /^data: (.*)$/m.exec(m)?.[1]; s = s.slice(i + 2); if (kind === 'turn' || kind === 'thrown') { const e = { kind, at: Date.now(), ...JSON.parse(data) }; events.push(e); if (kind === 'turn') onTurn.get(e.key)?.(); } } } }

const rows = [], prove = (what, ok, more = '') => rows.push([ok ? 'yes' : 'NO', what, String(more)]);
try {
  const info = await json(''); if (!info.holders) throw new Error('the chain server has no holders yet'); const chainId = Buffer.from(info.id, 'hex'), H0 = info.height; listen().catch(() => {});
  const EDGE = { channel: 'msedge' }, desk = { viewport: { width: 900, height: 640 } }; edge = await chromium.launch(EDGE); phone = await webkit.launch(); say(`Edge ${edge.version()}, WebKit ${phone.version()}, block ${H0}`);
  // the visitor is a script with its own key: the pages of the apps are 3D and too heavy beside five browsers
  const waits = [], vk = person(); let paints = 0, playing = true, first = false;
  const act = async (app, data) => { const more = first ? {} : { link: link(vk, info.id).toString('base64') }, tx = newTx(vk, info.id, place(app), data), w = { sent: Date.now(), tx, ms: 0, n: 0, error: '' }; waits.push(w); try { const r = await fetch(`${C}/act`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tx, ...more }) }), j = await r.json(); first ||= r.ok; w.ms = Date.now() - w.sent; w.n = j.n ?? 0; w.error = j.error ?? ''; } catch (e) { w.error = e.message; } };
  const [one, two, closer, five] = await Promise.all([browser('1 honest', edge, desk), browser('2 honest', edge, desk), browser('4 closes', edge, desk, { hold: true, lies: [] }), browser('5 phone', phone, devices['iPhone 15'])]);
  await Promise.all([join(one), join(two), join(five)]); const start = Date.now();
  const play = (async () => { await act('crown', [1]); const seen = Math.floor(Math.random() * 60); while (playing && paints < 38) { void act('wall', [2, (paints * 7) % 64, seen, paints % 8]); paints++; await nap(900 + Math.random() * 300); } })();
  let closed = 0; const closing = (async () => { const turn = new Promise((r) => { closer.turned = r; }); const p = join(closer).catch((e) => { if (!closed) throw e; }); p.catch(() => {}); const k = await until(() => closer.key, 80000, 'closer'); onTurn.set(k, () => { closed ||= Date.now(); closer.turned(); }); const had = events.find((e) => e.kind === 'turn' && e.key === k); if (had) closed = Date.now(); else await turn; await closer.c.close(); await p; say('4 closed its page in the middle of its turn'); })().catch((e) => errors.push('closer: ' + e.message.slice(0, 200)));
  const liars = [], told = new Map(); const kind = (why) => (/left out/.test(why) ? 'left' : /signature/.test(why) ? 'sig' : 'state');
  const lying = (async () => { while (told.size < 3 && liars.length < 5 && Date.now() - start < RUN) { const l = await browser(`3 liar ${liars.length + 1}`, edge, desk, { lies: ['left', 'state', 'sig'].filter((x) => !told.has(x)) }); liars.push(l); await join(l); const t = await until(() => events.find((e) => e.kind === 'thrown' && e.key === l.key && !/late|went away/.test(e.why)), 20000, 'the liar to be caught'); told.set(kind(t.why), t); l.caught = t; say(`3 lied: ${NAMES[kind(t.why)]} -> "${t.why}"`); await nap(700); if (liars.length === 1) await shot(l, 'liar'); l.back = (await json('/makers')).online.some((o) => o.key === l.key); await l.c.close(); } })().catch((e) => errors.push('liar: ' + e.message.slice(0, 200)));
  await Promise.all([closing, lying]); await nap(Math.max(3000, RUN - (Date.now() - start))); await Promise.all([shot(one, 'honest'), shot(five, 'phone')]); playing = false; await play; await until(() => waits.every((w) => w.ms || w.error), 8000, 'the last action').catch((e) => errors.push(e.message));
  const makers = await json('/makers'); await Promise.all([one.c.close(), two.c.close(), five.c.close()]); await until(async () => !(await json('/makers')).online.length, 5000, 'everybody to leave'); const H1 = (await json('')).height; await until(async () => (await json('')).height > H1 + 1, 8000, 'a block by Fork');

  // ---- the proof
  const list = await blocksFrom(H0 + 1, chainId), before = (await blocksFrom(H0, chainId))[0], mark = list[0].n, by = (k) => list.filter((b) => b.maker === k).length; let prev = before, gaps = 0, wrong = 0; for (const b of list) { if (b.n !== prev.n + 1 || b.parent !== prev.hash || b.time <= prev.time) gaps++; if (!b.ok) wrong++; prev = b; }
  prove('no number missing, every block follows the one before', !gaps && mark === H0 + 1, `${list.length} blocks, ${mark} to ${prev.n}`); prove('every hash and every signature right', !wrong, wrong ? `${wrong} wrong` : '');
  for (const p of [one, two, five]) prove(`blocks by ${p.who}`, by(p.key) > 0, by(p.key)); prove('no block by a liar', !liars.some((l) => by(l.key)), `${liars.length} wallets`); for (const l of ['left', 'state', 'sig']) prove(`lie: ${NAMES[l]}`, told.has(l), told.has(l) ? `block ${told.get(l).n}: ${told.get(l).why}` : 'not seen');
  prove('the liar is out', liars.length > 0 && liars.every((l) => l.caught && !l.back)); const gone = events.filter((e) => e.kind === 'thrown' && e.key === closer.key); prove('the closed one is thrown and gone', closed && gone.length === 1 && !by(closer.key) && !makers.online.some((o) => o.key === closer.key), gone.map((g) => `block ${g.n}: ${g.why}, ${g.at - closed} ms after closing began`).join('; '));
  const honest = events.filter((e) => e.kind === 'thrown' && [one, two, five].some((p) => p.key === e.key)), slow = honest.filter((e) => /late|missed/.test(e.why)), off3 = honest.filter((e) => !slow.includes(e)); prove('no honest block was called wrong', !off3.length, off3.map((g) => g.why).join('; ')); rows.push(['-', 'honest turns that came too late', `${slow.length} of ${events.filter((e) => e.kind === 'turn' && [one, two, five].some((p) => p.key === e.key)).length} (${[one, two, five].map((p) => p.who + ' ' + slow.filter((e) => e.key === p.key).length).join(', ')})`]);
  const good = waits.filter((w) => w.n), at = (w) => list.find((b) => b.n === w.n && b.txs.some((t) => t.equals(Buffer.from(w.tx, 'base64')))), inside = good.filter(at), hold = inside.filter((w) => at(w).maker), ms = good.map((w) => w.ms).sort((a, b) => a - b); prove('every action of the visitor is in its block', good.length > 0 && inside.length === waits.length, `${inside.length} of ${waits.length}${waits.some((w) => w.error) ? ', ' + [...new Set(waits.filter((w) => w.error).map((w) => w.error))].join('; ') : ''}`); prove('actions in blocks made by holders', hold.length > 0, hold.length); prove('an action waits, median and worst', ms.length > 0, `${ms[ms.length >> 1]} ms, ${ms.at(-1)} ms`);
  prove('no wallet address in /makers', !wallets.some((w) => JSON.stringify(makers).includes(w))); prove("nobody there: Fork's server makes the block", list.filter((b) => b.n > H1).every((b) => !b.maker), list.filter((b) => b.n > H1).map((b) => b.n).join(', '));
  const f = await browser('checker', edge, desk); await f.page.goto(`${SITE}/check/fork`, { waitUntil: 'domcontentloaded' }); await f.page.getByRole('button', { name: /Check all/ }).click({ timeout: 15000 }); const head = await until(async () => { const t = await f.page.locator('h1').first().innerText(); return /right|wrong|could not/i.test(t) && t; }, 20000, 'the full check'); await shot(f, 'check'); const lead = await f.page.locator('.lead').first().innerText(); prove('a fresh browser checks the whole chain', /right/i.test(head), lead.split('. Your')[0]);
  console.log('\nthrown turns, from /makers'); for (const t of makers.thrown) { const who = [one, two, five, closer, ...liars].find((p) => p.key === t.key)?.who ?? t.key.slice(0, 6), then = [one, two, five].find((p) => p.key === t.by)?.who ?? (t.by || "Fork's server"); console.log(`  block ${t.n}  ${who.padEnd(9)} ${t.why}  ->  made by ${then}`); }
} catch (e) { errors.push('STOP: ' + e.message.slice(0, 400)); }
off.abort(); await Promise.allSettled([edge?.close(), phone?.close()]); clearTimeout(guard);
console.log(''); for (const [a, b, c] of rows) console.log(`${a.padEnd(4)}${b.padEnd(56)}${c}`); if (errors.length) console.log('\nerrors\n  ' + [...new Set(errors)].join('\n  ')); const bad = rows.filter((r) => r[0] === 'NO').length + (rows.length ? 0 : 1); console.log(`\n${bad ? bad + ' not proven' : 'all proven'}, ${secs().trim()} s`); process.exit(bad ? 1 : 0);
