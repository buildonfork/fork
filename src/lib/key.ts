import { BAD_CODE, NONE, certWords, codeOf, dsa, freshAddress, linkOf, readCode, sealedTx, signerOf, words, type Signer } from './quantum'; import { b58, message, signed, toB64, unb58, type Data, type Kind } from './wire';
/** The visitor's key. It is made in this browser and signs actions on the chains. It is not a wallet and holds nothing.
 *  seed: what the quantum-safe key is made from. cert: the old key signed once that the new one goes on for it. priv: the old key, for people from before; it cannot be copied out. */
export type Kept = { address: string; seed: Uint8Array; cert: Uint8Array; priv?: CryptoKey }; type Stored = Omit<Kept, 'seed' | 'cert'> & Partial<Kept>;
let kept: Stored | null = null, asked: Promise<Stored | null> | null = null, making: Promise<Kept> | null = null, signer: Promise<Signer> | null = null;
const NO_KEY = 'This browser can’t make the kind of key a chain needs. A newer version of Chrome, Edge, Firefox or Safari can.';
const open = () => new Promise<IDBDatabase>((ok, no) => { const o = indexedDB.open('fork', 1); o.onupgradeneeded = () => o.result.createObjectStore('key'); o.onerror = () => no(o.error); o.onsuccess = () => ok(o.result); });
/** reads what is there and writes what `f` makes of it, in one go, so two tabs never both win. f answers undefined: nothing is written */
async function store(f: (had: Stored | undefined) => Stored | undefined, mode: IDBTransactionMode = 'readwrite'): Promise<Stored | undefined> { const db = await open(); return new Promise((ok, no) => { const t = db.transaction('key', mode), s = t.objectStore('key'), r = s.get('me') as IDBRequest<Stored | undefined>; let end: Stored | undefined; r.onsuccess = () => { const v = f(r.result); if (v) s.put(v, 'me'); end = v ?? r.result; }; t.oncomplete = () => { db.close(); ok(end); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }); }
const load = () => (asked ??= store(() => undefined, 'readonly').then((k) => (kept = k ?? null)).catch(() => null));
/** the address if there is a key already. Never makes one */
export const oldKey = () => load().then((k) => k?.address ?? null);
/** the address of the key, as soon as it is known */
export const address = () => kept?.address ?? '';
const whole = (k: Stored | null | undefined): k is Kept => !!k?.seed && !!k.cert;
/** the key of this browser. Makes one if there is none, and gives an old one its quantum-safe key */
async function make(): Promise<Kept> {
  const old = await load(); if (whole(old)) return old; let k: Kept;
  try {
    const seed = crypto.getRandomValues(new Uint8Array(32)), { publicKey } = (await dsa()).keygen(seed);
    k = old?.priv ? { ...old, seed, cert: new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, old.priv, certWords(publicKey) as BufferSource)) } : { address: b58(freshAddress(publicKey)), seed, cert: NONE };
  } catch { throw new Error(NO_KEY); }
  // another tab may have been faster: whoever wrote first wins, because an address can never have a second key
  try { const now = await store((had) => (whole(had) || (had && had.address !== k.address) ? undefined : k)); if (whole(now)) return (kept = now); asked = null; return make(); } catch { return (kept = k); /* no storage, as in some private windows: the key lasts until the tab is closed */ }
}
export const theKey = () => (making ??= make().catch((e) => { making = null; throw e; }));
const mine = () => (signer ??= theKey().then((k) => signerOf(unb58(k.address)!, k.seed, k.cert)).catch((e) => { signer = null; throw e; }));
let last = 0; const count = () => BigInt((last = Math.max(last + 1, Date.now() * 1000)));
/** One action as a signed transaction, only good on this chain and only once. link: the action that brings the key to the chain, for the first time there. It has the lower number, so it goes first */
export async function sign(chainId: Uint8Array, kind: Kind, data: Data, quantum: boolean): Promise<{ tx: Uint8Array; message: Uint8Array; link: () => Uint8Array }> {
  const s = await mine(), first = count(), m = message(chainId, s.address, count(), kind, data); if (quantum) return { tx: sealedTx(m, s.seal(m)), message: m, link: () => linkOf(s, chainId, first) };
  const { priv } = await theKey(); if (!priv) throw new Error('This chain gets its quantum-safe signatures in a few minutes. Try again then.'); return { tx: signed(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, priv, m as BufferSource)), m), message: m, link: () => NONE };
}
/** brings the key to a chain, without doing anything there */
export const linkTo = async (chainId: Uint8Array) => linkOf(await mine(), chainId, count());
/** the starter of a chain signs the words that make it. Never the shape of a transaction, so it is good for nothing else */
export async function signStart(slug: string, name: string, text: string): Promise<{ by: string; sig: string }> { const k = await theKey(); return { by: k.address, sig: toB64(words(await mine(), 'fork: start a chain ' + JSON.stringify([slug, name, text, k.address]))) }; }
/** the browser key under a sentence that begins with "fork: ", so it can never be an action. base64 */
export async function signWords(text: string): Promise<string> { if (!text.startsWith('fork: ')) throw new Error('These words cannot be signed.'); return toB64(words(await mine(), text)); }
/** the code that brings this key back, here or in another browser */
export async function saveCode(): Promise<string> { const k = await theKey(); return codeOf(unb58(k.address)!, k.seed, k.cert); }
/** Takes a saved key in place of the one in this browser. Throws a plain sentence if the code is not right. The page has to load again after it */
export async function bringBack(code: string): Promise<string> {
  const c = await readCode(code, unb58), s = await signerOf(c.address, c.seed, c.cert);
  if (c.cert.some((v) => v)) { let right = false; try { right = await crypto.subtle.verify({ name: 'Ed25519' }, await crypto.subtle.importKey('raw', c.address as BufferSource, { name: 'Ed25519' }, false, ['verify']), c.cert as BufferSource, certWords(s.pub) as BufferSource); } catch { right = true; /* this browser cannot look, the chain will */ } if (!right) throw new Error(BAD_CODE); }
  const at = b58(c.address); try { await store((had) => ({ address: at, seed: c.seed, cert: c.cert, ...(had?.address === at && had.priv && { priv: had.priv }) })); } catch { throw new Error('This browser keeps nothing, as in a private window. Open the page in a normal window.'); } return at;
}
/** a key that is made for one moment, like the one of a new coin: its old signature stands for a new key that nobody keeps */
export async function onceSigner(address: string, old: (m: Uint8Array) => Promise<Uint8Array>): Promise<Signer> { const seed = crypto.getRandomValues(new Uint8Array(32)), pub = (await dsa()).keygen(seed).publicKey; return signerOf(unb58(address)!, seed, await old(certWords(pub))); }
