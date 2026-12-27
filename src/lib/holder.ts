'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { post } from './chains'; import { address, oldKey, signWords, theKey } from './key'; import { readBurn, signedRight } from './burn'; import { b58, same, toB64, unb58 } from './wire';
/** The holder check: a wallet signs one sentence, Fork's server reads the balance. Never a seed phrase, nothing moves. A wallet is asked for two transactions only: a burn for fuel (fuel.ts, burnWith) and the launch of a coin (coin.ts, launchWith). Wallets are found the way of the Wallet Standard, written by hand. */
export type Wallet = { name: string; icon: string; connect(): Promise<string>; signMessage(address: string, text: Uint8Array): Promise<Uint8Array>;
  /** asks once for a burn made by burn.ts. raw is there when the wallet only signed it: then it still has to be sent. Throws a plain sentence, see surelyNot */
  burnWith(address: string, tx: Uint8Array): Promise<{ sig: string; raw?: Uint8Array }>;
  /** asks once for the launch of a coin made by launchlab.ts. open: nobody signed it yet, half: the key of the coin signed it already. raw: the wallet signed and somebody still has to send it, sig: the wallet sent it */
  launchWith(address: string, open: Uint8Array, half: Uint8Array): Promise<{ raw: Uint8Array } | { sig: string }>;
  /** asks once for several transactions that belong together, and only signs them. See pair-coin.ts */
  signMany?(address: string, list: Uint8Array[]): Promise<Uint8Array[]> };
export type Holder = { wallet: string; key: string; at: number; sig: string; proof: string; tag: string; amount: number };
export const NO_WALLET = 'There is no Solana wallet in this browser. On a phone, open this page inside your wallet app.';
export const CHANGED = 'This wallet changes the text before it signs it, so the signature does not count. Try Phantom or Solflare.';
const SILENT = 'The wallet did not answer. Open it and try again.', REFUSED = 'You said no in the wallet. Nothing happened.', DAYS7 = 7 * 864e5, KEEP = 'fork-holder';

