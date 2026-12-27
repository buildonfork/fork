'use client';
import { useSyncExternalStore } from 'react';
import { ask, begin, me, myKey, post } from './chains'; import { linkTo, oldKey, theKey } from './key'; import { NONE, freshAddress, joined, signerOf, type Signer } from './quantum';
import { CHAIN_SIDE, COIN, PLACES, SOLANA_SIDE, TOKEN, TOKEN22, give, move, once, write } from './layer'; import { b58, fromHex, message, toB64, toHex, unb58 } from './wire';
/** The page /layer2: what the server says about the test coin on its two sides, and the four things a person can do. See docs/LAYER2.md. Amounts are base units, as bigint. */
export type Side = 'solana' | 'chain';
export type Move = { side: Side; nonce: number; from: string; to: string; amount: bigint; /** the block it began in */ n: number; time: number; /** how many signers agree */ signed: number; /** the block it arrived in, 0 = not yet */ done: number; doneAt: number };
export type Layer = { coin: { name: string; ticker: string; mint: string }; solana: { slug: string; id: string }; chain: { slug: string; id: string }; locked: bigint; supply: bigint; coming: bigint; going: bigint; match: boolean; paused: boolean; /** nobody moves coins, so the signers are switched off on purpose. They are not lost */ resting: boolean; limit: { most: bigint; toChain: bigint; toSolana: bigint }; need: number; signers: { address: string; seen: number; up: boolean }[]; /** null: this browser has no key yet */ mine: { solana: bigint; chain: bigint; got: boolean } | null; /** newest first. Only those of this person, empty without a key */ moves: Move[] };
/** coins this browser sent to somebody on the chain. The server only lists what goes from one side to the other */
export type Given = { who: string; to: string; amount: string; n: number; time: number };
export type State = { s: 'wait' | 'on' | 'closed' | 'off'; d: Layer | null; /** the newest answers did not come, so what is shown is a bit old */ late: boolean; /** the answer of the server, word for word */ raw: string; given: Given[] };
export const other = (s: Side): Side => (s === 'solana' ? 'chain' : 'solana'), GIFT = 1000n * 10n ** BigInt(PLACES);

// ---- one action, only bytes: no clock, no network, no key
export type Wish = { side: Side; /** move: over to the other side. give: to somebody on the same side */ do: 'move' | 'give'; to: string; amount: bigint };
/** the transaction of Solana and the message that gets signed. The one-time address inside is made from exactly the number of the action */
export function build(chainId: Uint8Array, who: Uint8Array, number: bigint, mint: string, w: Wish): { inner: Uint8Array; words: Uint8Array } {
  const from = b58(who), here = w.side === 'solana', list = w.do === 'move' ? [move(here ? SOLANA_SIDE : CHAIN_SIDE, mint, from, w.to, w.amount, once(who, number))] : give(from, w.to, here ? mint : COIN, here ? TOKEN : TOKEN22, w.amount), inner = write(from, list, chainId);
  return { inner, words: message(chainId, who, number, 'solana', { tx: toHex(inner) }) };
}
/** the finished action: the place of the old signature stays empty, the transaction stands behind the message, the quantum-safe signature at the end covers its fingerprint */
export const wrap = (words: Uint8Array, inner: Uint8Array, seal: Uint8Array) => joined(Uint8Array.of(1), NONE, words, inner, seal);
/** the number of an action that is signed already */
export const numberOf = (act: Uint8Array) => new DataView(act.buffer, act.byteOffset, act.length).getBigUint64(189, true);

// ---- words
/** base units as people write them: 1,250 or 0.5 */
export function show(v: bigint): string { const u = 10n ** BigInt(PLACES), r = v % u; return (v / u).toLocaleString('en-US') + (r ? '.' + r.toString().padStart(PLACES, '0').replace(/0+$/, '') : ''); }
/** what somebody typed. A comma is a point: many phones only have the comma. null = not an amount */
export function parse(t: string): bigint | null { const m = /^(\d{1,12})?(?:[.,](\d{0,6}))?$/.exec(t.trim()); return !m || !(m[1] || m[2]) ? null : BigInt(m[1] ?? 0) * 10n ** BigInt(PLACES) + BigInt((m[2] ?? '').padEnd(PLACES, '0')); }
/** what is wrong with an address, '' = nothing */
export const badAddress = (t: string) => (unb58(t)?.length !== 32 ? 'This is not a full address. It has 32 to 44 letters and numbers.' : t === me() ? 'This is your own address.' : '');

