// A pretend wallet for tests, by Wallet Standard. The key is made in memory, never saved, never funded. It signs messages. It refuses every transaction until a test says where: window.__testWallet.rpc = 'http://127.0.0.1:8899', and it only knows addresses on this computer.
// window.__testWallet.mode: 'send' (signs and sends), 'sign' (signs only), 'no' (the person says no), 'change' (signs another amount), 'silent' (sends, but says it failed), 'sendonly' (can't only sign)
// Playwright: await context.addInitScript({ path: 'tests/holders/wallet.js' })
(() => {
  if (window.__testWallet || window.top !== window) return;
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const b58 = (b) => { let n = 0n, s = ''; for (const x of b) n = n * 256n + BigInt(x); while (n) { s = A[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; };
  /** window.__testSeed = [private key as pkcs8, public key], both base64: the same wallet on every page */ const seeded = async ([a, b]) => { const d = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); return { privateKey: await crypto.subtle.importKey('pkcs8', d(a), 'Ed25519', false, ['sign']), publicKey: await crypto.subtle.importKey('raw', d(b), 'Ed25519', true, ['verify']) }; };
  const make = async () => { const k = window.__testSeed ? await seeded(window.__testSeed) : await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']), publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)); return { k, account: { address: b58(publicKey), publicKey, chains: ['solana:mainnet'], features: ['solana:signMessage', 'solana:signTransaction', 'solana:signAndSendTransaction'] } }; };
  let ready; const get = () => (ready ??= make()), listeners = new Set();
  const me = () => window.__testWallet, no = () => { throw Object.assign(new Error('User rejected the request.'), { code: 4001 }); };
  /** signs the one signature of a transaction: 1, 64 bytes, message */
  const sign = async (t) => { if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(me().rpc ?? '')) throw new Error('The test wallet has no local Solana.'); if (me().mode === 'no') no(); me().asked++; const o = new Uint8Array(t); const n = o[0]; if (n !== 1 && n !== 2) throw new Error('One or two signatures only.'); if (me().mode === 'change') { if (n === 1) o[269] ^= 1; /* the lowest byte of the amount, see buildBurn */ else o[o.length - 1] ^= 1; /* where the creator fee is taken, see launchlab.ts */ } o.set(new Uint8Array(await crypto.subtle.sign('Ed25519', (await get()).k.privateKey, o.subarray(1 + 64 * n))), 1); return o; };
  const send = async (o) => { const r = await (await fetch(me().rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [btoa(String.fromCharCode(...o)), { encoding: 'base64', preflightCommitment: 'confirmed' }] }) })).json(); if (r.error) throw new Error(r.error.message); return { signature: o.slice(1, 65) }; };
  const wallet = {
    version: '1.0.0', name: 'Test wallet', chains: ['solana:mainnet'], accounts: [],
    icon: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0B0C0E"/><rect x="8" y="12" width="16" height="10" fill="#E6E9EC"/></svg>'),
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => { wallet.accounts = [(await get()).account]; for (const f of listeners) f({ accounts: wallet.accounts }); return { accounts: wallet.accounts }; } },
      'standard:disconnect': { version: '1.0.0', disconnect: async () => { wallet.accounts = []; } },
      'standard:events': { version: '1.0.0', on: (_, f) => { listeners.add(f); return () => listeners.delete(f); } },
      'solana:signMessage': { version: '1.1.0', signMessage: async (...list) => Promise.all(list.map(async ({ message }) => ({ signedMessage: message, signature: new Uint8Array(await crypto.subtle.sign('Ed25519', (await get()).k.privateKey, message)), signatureType: 'ed25519' }))) },
      get 'solana:signTransaction'() { if (me().mode === 'sendonly') return undefined; return { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async (...l) => Promise.all(l.map(async (i) => ({ signedTransaction: await sign(i.transaction) }))) }; },
      get 'solana:signAndSendTransaction'() { if (['sign', 'change'].includes(me().mode)) return undefined; return { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signAndSendTransaction: async (...l) => { const o = []; for (const i of l) o.push(await send(await sign(i.transaction))); if (me().mode === 'silent') throw new Error('The window was closed.'); return o; } }; },
    },
  };
  window.__testWallet = { rpc: '', mode: 'send', asked: 0, address: async () => (await get()).account.address };
  const register = ({ register }) => register(wallet);
  window.addEventListener('wallet-standard:app-ready', (e) => register(e.detail)); window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
})();