// ---- wallets
type Account = { address: string; chains?: readonly string[]; features?: readonly string[] };
export type Standard = { name: string; icon: string; chains: readonly string[]; accounts: readonly Account[]; features: Record<string, unknown> };
export type Old = { isPhantom?: boolean; isSolflare?: boolean; isBackpack?: boolean; publicKey?: { toString(): string } | null; connect(): Promise<unknown>; signMessage?(m: Uint8Array, as?: string): Promise<Uint8Array | { signature: Uint8Array }>; request?(q: { method: string; params: unknown }): Promise<unknown> };
type Page = { solana?: Old; solflare?: Old; phantom?: { solana?: Old } };
const found: Standard[] = [], made = new Map<object, Wallet>(), subs = new Set<() => void>(), EMPTY: Wallet[] = []; let list = EMPTY, begun = false;
class Plain extends Error { constructor(say: string, /** it is certain that nothing went out to Solana */ public not = false) { super(say); } }
/** what went wrong in a wallet, in plain words */
export function plain(e: unknown): Error { if (e instanceof Plain) return e; const q = e as { code?: number; message?: string; name?: string } | null; return new Plain(q?.code === 4001 || /reject|denied|declin|cancel|closed|not been authorized/i.test(`${q?.name ?? ''} ${q?.message ?? e ?? ''}`) ? REFUSED : SILENT); }
export const NO_SOL = 'There is not enough SOL in this wallet for Solana’s fee. Nothing was burned.', FEW = 'There are not enough coins in this wallet. Nothing was burned.', ALTERED = 'The wallet changed the burn, so it was not sent. Nothing was burned.', NO_BURN = 'This wallet can’t burn coins on a website. Try Phantom or Solflare.';
/** true if this went wrong before anything could go out to Solana. Otherwise somebody has to look before the wallet is asked again */
export const surelyNot = (e: unknown) => e instanceof Plain && e.not;
/** why a burn did not work. Only a clear no of the person, or of Solana before it was sent, counts as certain */
export function burnTrouble(e: unknown): Error {
  if (e instanceof Plain) return e; const q = e as { code?: number; message?: string; name?: string; logs?: unknown } | null, t = `${q?.name ?? ''} ${q?.message ?? e ?? ''} ${Array.isArray(q?.logs) ? q.logs.join(' ') : ''}`;
  if (q?.code === 4001 || q?.code === 4100 || /user (has )?(rejected|denied|declined|cancell?ed)|rejected the request|not been authorized/i.test(t)) return new Plain(REFUSED, true);
  if (/insufficient lamports|insufficient funds for (fee|rent)|no record of a prior credit|InsufficientFundsFor(Fee|Rent)/i.test(t)) return new Plain(NO_SOL, true); if (/custom program error: 0x1\b|"?Custom"?: ?1\b/i.test(t)) return new Plain(FEW, true); return new Plain(SILENT);
}
export const NO_LAUNCH = 'This wallet can’t launch a coin on a website. Try Phantom or Solflare.', POOR = 'There is not enough SOL in this wallet. A launch needs about 0.02 SOL. Nothing was launched.';
/** the same for a launch. Certain = no coin was made */
export function launchTrouble(e: unknown): Error {
  if (e instanceof Plain) return e; const q = e as { code?: number; message?: string; name?: string; logs?: unknown } | null, t = `${q?.name ?? ''} ${q?.message ?? e ?? ''} ${Array.isArray(q?.logs) ? q.logs.join(' ') : ''}`;
  if (q?.code === 4001 || q?.code === 4100 || /user (has )?(rejected|denied|declined|cancell?ed)|rejected the request|not been authorized/i.test(t)) return new Plain(REFUSED, true);
  if (/insufficient lamports|insufficient funds|no record of a prior credit|InsufficientFundsFor(Fee|Rent)|custom program error: 0x1\b|"?Custom"?: ?1\b/i.test(t)) return new Plain(POOR, true); if (q?.code === -32002) return new Plain('Solana did not accept the launch. Nothing was launched. Try again.', true); return new Plain(SILENT);
}
export const certain = (say: string) => new Plain(say, true);
const starting = async <T,>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw launchTrouble(e); } };
/** a wallet that only signs: the burn in it has to be the one we asked for, or it never leaves this browser */
async function onlySigned(asked: Uint8Array, raw: Uint8Array): Promise<{ sig: string; raw: Uint8Array }> {
  const a = readBurn(asked), b = readBurn(raw); if (!a || !b || a.wallet !== b.wallet || a.mint !== b.mint || a.amount !== b.amount || a.words !== b.words) throw new Plain(ALTERED, true);
  if ((await signedRight(raw)) === false) throw new Plain('The wallet did not sign the burn. Nothing was burned.', true); return { sig: b.sig, raw };
}
const sent = (s: Uint8Array | string | undefined) => { const b = typeof s === 'string' ? unb58(s) : s && new Uint8Array(s); if (b?.length !== 64 || b.every((v) => !v)) throw new Error('no signature'); return { sig: b58(b) }; };
const asking = async <T,>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw burnTrouble(e); } };
const guard = async <T,>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw plain(e); } };
const icon = (t: unknown) => (typeof t === 'string' && /^data:image\/(svg\+xml|png|webp|gif|jpeg);/.test(t) ? t : ''), isAddress = (a: unknown): a is string => typeof a === 'string' && unb58(a)?.length === 32;
const usable = (w: Standard) => !!w && typeof w.name === 'string' && !!w.features?.['standard:connect'] && !!w.features['solana:signMessage'] && Array.isArray(w.chains) && w.chains.some((c) => String(c).startsWith('solana:'));
function fromStandard(w: Standard): Wallet {
  let last: readonly Account[] = []; const pick = (l: readonly Account[]) => l.find((a) => (!a.chains || a.chains.some((c) => c.startsWith('solana:'))) && (!a.features || a.features.includes('solana:signMessage')) && isAddress(a.address));
  return { name: w.name.slice(0, 40), icon: icon(w.icon),
    connect: () => guard(async () => { const r = await (w.features['standard:connect'] as { connect(): Promise<{ accounts: readonly Account[] }> }).connect(); last = r?.accounts?.length ? r.accounts : w.accounts; const a = pick(last); if (!a) throw new Plain(`${w.name.slice(0, 40)} has no Solana account that can sign a message.`); return a.address; }),
    signMessage: (address, text) => guard(async () => { const account = [...last, ...w.accounts].find((a) => a.address === address); if (!account) throw new Error('no account'); const [o] = await (w.features['solana:signMessage'] as { signMessage(i: { account: Account; message: Uint8Array }): Promise<readonly { signedMessage: Uint8Array; signature: Uint8Array }[]> }).signMessage({ account, message: text }); if (o.signedMessage && !same(new Uint8Array(o.signedMessage), text)) throw new Plain(CHANGED); return new Uint8Array(o.signature); }),
    burnWith: (address, tx) => asking(async () => {
      const account = [...last, ...w.accounts].find((a) => a.address === address); if (!account) throw new Plain('This account is not open in the wallet any more. Connect it again.', true);
      const can = (f: string) => !!w.features[f] && (!account.features || account.features.includes(f)), input = { account, transaction: tx, chain: 'solana:mainnet' };
      if (can('solana:signAndSendTransaction')) { const [o] = await (w.features['solana:signAndSendTransaction'] as { signAndSendTransaction(i: object): Promise<readonly { signature: Uint8Array }[]> }).signAndSendTransaction({ ...input, options: { preflightCommitment: 'confirmed' } }); return sent(o?.signature); }
      if (!can('solana:signTransaction')) throw new Plain(NO_BURN, true); const [o] = await (w.features['solana:signTransaction'] as { signTransaction(i: object): Promise<readonly { signedTransaction: Uint8Array }[]> }).signTransaction(input); return onlySigned(tx, new Uint8Array(o.signedTransaction)); }),
    // signing alone comes first: some wallets add a protection to a transaction nobody signed yet, and the key of the coin signs after that
    launchWith: (address, open, half) => starting(async () => {
      const account = [...last, ...w.accounts].find((a) => a.address === address); if (!account) throw new Plain('This account is not open in the wallet any more. Connect it again.', true); const can = (f: string) => !!w.features[f] && (!account.features || account.features.includes(f)), chain = 'solana:mainnet';
      if (can('solana:signTransaction')) { const [o] = await (w.features['solana:signTransaction'] as { signTransaction(i: object): Promise<readonly { signedTransaction: Uint8Array }[]> }).signTransaction({ account, transaction: open, chain }); return { raw: new Uint8Array(o.signedTransaction) }; }
      if (!can('solana:signAndSendTransaction')) throw new Plain(NO_LAUNCH, true); const [o] = await (w.features['solana:signAndSendTransaction'] as { signAndSendTransaction(i: object): Promise<readonly { signature: Uint8Array }[]> }).signAndSendTransaction({ account, transaction: half, chain, options: { preflightCommitment: 'confirmed' } }); return { sig: sent(o?.signature).sig }; }),
    signMany: (address, list) => starting(async () => {
      const account = [...last, ...w.accounts].find((a) => a.address === address); if (!account) throw new Plain('This account is not open in the wallet any more. Connect it again.', true); const f = w.features['solana:signTransaction'] as { signTransaction(...i: object[]): Promise<readonly { signedTransaction: Uint8Array }[]> } | undefined; if (!f || (account.features && !account.features.includes('solana:signTransaction'))) throw new Plain(NO_LAUNCH, true);
      const o = await f.signTransaction(...list.map((transaction) => ({ account, transaction, chain: 'solana:mainnet' }))); if (o?.length !== list.length) throw new Plain('The wallet did not sign everything. Nothing was launched.', true); return o.map((x) => new Uint8Array(x.signedTransaction)); }) };
}
function fromOld(w: Old, name: string): Wallet {
  return { name, icon: '',
    connect: () => guard(async () => { const r = (await w.connect()) as { publicKey?: { toString(): string } } | undefined, a = String(r?.publicKey ?? w.publicKey ?? ''); if (!isAddress(a)) throw new Error('no account'); return a; }),
    // Phantom answers {signature}, Solflare may answer the bare bytes. Not by instanceof: the bytes can come from another frame
    signMessage: (_, text) => guard(async () => { const r = await w.signMessage!(text, 'utf8'); return new Uint8Array('signature' in r ? r.signature : r); }),
    // the old way takes the whole transaction in base58 (docs.phantom.com, "Send a legacy transaction"). Solflare calls the same thing transaction
    burnWith: (_, tx) => asking(async () => { if (typeof w.request !== 'function') throw new Plain(NO_BURN, true); const t = b58(tx), r = (await w.request({ method: 'signAndSendTransaction', params: { message: t, transaction: t } })) as string | { signature?: string | Uint8Array } | null; return sent(typeof r === 'string' ? r : (r?.signature as string | undefined)); }),
    launchWith: (_, __, half) => starting(async () => { if (typeof w.request !== 'function') throw new Plain(NO_LAUNCH, true); const t = b58(half), r = (await w.request({ method: 'signAndSendTransaction', params: { message: t, transaction: t } })) as string | { signature?: string | Uint8Array } | null; return { sig: sent(typeof r === 'string' ? r : (r?.signature as string | undefined)).sig }; }) };
}
/** every wallet once: the new way first, the old ones only if their name is not there yet */
export function walletList(standard: Standard[], page: Page): Wallet[] {
  const l: Wallet[] = [], add = (k: object, f: () => Wallet) => { let w = made.get(k); if (!w) made.set(k, (w = f())); if (!l.some((q) => q.name.toLowerCase() === w.name.toLowerCase())) l.push(w); }, can = (w?: Old): w is Old => typeof w?.signMessage === 'function';
  for (const w of standard) if (usable(w)) add(w, () => fromStandard(w));
  const p = page.phantom?.solana, f = page.solflare, s = page.solana; if (can(p)) add(p, () => fromOld(p, 'Phantom')); if (can(f)) add(f, () => fromOld(f, 'Solflare'));
  if (can(s) && s !== f && s !== p) { const name = s.isSolflare ? 'Solflare' : s.isBackpack ? 'Backpack' : s.isPhantom ? 'Phantom' : ''; if (name || !l.length) add(s, () => fromOld(s, name || 'Solana wallet')); }
  return l;
}
const look = () => { const l = walletList(found, window as unknown as Page); if (l.length !== list.length || l.some((w, i) => w !== list[i])) { list = l; subs.forEach((f) => f()); } };
function begin() {
  if (begun || typeof window === 'undefined') return; begun = true;
  const api = Object.freeze({ register: (...l: Standard[]) => { for (const w of l) if (!found.includes(w)) found.push(w); look(); return () => { for (const w of l) { const i = found.indexOf(w); if (i >= 0) found.splice(i, 1); } look(); }; } });
  window.addEventListener('wallet-standard:register-wallet', (e) => { try { (e as CustomEvent<(a: typeof api) => void>).detail(api); } catch { /* a wallet that is broken is not in the list */ } });
  window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api })); look(); /* the old ones can come late */ for (const ms of [300, 1200, 3000]) setTimeout(look, ms); window.addEventListener('focus', look);
}
export function useWallets(): Wallet[] { const l = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => list, () => EMPTY); useEffect(begin, []); return l; }