// ---- memory
const subs = new Set<() => void>(), KEEP = 'fork-l2-given', FRIEND = 'fork-l2-friend', START: State = { s: 'wait', d: null, late: false, raw: '', given: [] };
let st = START, timer: ReturnType<typeof setTimeout> | undefined, asking = false, again = false, misses = 0, /** until then the page asks every second */ quick = 0, hooked = false;
const set = (p: Partial<State>) => { st = { ...st, ...p }; subs.forEach((f) => f()); };
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage: it lasts as long as the page */ } };
function given(): Given[] { try { const l = JSON.parse(stored(KEEP) ?? '[]') as Given[]; return Array.isArray(l) ? l.filter((g) => g && g.who === me() && /^\d+$/.test(g.amount) && unb58(String(g.to)) && Number.isFinite(g.n) && Number.isFinite(g.time)) : []; } catch { return []; } }
const N = (v: unknown) => BigInt(String(v ?? 0));
type Said = Pick<Layer, 'coin' | 'solana' | 'chain' | 'match' | 'paused' | 'need'> & Record<'locked' | 'supply' | 'coming' | 'going', string> & { on: boolean; resting?: boolean; limit: Record<'most' | 'toChain' | 'toSolana', string>; signers?: Layer['signers']; mine?: { solana: string; chain: string; got: boolean }; moves?: (Omit<Move, 'amount'> & { amount: string })[] };
function readLayer(o: Said): Layer { const { coin, solana, chain, limit, signers, mine, moves } = o;
  return { coin, solana, chain, locked: N(o.locked), supply: N(o.supply), coming: N(o.coming), going: N(o.going), match: o.match === true, paused: o.paused === true, resting: o.resting === true, limit: { most: N(limit.most), toChain: N(limit.toChain), toSolana: N(limit.toSolana) }, need: Number(o.need), signers: signers ?? [], mine: mine ? { solana: N(mine.solana), chain: N(mine.chain), got: !!mine.got } : null, moves: mine ? (moves ?? []).map((m) => ({ ...m, amount: N(m.amount) })) : [] }; }
const next = () => { clearTimeout(timer); if (subs.size && !document.hidden) timer = setTimeout(look, Date.now() < quick || st.d?.moves.some((m) => !m.done) ? 800 : 3000); };
/** asks once more, right now */
async function look(): Promise<void> {
  if (asking) { again = true; return; } asking = true; clearTimeout(timer);
  try {
    await oldKey(); const who = me(), raw = await (await ask('/l2' + (who ? '?who=' + who : ''))).text(); misses = 0;
    if (raw !== st.raw || st.late || st.s === 'off') { const o = JSON.parse(raw) as Said; set(o.on === true ? { s: 'on', d: readLayer(o), late: false, raw, given: given() } : { s: 'closed', d: null, late: false, raw }); }
  } catch (e) { /* one lost answer is nothing. A server that does not know the way is one where this is closed */ if ((e as { status?: number }).status === 404) set({ s: 'closed', d: null, raw: '' }); else if (++misses > 1 || !st.d) { if (st.d ? !st.late : st.s !== 'off') set(st.d ? { late: true } : { s: 'off' }); } } finally { asking = false; if (again) { again = false; void look(); } else next(); }
}
export const refresh = () => { misses = 0; return look(); };
const listen = (f: () => void) => { subs.add(f); if (!hooked) { hooked = true; document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else if (subs.size) void look(); }); } if (subs.size === 1) { begin(); void look(); } return () => { subs.delete(f); if (!subs.size) clearTimeout(timer); }; };
export const useLayer = (): State => useSyncExternalStore(listen, () => st, () => START);

// ---- doing
let signer: Promise<Signer> | null = null; const mine = () => (signer ??= theKey().then((k) => signerOf(unb58(k.address)!, k.seed, k.cert)).catch((e) => { signer = null; throw e; }));
/** the same note that src/lib/chains.ts makes: this chain knows the key of this browser */
const mark = (id: string, who: string) => `fork-key-${id.slice(0, 16)}-${who.slice(0, 16)}`;
/** signs one action and sends it. Answers with its block, or throws a plain sentence */
async function act(w: Wish): Promise<number> {
  const d = st.d; if (!d) throw new Error('The test can’t be reached right now. Try again in a moment.'); quick = Date.now() + 20e3; const who = await myKey(), { slug, id } = d[w.side], chainId = fromHex(id), s = await mine();
  // The action that brings the key along comes out of the one counter all actions of this browser share. This action takes the number right behind it, so its one-time address can be made before it is signed
  const link = await linkTo(chainId), { inner, words } = build(chainId, s.address, numberOf(link) + 1n, d.coin.mint, w), tx = toB64(wrap(words, inner, s.seal(words))), send = async (first: boolean) => (await post(`/c/${slug}/act`, { tx, ...(first && { link: toB64(link) }) })) as { n: number };
  const { n } = await (stored(mark(id, who)) ? send(false).catch((e) => { if ((e as { status?: number }).status === 409) return send(true); throw e; }) : send(true)); store(mark(id, who), '1'); quick = Date.now() + 20e3; await look(); return n;
}
/** 1,000 test coins on the Solana side, once a day */
export async function getCoins(): Promise<number> { const who = await myKey(); quick = Date.now() + 8e3; const { n } = (await post('/l2/coins', { who })) as { n: number }; await look(); return n; }
export const moveCoins = async (side: Side, amount: bigint) => act({ side, do: 'move', to: await myKey(), amount });
export async function giveCoins(to: string, amount: bigint): Promise<number> { const n = await act({ side: 'chain', do: 'give', to, amount }), l = [{ who: me(), to, amount: String(amount), n, time: Date.now() }, ...given()].slice(0, 20); store(KEEP, JSON.stringify(l)); set({ given: l }); return n; }
/** a second address, made up on the spot and kept in this browser. Nobody has a key for it */
let pal = ''; export function friend(): string { const had = pal || stored(FRIEND) || ''; if (unb58(had)?.length === 32) return (pal = had); pal = b58(freshAddress(crypto.getRandomValues(new Uint8Array(32)))); store(FRIEND, pal); return pal; }
/** what somebody else has on the chain */
export const hasOnChain = async (who: string): Promise<bigint> => N(((await (await ask('/l2?who=' + who)).json()) as { mine?: { chain: string } }).mine?.chain);
