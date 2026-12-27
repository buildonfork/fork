// Makes blocks in this browser. First it does the whole chain again (line.js), then it takes a seat and waits for its turn.
// Everything happens in this worker, so a busy page never makes a turn late. Every block that comes in is checked, one's own too,
// and as soon as one does not fit, this browser stops: it never makes a block on top of it.
importScripts('/line.js', '/ml-dsa.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tell = (d) => postMessage(d), B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const unb58 = (t) => { let v = 0n; for (const c of t) v = v * 58n + BigInt(B58.indexOf(c)); return unhex(v.toString(16).padStart(64, '0')); };
const whole64 = (b) => { let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); };
/** the browser key, handed over by the page: address, seed and certificate, and the old key for a chain that has not changed over */
let key, own, pair, slug, line, made = 0, lastMade = 0, answer = null, /** when the server said something for the last time, and how to end that line */ heard = 0, cutLine = null;
const sign = async (bytes) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key.priv, bytes)), seal = (bytes) => mlDsa44.sign(bytes, pair.secretKey, { context: own });
const wait = (say) => tell({ step: 'wait', say });
/** nothing more to do here. The page ends this worker */
class Stop extends Error { constructor(say, ask = false) { super(say); /** the person has to sign in again */ this.ask = ask; } }

/** the lines of one server-sent stream, read by hand: EventSource cannot say why the server refused, and would come back with an old signature */
async function listen(res, stop, on) {
  const r = res.body.getReader(), dec = new TextDecoder(); let text = '', dog; const alive = () => { heard = Date.now(); cutLine = () => stop.abort(); clearTimeout(dog); /* the server says something every 20 seconds */ dog = setTimeout(() => stop.abort(), 45000); };
  try { for (alive(); ;) { const { done, value } = await r.read(); if (done) return; alive(); text += dec.decode(value, { stream: true }); for (let i; (i = text.indexOf('\n\n')) >= 0; text = text.slice(i + 2)) { let name = '', data = ''; for (const l of text.slice(0, i).split('\n')) if (l.startsWith('event:')) name = l.slice(6).trim(); else if (l.startsWith('data:')) data += l.slice(5).trim(); if (name) on(name, data); } } } finally { clearTimeout(dog); cutLine = null; }
}
/** one seat, until the line ends. Gives back how long to stay away */
async function seat() {
  const at = Date.now(), sig = whole64(joined(key.cert, pair.publicKey, seal(utf(`fork: I am here to make blocks ${slug} ${at}`)))), stop = new AbortController(), late = setTimeout(() => stop.abort(), 15000);
  const res = await fetch(`${base}/c/${slug}/make`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: key.address, at, sig }), signal: stop.signal, cache: 'no-store' }).finally(() => clearTimeout(late));
  if (!res.ok) { let say = ''; try { say = (await res.json()).error; } catch { /* no words */ } throw Object.assign(new Error(say || `The server answered ${res.status}.`), { status: res.status }); }
  let todo = Promise.resolve(), bad = null, away = -1, sat = false; const got = async (b) => { if (await line.one(b)) tell({ n: line.next - 1, checked: line.checked }); };
  // one thing after the other, in the order it came
  const then = (f) => { todo = todo.then(() => (bad ? undefined : f())).catch((e) => { bad ??= e; stop.abort(); }); };
  const did = (n) => { if (n > lastMade) { lastMade = n; tell({ made: ++made, lastMade }); } };
  await listen(res, stop, (name, data) => {
    const now = performance.now(); if (name === 'block') { const b = un64(data); then(async () => { await line.catchUp(numberOf(b), got); await got(b); }); return; }
    const d = JSON.parse(data); if (name === 'seal') then(() => line.seal(d.n, un64(d.seal))); else if (name === 'hello') then(() => line.catchUp(d.height + 1, got)); else if (name === 'seat') { answer = null; tell({ online: d.online, ...(!sat && d.key === key.address ? { step: 'wait', say: 'You have a seat. Your turn comes by itself.' } : {}) }); sat ||= d.key === key.address; }
    else if (name === 'ok') did(d.n); else if (name === 'out') { away = Math.max(Number(d.wait) || 0, 0); tell({ step: 'out', say: d.why || 'The server ended your seat.' }); 
      // the person has to do something, or another window took over: no fighting for the seat
      const why = String(d.why); if (/another window|sign in|enough/i.test(why)) bad = new Stop(why, /sign in/i.test(why)); }
    // a turn that comes while blocks are still missing, or that waited too long here, is left out quietly: the next one gets it
    else if (name === 'turn') { then(async () => { const left = d.ms - (performance.now() - now); if (d.n === line.next && d.parent === line.last && left > 200) await turn(d, left, now, did); }); }
  }).catch((e) => { bad ??= e; });
  await todo; if (away >= 0) { if (bad instanceof Wrong || bad instanceof Stop) throw bad; return Math.max(away, 1000); } if (bad) throw bad; throw new Error('The line broke.');
}
/** makes one block on a copy of the chain, signs it and hands it in. The chain itself only moves when the block comes back from the server */
async function turn(d, left, came, did) {
  tell({ step: 'turn', say: `It is your turn: block ${d.n.toLocaleString('en-US')}.` }); let copy = 0, say = 'You have a seat. Your turn comes by itself.';
  try {
    copy = x.copy(line.id); if (!copy) throw new Error('The engine could not copy the chain.');
    // the time of the server plus what passed since: the clock of a device can be wrong, and a block from the future is thrown away
    const time = Math.max(d.after + 1, Math.round(d.now + performance.now() - came)), acts = d.actions.map(un64), list = acts.flatMap((a) => { const l = new Uint8Array(4); new DataView(l.buffer).setUint32(0, a.length, true); return [l, a]; });
    if (give(joined(own, ...list), (p, n) => x.make_by(copy, BigInt(time), p, n))) throw new Error('The engine could not make the block.'); const block = out();
    const words = joined(utf('fork: I made this block '), unhex(line.chain), block.subarray(112, 144)), sig = line.quantum ? seal(words) : await sign(words); block.set(sig, block.length - sig.length);
    const r = await fetch(`${base}/c/${slug}/block`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: block, signal: AbortSignal.timeout(Math.max(left, 1000) + 3000) }), a = await r.json().catch(() => ({})); if (r.ok) did(d.n); else say = a.error || 'The server did not take this block.';
  } catch (e) { if (e instanceof WebAssembly.RuntimeError) throw new Stop('The engine stopped in this browser. Start again.'); say = 'This block did not reach the server in time.'; } finally { if (copy) x.drop_chain(copy); }
  tell({ step: 'wait', say });
}

