import { b58, message, signed, unb58, type Data, type Kind } from './wire';
/** The visitor's key. It is made in this browser, cannot be copied out, and signs actions on the chains. It is not a wallet and holds nothing. */
type Kept = { address: string; priv: CryptoKey }; let kept: Kept | null = null, asked: Promise<Kept | null> | null = null, making: Promise<Kept> | null = null;
const NO_KEY = 'This browser can’t make the kind of key a chain needs. A newer version of Chrome, Edge, Firefox or Safari can.';
const store = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => { const o = indexedDB.open('fork', 1); o.onupgradeneeded = () => o.result.createObjectStore('key'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('key', mode), r = f(t.objectStore('key')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; }; });
const load = () => (asked ??= store<Kept | undefined>('readonly', (s) => s.get('me')).then((k) => (kept = k ?? null)).catch(() => null));
/** the address if there is a key already. Never makes one */
export const oldKey = () => load().then((k) => k?.address ?? null);
/** the address of the key, as soon as it is known */
export const address = () => kept?.address ?? '';
async function make(): Promise<Kept> {
  const old = await load(); if (old) return old; let pair: CryptoKeyPair;
  try { pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair; } catch { throw new Error(NO_KEY); }
  const k = { address: b58(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), priv: pair.privateKey };
  // another tab may have been faster: whoever wrote first wins
  try { await store('readwrite', (s) => s.add(k, 'me')); return (kept = k); } catch { asked = null; const first = await load(); return (kept = first ?? k); /* no storage, as in some private windows: the key lasts until the tab is closed */ }
}
export const theKey = () => (making ??= make().catch((e) => { making = null; throw e; }));
let last = 0;
/** one action as a signed transaction, only good on this chain and only once */
export async function sign(chainId: Uint8Array, kind: Kind, data: Data): Promise<Uint8Array> {
  const k = await theKey(); last = Math.max(last + 1, Date.now() * 1000); const m = message(chainId, unb58(k.address)!, BigInt(last), kind, data);
  return signed(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.priv, m as BufferSource)), m);
}
/** the starter of a chain signs the words that make it. Never the shape of a transaction, so it is good for nothing else */
export async function signStart(slug: string, name: string, message: string): Promise<{ by: string; sig: string }> {
  const k = await theKey(), m = new TextEncoder().encode('fork: start a chain ' + JSON.stringify([slug, name, message, k.address])), s = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.priv, m as BufferSource));
  return { by: k.address, sig: btoa(String.fromCharCode(...s)) };
}
/** the browser key under a sentence that begins with "fork: ", so it can never be an action. base64 */
export async function signWords(text: string): Promise<string> { if (!text.startsWith('fork: ')) throw new Error('These words cannot be signed.'); const k = await theKey(); return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.priv, new TextEncoder().encode(text) as BufferSource)))); }
