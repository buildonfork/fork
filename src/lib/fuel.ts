'use client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { DECIMALS, buildBurn, findOnSolana, fuelWords, readBurn, sendRaw, solana } from './burn'; import { allTxs, ask, me, myKey, num, post, useLive, type Chain } from './chains'; import { FEW, NO_SOL, burnTrouble, surelyNot, type Wallet } from './holder'; import { fromB64, toB64 } from './wire'; import { BRAND } from './brand';
/** Fuel: the coin is burned on Solana by its owner's wallet, and the chain counts it for the key of this browser. A burn cannot be undone, so nothing here ever asks the wallet twice, and no burn that may have gone out is forgotten. See docs/FUEL.md. */
/** ready: looking at the balance. wallet: the wallet asks the person. solana: waiting until Solana has finished it. block: it goes into a block. done */
export type Step = 'ready' | 'wallet' | 'solana' | 'block' | 'done';
export type OnStep = (step: Step, sig?: string) => void;
export type Fuel = { /** base units, as text */ left: string; /** whole actions */ actions: number; /** base units, as text */ burned: string };
export type Pending = { /** '' = the wallet was asked, and it is not clear yet if the burn went out. resume(x, '') finds out */ sig: string; slug: string; wallet: string; key: string; /** whole coins, 0 = not known */ coins: number; at: number; /** the server refused it for good, with this sentence */ error?: string };
export type Done = { /** the block */ n: number; /** actions this burn is good for */ actions: number };
/** what may be burned at once, in whole coins */
export const MIN = 100, MOST = 100_000, OFFERS = [1000, 5000, 10_000] as const;
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), nothing = () => {};
const FAR = 'Solana can’t be reached right now.', UNCLEAR = 'It is not clear yet if your last burn went out. Nothing new is burned until that is known. Try again in a minute.', LATER = 'Solana has not finished your burn yet. It is not lost: this page looks for it again on your next visit.', NOT_OUT = 'Your last burn did not go out. Nothing was burned.';

// ---- what is not in a block yet. In localStorage, so a closed page loses nothing
type Kept = Pending & { words: string; /** base units */ amount: string; /** the last block height of Solana it can go into, 0 = not known */ until: number; /** signed, for a wallet that does not send. base64 */ raw?: string };
const KEEP = 'fork-burns', subs = new Set<() => void>(), NONE: Pending[] = []; let memory = '[]', text = '', shown = NONE;
const tell = () => subs.forEach((f) => f());
function kept(): Kept[] { let t = memory; try { t = localStorage.getItem(KEEP) ?? memory; } catch { /* no storage: it lasts until the tab is closed */ } try { const l = JSON.parse(t) as Kept[]; return Array.isArray(l) ? l.filter((p) => p && [p.sig, p.slug, p.wallet, p.key, p.words, p.amount].every((v) => typeof v === 'string') && Number.isFinite(p.at)) : []; } catch { return []; } }
function save(l: Kept[]) { memory = JSON.stringify(l); try { localStorage.setItem(KEEP, memory); } catch { /* no storage */ } tell(); }
const same = (a: Kept, b: Kept) => a.sig === b.sig && a.slug === b.slug && (!!a.sig || a.at === b.at), drop = (p: Kept) => save(kept().filter((q) => !same(p, q)));
/** puts `next` where `old` was, or at the end. A signature is there only once */
const put = (next: Kept, old?: Kept) => save([...kept().filter((q) => !same(next, q) && !(old && same(old, q))), next]);
/** burns of this browser that are not in a block yet, oldest first */
export function pendingBurns(): Pending[] { const l = kept(), t = JSON.stringify(l); if (t !== text) { text = t; shown = l.map(({ sig, slug, wallet, key, coins, at, error }) => ({ sig, slug, wallet, key, coins, at, ...(error ? { error } : {}) })); } return shown; }
/** the same, and draws again when it changes, here or in another tab */
export function usePending(): Pending[] { return useSyncExternalStore((f) => { subs.add(f); window.addEventListener('storage', f); return () => { subs.delete(f); window.removeEventListener('storage', f); }; }, pendingBurns, () => NONE); }
/** takes a burn off the list that the server refused for good */
export function forget(sig: string): void { save(kept().filter((p) => p.sig !== sig || !p.error)); }

// ---- the fuel on this browser's key
const fuels = new Map<string, Fuel>(), asked = new Map<string, number>(); let turn = 0;
async function look(x: Chain, key: string): Promise<void> { const id = x.id + key, t = ++turn; asked.set(id, t); try { const f = (await (await ask(`/c/${x.slug}/fuel?key=${key}`)).json()) as Fuel; if (asked.get(id) !== t) return; fuels.set(id, { left: String(f.left), actions: Number(f.actions), burned: String(f.burned) }); tell(); } catch { /* asked again later */ } }
/** null: this chain has no gas, there is no key yet, or it is not known yet */
export function useFuel(x: Chain): Fuel | null {
  const v = useLive(), key = me(), gas = !!x.gas, mine = useMemo(() => (key ? allTxs(x).reduce((n, t) => n + Number(t.from === key || t.data.key === key), 0) : 0), [x, key, v]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!gas || !key) return; void look(x, key); const i = setInterval(() => { if (!document.hidden) void look(x, key); }, 30e3); return () => clearInterval(i); }, [x, key, gas, mine]);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => (gas && key ? (fuels.get(x.id + key) ?? null) : null), () => null);
}