async function run() {
  tell({ step: 'engine', say: 'Loading the engine.' }); await stay(() => engine()); if (!x.copy || !x.make_by) throw new Stop('The server still has the old engine. Making blocks is not open yet.');
  let said = 0; tell({ step: 'blocks', say: 'Checking every block, from the first one.' });
  line = await stay(() => walk(slug, (n, _, __, ___, done, of, last) => { const now = performance.now(); if (!last && now - said < 60) return; said = now; tell({ n, done, of, checked: done }); }));
  // blocks that were made in the meantime
  await stay(async () => line.catchUp((await get(`/c/${slug}`, 'json')).height + 1, async (b) => { if (await line.one(b)) tell({ n: line.next - 1, checked: line.checked }); })); wait('Taking a seat.');
  for (let tries = 0; ;) {
    const t = performance.now(); try { await sleep(await seat()); tries = 0; wait('Taking a seat again.'); } catch (e) {
      if (e instanceof Wrong || e instanceof Stop || e instanceof WebAssembly.RuntimeError) throw e;
      if (e.status === 401) { if (answer) throw new Stop(e.message, true); /* the page sends the kept sign in once more */ tell({ again: true }); await new Promise((r) => { answer = r; }); continue; }
      if (e.status >= 400 && e.status < 500 && ![408, 409, 425, 429].includes(e.status)) throw new Stop(e.message);
      if (performance.now() - t > 30000) tries = 0; wait(e.status ? e.message : 'The line broke. Trying again.'); await sleep(Math.min(1000 * 2 ** tries++, 5000) * (0.8 + Math.random() * 0.2));
    }
  }
}
/** tries again while the server does not answer. A wrong block is never tried again */
async function stay(f) { for (let tries = 0; ; tries++) try { return await f(); } catch (e) { if (e instanceof Wrong || e instanceof Stop || e instanceof WebAssembly.RuntimeError || e instanceof WebAssembly.CompileError || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e; tell({ say: `${String(e?.message ?? e)} Trying again.` }); await sleep(Math.min(1000 * 2 ** tries, 5000)); } }

onmessage = ({ data }) => {
  if (data.go) return void answer?.();
  // the phone was asleep: a line that was quiet for longer than the server ever is, is dead, whatever the browser says
  if (data.back) { if (Date.now() - heard > 22000) cutLine?.(); return; } ({ base, slug, key } = data); own = unb58(key.address); pair = mlDsa44.keygen(key.seed);
  // one window of a browser makes blocks. The newest one takes over, otherwise two windows would push each other off the same seat
  const alone = navigator.locks ? navigator.locks.request('fork maker', { steal: true }, () => new Promise(() => {})).catch(() => { throw new Stop('Another window of this browser makes the blocks now.'); }) : new Promise(() => {});
  Promise.race([run(), alone]).catch(async (e) => { if (e instanceof Wrong && (await renewed())) tell({ stop: true, say: NEWER }); else if (e instanceof Wrong) tell({ stop: true, wrong: e.wrong, say: `Block ${e.wrong.n.toLocaleString('en-US')} does not fit. This browser stopped and makes nothing on top of it.` }); else tell({ stop: true, ask: !!e?.ask, say: e instanceof WebAssembly.RuntimeError ? 'The engine stopped in this browser. Start again.' : String(e?.message ?? e) }); });
};
