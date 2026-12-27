import { useSyncExternalStore } from 'react'; import { sendRaw, solana } from './burn'; import { post, startChain, type Chain, type Links } from './chains'; import { NO_SOL, POOR, certain, launchTrouble, surelyNot, type Wallet } from './holder'; import { altered, launchMessage, messageOf, poolOf, sigOf, walletSig, withSigs } from './launchlab'; import { theKey } from './key'; import { b58 } from './wire';
/** Launching a coin on Raydium LaunchLab, with the person's own wallet. */
export const COIN = { supply: 1_000_000_000, decimals: 6, target: 85, /** percent of each trade before graduation */ toLauncher: 1, toFork: 2, toRaydium: 0.25, /** about, in SOL */ cost: 0.02 };
export type CoinForm = { name: string; slug: string; ticker: string; message: string; about?: string; blockTime: 1 | 2 | 5; free: number; pic?: string; links?: Links; /** base64 of a square JPEG, 200 KB at most */ image: string };
export type CoinStep = 'prepare' | 'wallet' | 'solana' | 'chain' | 'done';
export type CoinDone = { mint: string; /** the transaction on Solana */ sig: string; chain: Chain; paired?: boolean };
/** a coin that is launched, and its chain is not started yet */
export type CoinWaiting = { mint: string; sig: string; form: CoinForm; at: number };
type Kept = CoinWaiting & { /** Solana said the coin is there */ sure: boolean; /** after this block Solana can't take the transaction any more */ until: number };
export const raydiumLink = (mint: string, /** it is paired with another coin, so it never was on the launch curve */ paired = false) => (paired ? `https://raydium.io/swap/?inputMint=sol&outputMint=${mint}` : `https://raydium.io/launchpad/token/?mint=${mint}`);
const KEEP = 'fork.coin', EVENT = 'fork-coin', nothing = () => {}, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)); let mem: Kept | null | undefined, busy = false;
const kept = (): Kept | null => { if (mem !== undefined) return mem; try { mem = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as Kept | null; } catch { mem = null; } return mem ?? null; };
const keep = (k: Kept | null) => { mem = k; try { if (k) localStorage.setItem(KEEP, JSON.stringify({ ...k, form: { ...k.form, image: '' } })); else localStorage.removeItem(KEEP); } catch { /* storage is off: it lasts until the tab is closed */ } if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT)); };
type Status = { confirmationStatus: string | null; err: unknown } | null;
/** did the launch arrive? true, false (surely not), or null: nobody knows yet */
export async function arrived(k: Pick<Kept, 'mint' | 'sig' | 'until'>): Promise<boolean | null> {
  // first the time, then the coin: a coin that is missing after its time was over never comes
  const over = k.until ? (await solana<number>('getBlockHeight', [{ commitment: 'confirmed' }])) > k.until + 10 : false, s = (await solana<{ value: Status[] }>('getSignatureStatuses', [[k.sig], { searchTransactionHistory: true }])).value[0];
  if (s?.err) return false; if (s && s.confirmationStatus !== 'processed') return true; const pool = await solana<{ value: unknown }>('getAccountInfo', [poolOf(k.mint), { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 0, length: 8 } }]); return pool.value ? true : over ? false : null;
}
async function settle(k: Kept, raw?: Uint8Array): Promise<void> {
  for (let i = 0; ; i++) {
    let a: boolean | null = null; try { a = await arrived(k); } catch { /* Solana does not answer: ask again */ } if (a) return keep({ ...k, sure: true }); if (a === false) { keep(null); throw certain('Solana did not take the launch. No coin was made, try again.'); }
    if (i > 90) throw new Error('Solana does not answer clearly yet. Leave this page open, it looks again by itself.'); if (raw && i % 2 === 1) await sendRaw(raw).catch(nothing); await wait(1500);
  }
}
async function chainFor(k: CoinWaiting, slug: string): Promise<Chain> { const { image, ...form } = k.form; void image; for (let i = 0; ; i++) try { return await startChain({ ...form, slug }, k.mint); } catch (e) { const s = (e as { status?: number }).status; if (i > 25 || (s !== 425 && s !== undefined && s < 500)) throw e; await wait(1500); } }
/** the whole launch. Throws an Error with a plain sentence. After 'solana' has begun, the coin may exist: look at waitingCoin() */
export async function launchCoin(wallet: Wallet, form: CoinForm, onStep: (s: CoinStep, sig?: string) => void = nothing): Promise<CoinDone> {
  if (busy) throw new Error('A launch is already going.'); if (kept()) throw new Error('Your last coin still waits for its chain. Reload the page.'); busy = true;
  try {
    onStep('prepare'); const address = await wallet.connect(); let pair: CryptoKeyPair; try { pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair; } catch { throw new Error('This browser can’t make the key a coin needs. A newer version of Chrome, Edge, Firefox or Safari can.'); }
    const mint = b58(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), coinSigns = async (m: Uint8Array) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, m as BufferSource)), { slug, about, links, image } = form;
    // by: from now on only this browser can start the chain of this coin. Name and ticker come back the way the server cleaned them, so the coin and its chain have the same
    const { uri, name, ticker } = (await post('/coin/prepare', { mint, wallet: address, by: (await theKey()).address, slug, name: form.name, ticker: form.ticker, about, links, image })) as { uri: string; name: string; ticker: string };
    const [has, latest] = await Promise.all([solana<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }]).catch(() => null) /* only a friendly look ahead, Solana checks it again */, solana<{ value: { blockhash: string; lastValidBlockHeight: number } }>('getLatestBlockhash', [{ commitment: 'confirmed' }])]); if (has && has.value < COIN.cost * 1e9) throw certain(POOR);
    const m = launchMessage({ wallet: address, mint, name, ticker, uri, blockhash: latest.value.blockhash }), open = withSigs(m, null, null), half = withSigs(m, null, await coinSigns(m)), k: Kept = { mint, sig: '', form, at: Date.now(), sure: false, until: latest.value.lastValidBlockHeight };
    onStep('wallet'); const r = await wallet.launchWith(address, open, half); let raw: Uint8Array | undefined;
    if ('raw' in r) { if (altered(open, r.raw)) throw certain('The wallet changed the launch, so it was not sent. Nothing was launched.'); const q = messageOf(r.raw); raw = withSigs(q, walletSig(r.raw), await coinSigns(q)); k.sig = sigOf(raw); k.until = 0; } else k.sig = r.sig;
    // from here on the coin may exist, so it is remembered before it goes out. A wallet that brought its own block hash has another end: up to 151 blocks more
    k.until = latest.value.lastValidBlockHeight + 151; keep(k); onStep('solana', k.sig);
    if (raw) try { await sendRaw(raw); } catch (e) { const t = launchTrouble(e); if (surelyNot(t)) { keep(null); throw t; } }
    await settle(k, raw); return await finishCoin(k, slug, onStep);
  } catch (e) { const t = e instanceof Error ? e : new Error('That did not work. Try again.'); throw t.message === NO_SOL ? certain(POOR) : t; } finally { busy = false; }
}
/** a coin that is surely on Solana and has no chain yet. Looks again by itself at one nobody is sure about */
export function waitingCoin(): CoinWaiting | null { const k = kept(); if (k && !k.sure && !busy) { busy = true; void settle(k).catch(nothing).finally(() => { busy = false; }); } return k?.sure ? k : null; }
export const useWaitingCoin = (): CoinWaiting | null => useSyncExternalStore((f) => { addEventListener(EVENT, f); return () => removeEventListener(EVENT, f); }, waitingCoin, () => null);
/** starts the chain of a coin that is already there. slug: another address if the first one is taken */
export async function finishCoin(w: CoinWaiting, slug = w.form.slug, onStep: (s: CoinStep, sig?: string) => void = nothing): Promise<CoinDone> { onStep('chain', w.sig); const chain = await chainFor(w, slug); keep(null); onStep('done', w.sig); return { mint: w.mint, sig: w.sig, chain }; }
/** only for somebody who does not want the chain. The coin stays on Solana */
export function forgetCoin(): void { keep(null); }