// ---- the sign in
const heard = new Set<() => void>(); let raw: string | null = null, kept: Holder | null = null, memory: string | null = null, linked = false, /** the browser lost its key, as Safari does after a week */ noKey = false;
const change = () => heard.forEach((f) => f());
/** the sign in of this browser. null if there is none, it is older than 7 days, or the browser key it was made for is gone */
export function holder(): Holder | null {
  let t = memory; try { t = localStorage.getItem(KEEP) ?? memory; } catch { /* no storage: it lasts until the tab is closed */ }
  if (t !== raw) { raw = t; kept = null; try { const h = JSON.parse(t ?? 'null') as Holder | null; if (h && [h.wallet, h.key, h.sig, h.proof].every((v) => typeof v === 'string') && /^[0-9a-f]{32}$/.test(h.tag) && Number.isFinite(h.at)) kept = h; } catch { /* not ours */ } }
  return kept && Date.now() < kept.at + DAYS7 && (address() ? address() === kept.key : !noKey) ? kept : null;
}
function save(h: Holder | null) { memory = h && JSON.stringify(h); try { if (memory) localStorage.setItem(KEEP, memory); else localStorage.removeItem(KEEP); } catch { /* no storage */ } change(); }
/** tells when the sign in changed, here or in another window */
export function onHolder(f: () => void) { heard.add(f); if (!linked && typeof window !== 'undefined') { linked = true; window.addEventListener('storage', (e) => { if (e.key === KEEP || e.key === null) { if (!e.newValue) memory = null; change(); } }); void oldKey().then((k) => { noKey = !k; change(); }); } return () => { heard.delete(f); }; }
export function useHolder(): Holder | null { return useSyncExternalStore(onHolder, holder, () => null); }
/** the words the wallet signs, exactly as the server puts them together */
export const signText = (wallet: string, key: string, at: number) => `buildonfork.com checks that you hold $FORK.\n\nThis is only a signature. It moves nothing and costs nothing.\n\nWallet: ${wallet}\nBrowser key: ${key}\nTime: ${new Date(at).toISOString()}`;
async function send(h: Omit<Holder, 'tag' | 'amount'>, slug: string): Promise<Holder> { const { wallet, key, at, sig, proof } = h, r = (await post(`/c/${slug}/holder`, { wallet, key, at, sig, proof })) as { tag: string; amount: number }, full = { wallet, key, at, sig, proof, tag: String(r.tag), amount: Number(r.amount) }; save(full); return full; }
/** connects a wallet, lets it sign the sentence, and asks the server. Throws a plain sentence */
export async function signIn(w: Wallet, slug = 'fork'): Promise<Holder> {
  const key = (await theKey()).address, wallet = await w.connect(), at = Date.now(), sig = await w.signMessage(wallet, new TextEncoder().encode(signText(wallet, key, at))); if (sig.length !== 64) throw new Error(SILENT);
  return send({ wallet, key, at, sig: toB64(sig), proof: await signWords(`fork: my wallet is ${wallet} ${at}`) }, slug);
}
export function signOut(): void { save(null); }
/** sends the kept sign in once more, for a server that forgot it. When it is no good any more, it is gone and the person has to sign again */
export async function again(slug = 'fork'): Promise<Holder> { const h = holder(); if (!h) throw new Error('Sign in with your wallet first.'); try { /* the key of the browser may have become a new one since then, so it signs again. That needs no wallet */ return await send({ ...h, proof: await signWords(`fork: my wallet is ${h.wallet} ${h.at}`) }, slug); } catch (e) { if ((e as { status?: number }).status === 401) save(null); throw e; } }
