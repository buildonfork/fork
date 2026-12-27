// Trying a new app: the same engine.wasm and the same program as on a live chain, but on a chain that exists only in this worker.
// All keys are made here and are gone with it. Every block is done again by a second copy of the chain, which has to end up at the same state.
importScripts('/line.js');
const PEOPLE = 3, DAY = 864e5, keys = []; let chain, copy, id, app, card, day = 0, shift = 0, last = 0, checked = 0, count = 0, n = 0, todo = Promise.resolve();
const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; }, u16 = (v) => u32(v).slice(0, 2), u64 = (v) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); return b; };
const why = () => new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.err_ptr(), x.err_len()));
/** the end of this test. Everything else that goes wrong is only a no to one action */
class Over extends Error {}
async function person() {
  try { const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']); return { key: new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), sign: async (m) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.privateKey, m)) }; }
  catch { throw new Over('This browser can’t make the kind of key a chain needs. A newer version of Chrome, Edge, Firefox or Safari can.'); }
}
async function action(who, [stateAt, program], data) { const m = joined(Uint8Array.of(1, 0, 1, 3), who.key, stateAt, program, id.subarray(0, 24), u64(++count), Uint8Array.of(1, 2, 2, 0, 1, data.length), data); return joined(Uint8Array.of(1), await who.sign(m), m); }
const stateOf = (c) => { if (x.read(c, 16)) throw new Over('The app has no state on the test chain.'); return out(); };
/** makes the next block and lets the second copy check it. Throws the reason if the action was refused */
function block(tx) {
  const time = Math.max(last + 1, Math.round(Date.now() + shift)); if (give(tx ? joined(u32(tx.length), tx) : new Uint8Array(0), (p, l) => x.make(chain, BigInt(time), p, l))) throw new Over('The engine could not make the block.');
  const b = out(); x.why(); const said = JSON.parse(new TextDecoder().decode(out()))[0]; if (give(b, (p, l) => x.check(copy, p, l))) throw new Over(`The second copy did not agree with block ${n + 1}. ${why()}`);
  n++; last = time; checked++; return said && !said.ok ? said.error : '';
}
const now = () => { const a = stateOf(chain), b = stateOf(copy); if (a.length !== b.length || a.some((v, i) => v !== b[i])) throw new Over('The second copy of the chain has a different state.'); return { state: a, block: n, time: last, checked }; };
/** what Fork does in this app on one day, each action in its own block */
async function forksPart(d) { for (const t of card.try.filter((q) => q.day === d)) { const no = block(await action(keys[PEOPLE], app, unhex(t.data))); if (no) throw new Over(`The app could not be prepared for the test. ${no}`); } }
async function open(o) {
  postMessage({ step: 'Loading the engine.' }); await engine(); if (!x.file || !x.apps) throw new Over('The chains still have the old engine. New apps can’t be tried yet.');
  postMessage({ step: 'Loading the app.' }); const file = async (print, what) => { let f; try { f = await get('/file/' + print); } catch (e) { throw new Over(e.status === 404 ? `${what} of this app is missing.` : 'The app could not be loaded. Try again.'); } if (hex(await sha(f)) !== print) throw new Over(`${what} of this app is not the right one.`); return f; };
  const [program, raw] = await Promise.all([file(o.program, 'The program'), file(o.card, 'The card')]), whole = await sha(unhex(o.program), unhex(o.card)); if (hex(whole) !== o.id) throw new Over('These files do not belong to this app.'); card = JSON.parse(new TextDecoder().decode(raw));
  if (give(program, x.file)) throw new Over('The program of this app is too big.'); if (give(program, x.look)) throw new Over(why());
  for (let i = 0; i <= PEOPLE; i++) keys.push(await person());
  const settings = utf(JSON.stringify({ v: 1, slug: 'try', name: 'Test', ticker: 'TEST', message: 'Only in this tab', by: 'nobody', born: Date.now(), blockTime: 1, free: 1000000, apps: [], colors: 8, parent: null }));
  [chain, copy] = [0, 0].map(() => give(settings, (p, l) => x.open(p, l))); if (!chain || !copy) throw new Over('The engine refuses the test chain.'); x.chain_id(chain); id = out(); app = [await sha(utf('fork state '), whole), await sha(utf('fork app '), whole)];
  const name = utf(card.name), no = block(await action(keys[PEOPLE], [await sha(utf('fork state apps')), appsProgram], joined(Uint8Array.of(8), unhex(o.program), unhex(o.card), u32(card.size), u16(0), Uint8Array.of(name.length), name, utf(card.by)))); if (no) throw new Over(`The chain does not take this app. ${no}`);
  // Fork's key comes first: the first one who signs in an app can become its keeper
  await forksPart(0); postMessage({ now: now(), ready: { keys: keys.slice(0, PEOPLE).map((k) => hex(k.key)), card } });
}
/** one second after the next midnight. Fork's part of that day comes before anybody else can act */
async function nextDay() { shift = (Math.floor(last / DAY) + 1) * DAY + 1000 - Date.now(); block(); await forksPart(++day); }
onmessage = ({ data: d }) => {
  todo = todo.then(async () => {
    try {
      if (d.open) { base = d.base; await open(d.open); return; } if (d.day) { await nextDay(); postMessage({ id: d.id, ok: true, now: now() }); return; }
      if (!(d.act.length >= 1 && d.act.length <= 127)) { postMessage({ id: d.id, ok: false, error: 'An action has 1 to 127 bytes.' }); return; }
      const no = block(await action(keys[d.player], app, d.act)); postMessage({ id: d.id, ok: !no, error: no, now: now() });
    } catch (e) { postMessage({ over: e instanceof WebAssembly.RuntimeError ? 'The engine stopped in this browser.' : e instanceof Over ? e.message : `The test could not go on. ${String(e?.message ?? e)}` }); }
  });
};