// ---- finding out
const height = () => solana<number>('getBlockHeight', [{ commitment: 'finalized' }]);
/** some more blocks, for a node that is behind another one */
const SPARE = 50;
const fromLost = (x: Chain, wallet: string, sig: string, time: number): Kept => ({ sig, slug: x.slug, wallet, key: '', coins: 0, at: time || Date.now(), words: '', amount: '', until: 0 });
async function lostOnes(x: Chain, wallet: string): Promise<{ sig: string; time: number }[]> { const { burns } = (await (await ask(`/c/${x.slug}/lost?wallet=${wallet}`)).json()) as { burns: { sig: string; time: number }[] }, have = new Set(kept().map((p) => p.sig)); return burns.filter((b) => !have.has(b.sig)); }
/** The wallet was asked and nobody knows what came of it. Looks until the burn is found, or until Solana cannot take it any more. null = it never went out */
async function settle(x: Chain, p: Kept): Promise<Kept | null> {
  for (;;) {
    let over: boolean, l: { sig: string; time: number }[]; try { over = p.until ? (await height()) > p.until + SPARE : Date.now() - p.at > 300e3; l = await lostOnes(x, p.wallet); } catch { throw new Error(UNCLEAR); }
    let blind = ''; for (const { sig, time } of l) { let f; try { f = await findOnSolana(sig); } catch { /* not readable now */ } if (!f || f === 'old') { blind ||= sig; continue; } const b = readBurn(f.raw); if (b?.words === p.words && b.amount === p.amount) { const next = { ...p, sig }; put(next, p); return next; } put(fromLost(x, p.wallet, sig, time)); }
    // it cannot go out any more. A burn that is there but cannot be read here is taken for this one: rather look too often than burn twice
    if (over) { if (blind) { const next = { ...p, sig: blind }; put(next, p); return next; } drop(p); return null; } await pause(5000);
  }
}
/** burns of this wallet that are not in a block yet, from the server. They are put with the pending ones */
export async function lostBurns(x: Chain, wallet: string): Promise<Pending[]> { const l = await lostOnes(x, wallet); for (const b of l) put(fromLost(x, wallet, b.sig, b.time)); return pendingBurns().filter((p) => l.some((b) => b.sig === p.sig)); }

/** tells the server about a burn until it is in a block */
async function follow(x: Chain, p: Kept, onStep: OnStep): Promise<Done> {
  const t0 = Date.now(), raw = p.raw && fromB64(p.raw); let far = '', ended = false; onStep('solana', p.sig);
  for (let i = 0; Date.now() - t0 < 180e3; i++) {
    try {
      const r = (await post(`/c/${x.slug}/burn`, { sig: p.sig })) as { state: string; n: number; key: string; actions: number }; far = '';
      if (r.state === 'done') { drop(p); void look(x, r.key); if (me() && me() !== r.key) void look(x, me()); onStep('done', p.sig); return { n: Number(r.n), actions: Number(r.actions) }; }
    } catch (e) { const s = (e as { status?: number }).status ?? 0; far = (e as Error).message; if (s >= 400 && s < 500 && ![404, 408, 429].includes(s)) { put({ ...p, error: far }); throw e; } }
    // a wallet that only signs: it is sent again as long as it can still go in. The same transaction can never count twice on Solana
    if (raw && i % 5 === 4 && !ended) void sendRaw(raw).catch(nothing);
    if (!ended) try { const [s] = (await solana<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>('getSignatureStatuses', [[p.sig]])).value; if (s?.confirmationStatus === 'finalized' && !s.err) { ended = true; onStep('block', p.sig); } } catch { /* the server asks as well */ }
    await pause(2000);
  }
  if (far) throw new Error(`${far} Your burn is not lost: this page tries again on your next visit.`);
  // only a young one: the public addresses forget old transactions, and then "not there" says nothing
  if (!ended && p.until && Date.now() - p.at < 12 * 3600e3) try { if ((await height()) > p.until + SPARE) { const [s] = (await solana<{ value: unknown[] }>('getSignatureStatuses', [[p.sig], { searchTransactionHistory: true }])).value; if (s === null) { drop(p); throw new Gone('Solana did not take this burn. Nothing was burned.'); } } } catch (e) { if (e instanceof Gone) throw e; }
  throw new Error(LATER);
}
class Gone extends Error {}
const running = new Map<string, Promise<Done>>();
/** once per burn, however often it is called */
function once(x: Chain, p: Kept, onStep: OnStep): Promise<Done> { const id = x.slug + p.sig; let r = running.get(id); if (!r) running.set(id, (r = follow(x, p, onStep).finally(() => running.delete(id)))); return r; }

