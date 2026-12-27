// Checks a chain in this browser: the same engine file the server runs does every block again, from the first one. The work itself is in line.js.
importScripts('/line.js');
onmessage = async (e) => {
  const { slug, tamper, follow } = e.data; base = e.data.base; onApp = (name, files, gone) => postMessage({ kind: 'app', name, files, gone: !!gone }); onFuel = (n, own, id, raw) => postMessage({ kind: 'fuel', n, slug: own, id, raw }); const t0 = performance.now(); let checked = 0;
  try {
    const bytes = await engine(); postMessage({ kind: 'engine', engineHash, bytes });
    // the newest block of this chain that stands in Solana. Its hash is worked out here, on the way
    const anchor = await get(`/anchor?chain=${slug}`, 'json').catch(() => null); let mine = '';
    let said = 0; const line = await walk(slug, (n, own, hash, ms, done, of, force) => { checked = done; if (anchor && n === anchor.height && own === slug) mine = hash; const now = performance.now(); if (!force && now - said < 40) return; said = now; postMessage({ kind: 'progress', n, of, checked, slug: own, ok: true, hash, ms }); }, tamper);
    postMessage({ kind: 'done', ok: true, checked, ms: performance.now() - t0, engineHash, quantum: line.quantum, anchor: anchor && { ...anchor, mine, id: line.chain } }); if (!follow) return;
    // and now every new block, as it is made
    let es, heard = Date.now(), chain = Promise.resolve(), over = false;
    const one = async (b) => { const t = performance.now(); if (await line.one(b)) postMessage({ kind: 'live', n: line.next - 1, of: line.next - 1, checked: line.checked, slug, ok: true, hash: line.last, ms: performance.now() - t }); };
    const then = (f) => { heard = Date.now(); chain = chain.then(() => (over ? undefined : f())).catch(async (err) => { if (err instanceof Wrong) { over = true; es.close(); if (await renewed()) err.wrong.say = NEWER; postMessage({ kind: 'live', n: err.wrong.n, of: err.wrong.n, checked: line.checked, slug, ok: false, hash: '', ms: 0, wrong: err.wrong }); } else if (!over) postMessage({ kind: 'stuck', say: err instanceof WebAssembly.RuntimeError ? 'The engine stopped in this browser.' : String(err?.message ?? err) }); }); };
    const listen = () => { es = new EventSource(`${base}/c/${slug}/live`); es.onerror = () => { if (es.readyState === 2 && !over) setTimeout(listen, 5000); };
    es.addEventListener('hello', (m) => then(() => line.catchUp(JSON.parse(m.data).height + 1, one))); es.addEventListener('block', (m) => then(async () => { const b = un64(m.data); await line.catchUp(numberOf(b), one); await one(b); })); es.addEventListener('seal', (m) => then(() => { const d = JSON.parse(m.data); line.seal(d.n, un64(d.seal)); })); }; listen();
    // an iPhone can keep a dead line that looks open. After 45 quiet seconds: if there are blocks this browser did not hear about, a new line
    const dog = setInterval(async () => { if (over) return clearInterval(dog); if (Date.now() - heard < 45000) return; heard = Date.now(); try { const i = await get(`/c/${slug}`, 'json'); if (i.height >= line.next && !over) { es.close(); listen(); } } catch { /* asked again later */ } }, 5000);
  } catch (err) {
    if (err instanceof Wrong && !tamper && (await renewed())) postMessage({ kind: 'failed', say: NEWER }); else if (err instanceof Wrong) postMessage({ kind: 'done', ok: false, checked, wrong: err.wrong, ms: performance.now() - t0, engineHash }); else postMessage({ kind: 'failed', say: err instanceof WebAssembly.RuntimeError ? 'The engine stopped in this browser.' : String(err?.message ?? err) });
  }
};