// ---- doing
let busy = false; const BUSY = 'A burn is already going on, here or in another tab. Finish that one first.';
/** one at a time in this whole browser */
async function alone<T>(f: () => Promise<T>): Promise<T> {
  if (busy) throw new Error(BUSY); busy = true;
  try { const locks = typeof navigator === 'undefined' ? undefined : navigator.locks; return locks ? ((await locks.request('fork-burn', { ifAvailable: true }, async (l) => { if (!l) throw new Error(BUSY); return f(); })) as T) : await f(); } finally { busy = false; }
}
/** takes up a burn that was not finished. sig '' = the one nobody knows about. Throws a plain sentence */
export async function resume(x: Chain, sig: string, onStep: OnStep = nothing): Promise<Done> {
  if (!sig) return alone(async () => { const p = kept().find((q) => !q.sig && q.slug === x.slug); if (!p) throw new Error('There is no burn to look for.'); onStep('solana'); const found = await settle(x, p); if (!found) throw new Error(NOT_OUT); return once(x, found, onStep); });
  let p = kept().find((q) => q.sig === sig && q.slug === x.slug); if (!p) put((p = fromLost(x, '', sig, Date.now()))); return once(x, p, onStep);
}
let asksKeep = false;
/** Burns whole coins and gives the fuel to the key of this browser. Asks the wallet exactly once. Throws a plain sentence */
export function burn(x: Chain, wallet: Wallet, coins: number, onStep: OnStep = nothing): Promise<Done> {
  return alone(async () => {
    const gas = x.gas; if (!gas) throw new Error(`${x.name} has no gas. Actions on it are free.`); if (!Number.isInteger(coins) || coins < MIN || coins > MOST || coins % MIN) throw new Error(`Choose a whole multiple of ${MIN}, at most ${num(MOST)}.`); /* never another coin than the one written into this site, whatever the server says */ if (gas.decimals !== DECIMALS || (x.slug === 'fork' && gas.mint !== BRAND.mint)) throw new Error('This coin can’t be burned here.');
    onStep('ready'); const here = kept().filter((p) => p.slug === x.slug && !p.error), dark = here.find((p) => !p.sig);
    // an earlier try nobody knows about comes first. If it did go out, it is what this press gets
    if (dark) { onStep('solana'); const found = await settle(x, dark); if (found) return once(x, found, onStep); onStep('ready'); }
    if (here.some((p) => p.sig)) throw new Error('Your last burn is still on its way into a block. Wait for it before you burn more.');
    const key = await myKey(), amount = BigInt(coins) * 10n ** BigInt(DECIMALS); if (!asksKeep) { asksKeep = true; try { void navigator.storage?.persist?.().catch(nothing); } catch { /* not in this browser */ } }
    const from = await wallet.connect(), b = (await (await ask(`/c/${x.slug}/burn?wallet=${from}`)).json()) as { account: string; amount: string; all: string; blockhash: string; until: number };
    if (!b.account || BigInt(b.amount) < amount) throw new Error(b.account && BigInt(b.all) >= amount ? 'Your coins lie in several accounts of this wallet, and no single one has enough. Burn less, or put them together first.' : FEW);
    let lamports = Infinity; try { lamports = (await solana<{ value: number }>('getBalance', [from, { commitment: 'confirmed' }])).value; } catch { /* the wallet looks too */ } if (lamports < 5000) throw new Error(NO_SOL);
    const words = fuelWords(x, key), tx = buildBurn({ wallet: from, account: b.account, mint: gas.mint, amount, blockhash: b.blockhash, words }), p: Kept = { sig: '', slug: x.slug, wallet: from, key, coins, at: Date.now(), words, amount: String(amount), until: Number(b.until) || 0 };
    put(p); onStep('wallet'); let ended = false;
    // the signature is written down before anything else, even when the wallet answers after we stopped waiting
    const answer = wallet.burnWith(from, tx).then((r) => { const next: Kept = { ...p, sig: r.sig, at: Date.now(), ...(r.raw ? { raw: toB64(r.raw) } : {}) }; if (!ended || !r.raw) put(next, p); return next; }), patience = pause(240e3).then(() => null); answer.catch(nothing);
    let mine: Kept | null; try { mine = await Promise.race([answer, patience]); if (!mine) throw burnTrouble(null); } catch (e) { ended = true; if (surelyNot(e)) { drop(p); throw e; } onStep('solana'); mine = await settle(x, p); if (!mine) throw new Error(`${(e as Error).message} Nothing was burned.`); }
    if (mine.raw) try { await sendRaw(fromB64(mine.raw)); } catch (e) { const t = burnTrouble(e); if (surelyNot(t)) { drop(mine); throw t; } /* sent again while we wait */ }
    return once(x, mine, onStep);
  });
}
