'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { CHAIN_URL } from './config'; import { address, linkTo, oldKey, sign, signStart, theKey } from './key'; import { PLACES, told } from './layer'; import { rightSeal } from './quantum'; import { appId, appProgram, b58, fromB64, fromHex, pollText, readAct, readBlock, readBlocks, readCard, toB64, toHex, unb58, type AnyKind, type Card, type Data, type Kind, type Raw } from './wire'; import { sha256Bytes } from './sha256'; import type { Tweet } from './this';
/** The only source of what the site shows. Everything comes from the chain server, block by block, and every block is checked for its hash and its parent before anybody sees it. Reading answers at once from memory; what is missing is fetched, and useLive() draws again when it is there. */
export type Links = { website?: string; x?: string; telegram?: string; discord?: string };
export const STARS = ['wall', 'crown', 'island', 'arena'] as const; export type Star = (typeof STARS)[number];
export type Template = Star | 'guestbook' | 'pixels' | 'chess' | 'polls' | 'leaderboard' | 'clicker' | 'trivia' | 'names';
export type Info = { /** the quantum-safe signatures: since which block, 0 = from the first one, how many keys, and the address that signs for Fork's server. null: not yet. See docs/QUANTUM.md */ quantum?: { since: number; keys: number; by: string } | null; /** up to which block Firedancer got the same as our engine, how many actions that were, and if it runs right now. bad: the block where they differ. See docs/FIREDANCER.md */ engines?: { on: boolean; upTo: number; actions: number; bad?: { n: number; time: number } }; /** the coin on Solana this chain was launched with */ coin?: { mint: string; pool: string; wallet: string; /** the coin it is paired with, when that is not SOL. See docs/PAIRS.md */ pair?: { slug: string; mint: string; name: string; ticker: string }; way?: { root: string; levels: { mint: string; low: number; table: string }[] }; shares?: { owners: string[]; nfts: string[]; keys: string[] } } | null; /** the coins that were launched on this chain, newest first */ coins?: { slug: string; name: string; ticker: string; mint: string; born: number }[]; /** a hard fork: on the new chain where it came from, on the old one the split that is going on. undefined = not open on this server. */ split?: { id: string; from?: string; block?: number; state?: string; at?: number } | null; slug: string; name: string; ticker: string; message: string; by: string; born: number; blockTime: 1 | 2 | 5; free: number; apps: string[]; colors: number; parent: { slug: string; block: number; hash: string } | null; /** the chain id, hex */ id: string; /** the exact JSON text the id is made from */ settings: string; height: number; hash: string; lastTime: number; status: 'live' | 'asleep'; people: number; today: number; actions: number; about: string; pic?: string | null; links?: Links | null; /** holders of $FORK make the blocks of this chain. The fields after it are only there then */ holders?: boolean; /** the coin on Solana */ mint?: string; /** whole coins somebody needs */ min?: number; /** blocks */ madeBy?: { holders: number; fork: number }; /** makers right now */ online?: number; /** the coin that is the gas of this chain. price (of one action) and burned are base units */ gas?: Gas | null; /** the apps that came in through a block, in the order they came */ added?: AddedRow[]; /** the post this chain was made of, read from the card of its first app. */ tweet?: Tweet | null };
/** a new app on a chain. id, program, card: fingerprints in hex. vote: its poll in ballot, 0 = put in by Fork without a vote. block: the one it came in with */
export type AddedRow = { i: number; id: string; slug: string; name: string; by: string; program: string; card: string; size: number; vote: number; block: number; paused: boolean };
export type Gas = { mint: string; price: string; decimals: number; burned: string; burns: number };
export type Chain = Omit<Info, 'apps' | 'pic' | 'links'> & { /** ids like crown-fork */ apps: string[]; pic?: string; links?: Links; mine?: boolean };
export type App = { id: string; name: string; template: Template; about: string; chain: string; by: string; people: number; kind: Template };
export type Tx = { /** the signature */ id: string; n: number; i: number; /** the address that signed it */ from: string; /** the claimed name, "you", or a short address */ who: string; app: string; kind: string; say: string; data: Data };
export type SBlock = Omit<Raw, 'txs' | 'ok'> & { txs: Tx[] };

// ---- the apps
const ABOUT: Record<Template, [string, string]> = { wall: ['The Wall', 'The coin’s picture in 4,096 tiles. Everyone repaints a few.'], crown: ['The Crown', 'One crown, one holder. Anyone can take it.'], island: ['The Island', 'Claim a field, build on it, team up with your neighbors.'], arena: ['The Arena', 'Chess with a ladder. The leader wears a crown.'], guestbook: ['Guestbook', 'Leave a line that stays.'], pixels: ['Pixel wall', 'One small grid, one tile at a time.'], chess: ['Chess', 'Play anyone on the chain.'], polls: ['Polls', 'Ask one question. Everybody answers once.'], leaderboard: ['Leaderboard', 'Scores, kept in order.'], clicker: ['Counter', 'One shared number.'], trivia: ['Trivia', 'Short questions, one try.'], names: ['Names', 'Claim a name on this chain.'] };
export const TEMPLATES = Object.keys(ABOUT) as Template[], isStar = (t: string): t is Star => (STARS as readonly string[]).includes(t), templateInfo = (t: Template) => ABOUT[t];
/** the apps that run today */
export const READY: Template[] = ['crown', 'wall'];
/** still in development */
export const soon = (t: Template | AnyKind) => t !== 'new' && t !== 'apps' && t !== 'keys' && t !== 'solana' && t !== 'vote' && t !== 'fuel' && t !== 'crown' && t !== 'wall' && t !== 'names';

// ---- memory
type Wait = { tx: Tx; block: number };
type Rec = { x: Chain; blocks: Map<number, SBlock>; /** every action of this chain, oldest first */ acts: Tx[]; at: Map<number, Tx[]>; ids: Set<string>; /** the actions are complete up to this block. -1: not asked yet */ upto: number; seen: number; asking: Promise<void> | null; pages: Map<number, number>; want: number; live: EventSource | null; /** when the line said something for the last time */ heard: number; /** no new line before this moment */ hold: number; names: Map<string, string>; /** votes that were opened, oldest first */ opens: Tx[]; /** the action that said which coin is the gas */ gas?: Tx; /** the first thing Fork did with new apps */ first?: Tx; /** the quantum-safe key of every address, out of the blocks */ keys: Map<string, Uint8Array>; /** the newest block with an action in a new app, by the address of the app */ touched: Map<string, number>; /** what may be an opened vote in ballot, oldest first */ asked: { program: string; subject: string; n: number; i: number }[]; pend: Wait[]; bad: string };
const recs = new Map<string, Rec>(); let order: string[] = [], state: 'wait' | 'on' | 'off' = 'wait', ver = 0, going = false;
const subs = new Set<() => void>(); let due = false;
/** many changes in one moment are one redraw */
export const tell = () => { if (due) return; due = true; setTimeout(() => { due = false; ver++; subs.forEach((f) => f()); }, 30); };
const listen = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** draws the component again when something arrived. The number changes with it, for useMemo */
export function useLive(): number { const v = useSyncExternalStore(listen, () => ver, () => 0); useEffect(begin, []); return v; }
export const net = () => state;
export const now = () => Date.now();
/** what went wrong while checking this chain, if anything did */
export const trouble = (x: Chain) => recs.get(x.slug)?.bad ?? '';

// ---- the server
const OFF = 'The chains can’t be reached right now. Try again in a moment.';
/** the answer of the server, or a plain sentence as an Error with the status in it */
export async function ask(path: string, init?: RequestInit): Promise<Response> {
  let r: Response; try { r = await fetch(CHAIN_URL + path, { cache: 'no-store', ...init, signal: AbortSignal.timeout(15000) }); } catch { throw new Error(OFF); }
  if (r.ok) return r; let say = ''; try { say = String((await r.json()).error ?? ''); } catch { /* not a sentence */ } throw Object.assign(new Error(say || OFF), { status: r.status });
}
const bytes = async (path: string) => new Uint8Array(await (await ask(path)).arrayBuffer());
export const post = (path: string, body: unknown) => ask(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const ids = new Map<string, string>(), idOf = (a: AddedRow) => { const k = a.program + a.card; let id = ids.get(k); if (!id) ids.set(k, (id = appId(a.program, a.card))); return id; };
/** the new apps the server names, without those whose id does not stand for their files */
const rows = (l?: AddedRow[]) => { const o = (l ?? []).filter((a) => [a?.id, a?.program, a?.card].every((h) => /^[0-9a-f]{64}$/.test(h)) && idOf(a) === a.id).map((a) => ({ ...a, slug: String(a.slug), name: String(a.name), by: String(a.by), paused: !!a.paused })); return o.length ? o : undefined; };
/** puts an answer of the server into memory. A chain stays the same object for as long as the page is open */
function put(i: Info, /** it stands in the list of the server */ listed = true): Rec {
  const old = recs.get(i.slug), { apps, pic, links, added, ...rest } = i, next = { ...rest, added: rows(added), apps: apps.map((a) => a + '-' + i.slug), pic: pic ?? old?.x.pic, links: links ?? undefined, mine: !!address() && i.by === address() };
  if (old && old.x.id === i.id) { const keep = old.live && old.live.readyState === 1 && old.x.height > 0 ? { height: Math.max(old.x.height, 0), hash: old.x.hash, lastTime: old.x.lastTime } : null; if (JSON.stringify(old.x) !== JSON.stringify({ ...old.x, ...next, ...keep })) { Object.assign(old.x, next, keep); tell(); } if (old.upto >= 0 && old.seen !== i.actions) void actions(old); else if (old.upto >= 0 && !keep) old.upto = Math.max(old.upto, i.height); old.seen = i.actions; return old; }
  old?.live?.close(); const r: Rec = { x: next as Chain, blocks: new Map(), acts: [], at: new Map(), ids: new Set(), upto: -1, seen: i.actions, asking: null, pages: new Map(), want: 0, live: null, heard: 0, hold: 0, names: new Map(), keys: new Map(), opens: [], touched: new Map(), asked: [], pend: [], bad: '' }; recs.set(i.slug, r); if (listed && !order.includes(i.slug)) order.push(i.slug); tell(); return r;
}
let last = 0, busy = false;
async function refresh() {
  if (busy) return; busy = true; last = Date.now();
  try { let l = (await (await ask(recs.size ? '/chains?slim' : '/chains')).json()) as Info[]; if (l.some((i) => recs.get(i.slug)?.x.id !== i.id)) l = await (await ask('/chains')).json(); /* the pictures only come along when there is a new chain */ order = l.map((i) => i.slug); for (const s of recs.keys()) if (!order.includes(s) && !ones.has(s)) { recs.get(s)!.live?.close(); recs.delete(s); } l.forEach((i) => put(i)); if (state !== 'on') { state = 'on'; tell(); } askOnes(); } catch { if (state !== 'off') { state = 'off'; tell(); } } finally { busy = false; }
}
// ---- chains that are not in the list, like those made of a post: each one is asked for by its name, while a page uses it
type One = { users: number; at: number; busy: boolean; /** the server said there is no such chain */ none: boolean }; const ones = new Map<string, One>(), oneOf = (slug: string) => { let o = ones.get(slug); if (!o) ones.set(slug, (o = { users: 0, at: 0, busy: false, none: false })); return o; };
const isSlug = (t: string) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(t);
async function askOne(slug: string, o: One) {
  o.busy = true; o.at = Date.now();
  try { const i = (await (await ask('/c/' + slug)).json()) as Info; if (!order.includes(slug)) put(i, false); }
  catch (e) { /* only a 404 means there is none. Everything else is asked again */ if ((e as { status?: number }).status === 404 && !order.includes(slug)) { o.none = true; recs.get(slug)?.live?.close(); recs.delete(slug); tell(); } } finally { o.busy = false; }
}
function askOnes() { if (state !== 'on' || document.hidden) return; const t = Date.now(); for (const [slug, o] of ones) { const r = recs.get(slug); if (!order.includes(slug) && !o.busy && !o.none && t - o.at > (r ? 5000 : 2000) && (!r || o.users > 0 || t - r.want < 10e3)) void askOne(slug, o); } }
/** a page uses this chain, also when it is not in the list. Gives back how to stop */
export function hold(slug: string): () => void { if (!isSlug(slug)) return () => {}; const o = oneOf(slug); o.users++; if (o.none) { o.none = false; o.at = 0; tell(); } askOnes(); return () => { o.users--; }; }
/** asks for a chain that may not be in the list, without holding it */
export function seek(slug: string): void { if (isSlug(slug) && !recs.has(slug) && !ones.has(slug)) { oneOf(slug); askOnes(); } }
/** true when there is surely no chain with this name */
export const noSuch = (slug: string) => !isSlug(slug) || !!ones.get(slug)?.none;
/** only a few chains can be followed block by block at the same time: the browser allows six open lines */
const LINES = 3, QUIET = 45e3;
/** the page is back on the screen: lines that were quiet for longer than a block takes are opened again */
const back = () => { if (document.hidden) return; const t = Date.now(); for (const r of recs.values()) if (r.live && r.x.status === 'live' && t - r.heard > 12e3) { r.live.close(); r.live = null; } last = 0; tick(); };
function tick() {
  const t = Date.now(); if (t - last > (state === 'on' ? 5000 : 3000) && !document.hidden) void refresh(); if (state !== 'on') return; askOnes();
  const l = [...recs.values()], on = l.filter((r) => r.live), next = l.filter((r) => !r.live && t > r.hold && t - r.want < 3000).sort((a, b) => b.want - a.want);
  // an iPhone can keep a dead line that looks open: a chain that is awake is never quiet for 45 seconds
  for (const r of on) if (r.x.status === 'live' && t - r.heard > QUIET) { r.live!.close(); r.live = null; } else if (r.live!.readyState === 2 || (t - r.want > 60e3 && r.x.status === 'live')) { if (r.live!.readyState === 2) r.hold = t + 4000 + Math.random() * 4000; r.live!.close(); r.live = null; }
  for (const r of next) { let open = l.filter((q) => q.live); if (open.length >= LINES) { const q = open.sort((a, b) => a.want - b.want)[0]; if (t - q.want < 4000) break; q.live!.close(); q.live = null; open = open.slice(1); } follow(r); }
}
/** starts loading. Safe to call as often as you like */
export function begin() { if (going || typeof window === 'undefined') return; going = true; void refresh(); void oldKey().then((k) => { if (k) mine(); }); setInterval(tick, 700); document.addEventListener('visibilitychange', back); window.addEventListener?.('pageshow', back); }
export const retry = () => { begin(); state = 'wait'; tell(); void refresh(); };
const mine = () => { for (const r of recs.values()) r.x.mine = r.x.by === address(); tell(); };

function follow(r: Rec) {
  const s = (r.live = new EventSource(`${CHAIN_URL}/c/${r.x.slug}/live`)); r.heard = Date.now();
  s.addEventListener('hello', (e) => { r.heard = Date.now(); const i = JSON.parse((e as MessageEvent).data) as Info; const from = r.x.height; Object.assign(r.x, { height: i.height, hash: i.hash, lastTime: i.lastTime, status: i.status, people: i.people, today: i.today, actions: i.actions, madeBy: i.madeBy, online: i.online, engines: i.engines, quantum: i.quantum }); r.seen = i.actions; void load(r, Math.max(firstOwn(r.x), i.height - 119, Math.min(from, i.height)), i.height); void actions(r); tell(); });
  s.addEventListener('block', (e) => { r.heard = Date.now(); try { const b = readBlock(fromB64((e as MessageEvent).data)), fresh = b.n > r.x.height; if (!keep(r, b)) return; r.x.status = 'live'; if (fresh && r.x.madeBy) { const { holders, fork } = r.x.madeBy; r.x.madeBy = b.maker ? { holders: holders + 1, fork } : { holders, fork: fork + 1 }; } if (r.blocks.get(b.n)?.txs.some((t) => t.kind === 'apps')) last = 0; /* a new app: its row comes with the next answer of the server */ said(r, 'block', { n: b.n, maker: b.maker }); if (r.upto === b.n - 1) { gather(r, b); r.upto = b.n; } else if (r.upto >= 0 && r.upto < b.n) void actions(r); if (b.n - 1 >= firstOwn(r.x) && !r.blocks.has(b.n - 1)) void load(r, Math.max(firstOwn(r.x), b.n - 200), b.n - 1); } catch (q) { wrong(r, String((q as Error).message)); } });
  s.addEventListener('engines', (e) => { try { r.x.engines = JSON.parse((e as MessageEvent).data); tell(); } catch { /* not for us */ } });
  s.addEventListener('quantum', (e) => { try { r.x.quantum = JSON.parse((e as MessageEvent).data); tell(); } catch { /* not for us */ } });
  for (const k of ['turn', 'thrown'] as const) s.addEventListener(k, (e) => { try { said(r, k, JSON.parse((e as MessageEvent).data)); } catch { /* not for us */ } });
}
type Ear = (kind: 'block' | 'turn' | 'thrown', d: Record<string, unknown>) => void; const ears = new Map<string, Set<Ear>>();
const said = (r: Rec, kind: Parameters<Ear>[0], d: Record<string, unknown>) => ears.get(r.x.slug)?.forEach((f) => f(kind, d));
/** hears what the open line of a chain says about who makes the blocks. Gives back how to stop */
export function hear(slug: string, f: Ear): () => void { const l = ears.get(slug) ?? new Set(); ears.set(slug, l.add(f)); return () => { l.delete(f); }; }
const wrong = (r: Rec, say: string) => { r.bad = say; tell(); return false; };
/** takes a block only if its hash is right and it hangs on the block before it */
function keep(r: Rec, b: Raw, tipToo = true): boolean {
  if (!b.ok) return wrong(r, `Block ${num(b.n)} has a hash that does not fit.`); const a = r.blocks.get(b.n - 1), z = r.blocks.get(b.n + 1), parent = b.n === firstOwn(r.x) ? r.x.id : a?.hash;
  if ((parent && parent !== b.parent) || (z && z.parent !== b.hash)) return wrong(r, `Block ${num(b.n)} does not hang on the block before it.`);
  if (!r.blocks.has(b.n)) { r.blocks.set(b.n, { n: b.n, time: b.time, parent: b.parent, receipts: b.receipts, state: b.state, hash: b.hash, raw: b.raw, maker: b.maker, seal: b.seal, txs: toTxs(r, b) }); if (r.blocks.size > 8000) { let k = 2000; for (const n of r.blocks.keys()) { if (n < r.x.height - 1000) r.blocks.delete(n); if (!--k) break; } } }
  if (tipToo && b.n >= r.x.height) Object.assign(r.x, { height: b.n, hash: b.hash, lastTime: b.time }); tell(); return true;
}
/** fetches blocks and checks them */
async function load(r: Rec, from: number, to: number) { try { for (let a = from; a <= to; a += 2000) for (const b of readBlocks(await bytes(`/c/${r.x.slug}/blocks?from=${a}&to=${Math.min(to, a + 1999)}`))) if (!keep(r, b)) return; } catch (e) { if ((e as Error).message !== OFF) wrong(r, (e as Error).message); } }
const PAGE = 200;
/** asks for the blocks around n, once */
function need(r: Rec, n: number) { const p = Math.floor(n / PAGE), t = Date.now(); if (t - (r.pages.get(p) ?? 0) < 4000) return; r.pages.set(p, t); void load(r, Math.max(firstOwn(r.x), p * PAGE), Math.min(r.x.height, p * PAGE + PAGE - 1)); }
/** fetches all blocks that have actions, from the last one we know */
function actions(r: Rec): Promise<void> {
  return (r.asking ??= (async () => { try { const h = r.x.height; let top = Math.max(h, r.upto); for (let from: string | null = String(Math.max(firstOwn(r.x), r.upto + 1)); from; ) { const a = await ask(`/c/${r.x.slug}/actions?from=${from}`); from = a.headers.get('x-next'); for (const b of readBlocks(new Uint8Array(await a.arrayBuffer()))) { if (!b.ok) { wrong(r, `Block ${num(b.n)} has a hash that does not fit.`); return; } gather(r, b); top = Math.max(top, b.n); } } r.upto = Math.max(r.upto, top); tell(); } catch { /* asked again with the next answer of the server */ if (r.upto < 0) r.want = 0; } finally { r.asking = null; } })());
}
function gather(r: Rec, b: Raw) {
  if (r.at.has(b.n)) return; const l = r.blocks.get(b.n)?.txs ?? toTxs(r, b); if (!l.length) return; r.at.set(b.n, l); times.set(r.x.id + b.n, b.time);
  for (const raw of b.txs) if (raw.length > 3000) { const a = readAct(raw); if (a?.pub && !r.keys.has(who58(a.from))) r.keys.set(who58(a.from), a.pub); }
  // a new key is written into the chain with somebody's first action. It is no action of its own, so no list and no number has it, only its block
  const did = l.filter((t) => t.kind !== 'keys');
  for (const t of did) { r.acts.push(t); r.ids.add(t.id); if (t.kind === 'names') r.names.set(t.from, String(t.data.name)); else if (t.kind === 'vote' && t.data.open) { r.opens.push(t); r.opens.sort(older); } else if (t.kind === 'fuel' && t.data.gas) r.gas ??= t; else if (t.kind === 'apps') r.first ??= t; else if (t.kind === 'new') { const p = String(t.data.program), h = String(t.data.hex); r.touched.set(p, Math.max(r.touched.get(p) ?? 0, t.n)); if (opensVote(h)) { r.asked.push({ program: p, subject: h.slice(2, 66), n: t.n, i: t.i }); r.asked.sort(older); } } } if (did.length && r.acts.length > did.length && r.acts[r.acts.length - did.length - 1].n > b.n) r.acts.sort((p, q) => p.n - q.n || p.i - q.i); r.pend = r.pend.filter((p) => !r.ids.has(p.tx.id)); tell();
}
const times = new Map<string, number>(), addr = new Map<string, string>(), who58 = (b: Uint8Array) => { const k = String.fromCharCode(...b); let a = addr.get(k); if (!a) addr.set(k, (a = b58(b))); return a; };
const older = (a: { n: number; i: number }, b: { n: number; i: number }) => a.n - b.n || a.i - b.i;
/** the vote that was open at this place of the chain. A fork goes on with the one its parent had */
function openAt(x: Chain, at: { n: number; i: number }): Tx | undefined { const l = recs.get(x.slug)?.opens ?? []; for (let i = l.length - 1; i >= 0; i--) if (older(l[i], at) < 0) return l[i]; const p = above(x); return p && openAt(p.x, { n: Math.min(at.n, x.parent!.block + 1), i: at.n > x.parent!.block ? -1 : at.i }); }
/** Fork's own key: on a chain of the holders nobody else can open a vote, and nobody else can add fuel */
function forksKey(x: Chain): string { const r = recs.get(x.slug), own = r?.opens[0]?.from ?? r?.gas?.from ?? r?.first?.from; if (own) return own; const p = above(x); return p ? forksKey(p.x) : ''; }
// ---- new apps
/** a file by its fingerprint. Throws a plain sentence if it is not there, or is not the one the fingerprint stands for */
export async function fileOf(print: string): Promise<Uint8Array> { const b = new Uint8Array(await (await ask('/file/' + print, { cache: 'default' })).arrayBuffer()); if (toHex(sha256Bytes(b)) !== print) throw new Error('This file is not the one its fingerprint stands for.'); return b; }
const cards = new Map<string, { card: Card | null; at: number; bad?: boolean }>();
/** the card with this fingerprint, or null while it is on its way */
export function cardOf(print: string): Card | null {
  const had = cards.get(print); if (had && (had.card || had.bad || Date.now() - had.at < 5000)) return had.card; const c: { card: Card | null; at: number; bad?: boolean } = { card: null, at: Date.now() }; cards.set(print, c);
  void fileOf(print).then((b) => { c.card = readCard(b); c.bad = !c.card; tell(); }).catch(() => { /* asked again later */ }); return null;
}
/** a new app of this chain, by its id, its slug (a newer version has the same one, then the newest counts) or the address of its program. A fork has those its parent had */
export function newApp(x: Chain, by: string): AddedRow | undefined { const a = x.added?.findLast((q) => q.id === by || q.slug === by || (by.length === 64 && addressOf(q.id) === by)); if (a) return a; const p = above(x), b = p && newApp(p.x, by); return b && b.block <= x.parent!.block ? b : undefined; }
const places = new Map<string, string>(), addressOf = (id: string) => { let p = places.get(id); if (!p) places.set(id, (p = appProgram(id))); return p; };
/** the newest block of this chain with an action in this app, 0 if there is none here */
export const touched = (x: Chain, id: string): number => recs.get(x.slug)?.touched.get(addressOf(id)) ?? 0;
const called = new Map<string, string>();
/** remembers how an app is called that is not on a chain yet, so a vote about it can be put into words */
export const callApp = (id: string, name: string) => { if (called.get(id) !== name) { called.set(id, name); tell(); } };
/** [1] subject ends. With only zeros it opens nothing, see docs/BUILD.md */
const opensVote = (h: string) => h.length === 82 && h.startsWith('01') && !/^010+$/.test(h);
/** the apps the votes in ballot were about, oldest first. Vote number 1 is the first */
function subjects(x: Chain, program: string): string[] { const of = (s: string, most = Infinity) => recs.get(s)?.asked.filter((q) => q.program === program && q.n <= most).map((q) => q.subject) ?? []; return x.parent ? [...of(x.parent.slug, x.parent.block), ...of(x.slug)] : of(x.slug); }
const about = (x: Chain, id?: string) => (id && (newApp(x, id)?.name ?? called.get(id))) || 'a new app';
/** an action in a new app, in the words of its card */
function didNew(d: Data, x: Chain): string {
  const a = newApp(x, String(d.program)), h = String(d.hex); if (!a) return 'used a new app';
  if (a.slug === 'ballot') { if (/^010{80}$/.test(h)) return 'became the keeper of Ballot'; if (opensVote(h)) return `opened a vote: ${about(x, h.slice(2, 66))}`; if (h.length === 44 && h.startsWith('02')) { const q = fromHex(h); return `voted ${q[5] === 1 ? 'yes' : 'no'} on ${about(x, subjects(x, addressOf(a.id))[new DataView(q.buffer).getUint32(1, true) - 1])}`; } }
  const says = cardOf(a.card)?.says, k = String(parseInt(h.slice(0, 2), 16)); return says && Object.hasOwn(says, k) ? says[k] : `used ${a.name}`;
}
const DID: Record<AnyKind, (d: Data, x: Chain, at: { n: number; i: number }) => string> = { crown: () => 'took The Crown', wall: (d) => `painted tile ${d.x}, ${d.y} on The Wall`, names: (d) => `took the name ${d.name}`, vote: (d, x, at) => { if (d.open) return `opened a vote: ${pollText(d).question}`; const o = openAt(x, at); return `voted for ${(o && pollText(o.data).choices[Number(d.choice)]) ?? `choice ${Number(d.choice) + 1}`}`; }, fuel: (d, x) => { if (d.gas) return `made $${x.ticker} the gas of this chain`; const n = actionsFor(x, String(d.amount)); return n ? `added fuel for ${num(n)} ${n === 1 ? 'action' : 'actions'}` : 'added fuel'; }, apps: (d, x) => (d.add ? `added ${d.name}${d.by === 'Fork' ? '' : `, an idea by ${d.by}`}` : `${d.pause ? 'paused' : 'started'} ${about(x, String(d.id))}${d.pause ? '' : ' again'}`), keys: (d) => (d.switch ? 'gave this chain quantum-safe signatures' : 'brought a quantum-safe key'), solana: (d) => { if (d.open) return 'opened Solana’s programs on this chain'; const t = told(fromHex(String(d.tx))), n = t && num(Number(t.amount) / 10 ** PLACES); return !t ? 'prepared the test' : t.does === 'move' ? `moved ${n} TEST to the other side` : t.does === 'arrive' ? `brought ${n} TEST over from the other side` : t.does === 'give' ? `sent ${n} TEST` : `gave out ${n} TEST`; }, new: didNew };
/** what one action costs on this chain, in base units. 0n: it has no gas */
function priceOf(x: Chain): bigint { const p = x.gas?.price ?? recs.get(x.slug)?.gas?.data.price; if (p) return BigInt(p); const a = above(x); return a ? priceOf(a.x) : 0n; }
/** how many whole actions these base units pay for */
export const actionsFor = (x: Chain, amount: string): number => { const p = priceOf(x); return p ? Number(BigInt(amount) / p) : 0; };
/** who did it, as people see it: Fork writes the fuel into a block, but it was somebody's burn */
const whose = (from: string, d: Data) => (d.burn ? String(d.key) : from);
/** one action the way pages want it. Names may be known later than the action, so they are looked up when they are read */
function toTx(r: Rec, id: string, from: string, kind: AnyKind, data: Data, n: number, i: number): Tx { return { id, n, i, from, get app() { return `${(kind === 'new' && newApp(r.x, String(data.program))?.slug) || kind}-${r.x.slug}`; }, kind, data, get who() { return data.gas || kind === 'apps' ? 'Fork' : nameOf(r.x, whose(from, data)); }, get say() { const born = kind === 'names' && r.x.coins?.find((c) => c.mint === from); return born ? `$${born.ticker} was launched here` : `${this.who} ${DID[kind](data, r.x, { n, i })}`; } }; }
/** the actions of a block. New keys stand at the end: pages show the first action as what happened in it */
const toTxs = (r: Rec, b: Raw): Tx[] => r.at.get(b.n) ?? b.txs.flatMap((raw, i) => { const a = readAct(raw); return a ? [toTx(r, b58(a.sig), who58(a.from), a.kind, a.data, b.n, i)] : []; }).sort((p, q) => Number(p.kind === 'keys') - Number(q.kind === 'keys'));

// ---- reading
/** the first block a chain made itself. A fork shares everything before it with its parent */
export const firstOwn = (x: Chain) => (x.parent ? x.parent.block + 1 : 1);
export const height = (x: Chain) => x.height;
export const chain = (slug: string): Chain | undefined => recs.get(slug)?.x;
export const allChains = (): Chain[] => order.flatMap((s) => recs.get(s)?.x ?? []);
/** those too that are not in the list, as far as a page asked for them */
export const everyChain = (): Chain[] => [...recs.values()].map((r) => r.x);
const above = (x: Chain) => { if (!x.parent) return; const p = recs.get(x.parent.slug); /* the parent may be a chain that is not in the list */ if (!p && state === 'on' && isSlug(x.parent.slug)) oneOf(x.parent.slug); return p; };
/** says that somebody is looking at this chain, so its blocks come in live */
export const watch = (x: Chain) => { const r = recs.get(x.slug); if (r) { r.want = Date.now(); if (r.upto < 0 && going) void actions(r); } };
/** a block, or undefined while it is on its way */
export function block(x: Chain, n: number): SBlock | undefined { const r = recs.get(x.slug); if (!r || n < 1 || n > x.height) return; if (n < firstOwn(x)) { const p = above(x); return p && block(p.x, n); } watch(x); const b = r.blocks.get(n); if (!b) need(r, n); return b; }
/** the newest blocks that are here, newest first */
export const lastBlocks = (x: Chain, k: number): SBlock[] => { const o: SBlock[] = []; watch(x); for (let n = x.height; n > 0 && n > x.height - k; n--) { const b = block(x, n); if (b) o.push(b); } return o; };
export function txs(x: Chain, n: number): Tx[] { const r = recs.get(x.slug); if (!r) return []; if (n < firstOwn(x)) { const p = above(x); return p ? txs(p.x, n) : []; } return r.at.get(n) ?? r.blocks.get(n)?.txs ?? (n > r.upto ? (block(x, n)?.txs ?? []) : []); }
/** every action up to the newest block, oldest first, with those a fork got from its parent */
export function allTxs(x: Chain): Tx[] { const r = recs.get(x.slug); if (!r) return []; if (r.upto < 0 && going) void actions(r); const p = above(x); return p ? [...allTxs(p.x).filter((t) => t.n <= x.parent!.block), ...r.acts] : r.acts; }
/** true when the actions of this chain are here */
export const loaded = (x: Chain): boolean => { const r = recs.get(x.slug), p = above(x); return !!r && r.upto >= 0 && (!p || loaded(p.x)); };
/** finds an action by its signature, or by the beginning of it */
export const findTx = (x: Chain, id: string): Tx | undefined => { const l = allTxs(x); return l.find((t) => t.id === id) ?? (id.length > 5 ? l.find((t) => t.id.startsWith(id)) : undefined); };
/** when a block was made. A close guess until the block is here */
export function timeOf(x: Chain, n: number): number { const p = above(x); if (p && n < firstOwn(x)) return timeOf(p.x, n); const t = recs.get(x.slug)?.blocks.get(n)?.time ?? times.get(x.id + n); if (t) return t; if (n < x.height) block(x, n); return Math.max(x.born, x.lastTime - (x.height - n) * x.blockTime * 1000); }
export const childrenOf = (x: Chain) => allChains().filter((q) => q.parent?.slug === x.slug);
/** people today first, then actions */
export const ranking = () => allChains().sort((a, b) => b.today - a.today || b.actions - a.actions || a.born - b.born);
/** the newest things that happened anywhere */
export const events = () => allChains().filter((x) => x.actions > 0).slice(0, 12).flatMap((x) => { allTxs(x); return (recs.get(x.slug)?.acts ?? []).slice(-7).map((t) => ({ x, t, time: timeOf(x, t.n) })); }).sort((a, b) => b.time - a.time).slice(0, 7);
/** the name somebody claimed on a chain, "" if none */
export function claimed(x: Chain, from: string): string { const r = recs.get(x.slug), own = r?.names.get(from); if (own) return own; const p = above(x); return p ? (allTxs(p.x).find((t) => t.kind === 'names' && t.from === from && t.n <= x.parent!.block)?.data.name as string) ?? '' : ''; }
/** how somebody is called on a chain */
export const nameOf = (x: Chain, from: string) => (from === address() ? 'you' : from && from === forksKey(x) ? 'Fork' : claimed(x, from) || cut(from));
/** who made a block: 'you', a claimed name, a short key, or Fork (its server) */
export const makerName = (x: Chain, b: { maker: string }) => (b.maker ? nameOf(x, b.maker) : 'Fork');
export const app = (id: string): App | undefined => { const i = id.indexOf('-'), t = id.slice(0, i) as Template, x = chain(id.slice(i + 1)); if (!x || !ABOUT[t] || !x.apps.includes(id)) return; return { id, name: ABOUT[t][0], template: t, kind: t, about: ABOUT[t][1], chain: x.slug, get by() { return nameOf(x, x.by); }, get people() { return new Set(allTxs(x).filter((q) => q.kind === t).map((q) => q.from)).size; } }; };

// ---- doing
/** the address of the visitor, "" while there is no key yet */
export const me = () => address();
export const myKey = async (): Promise<string> => { const had = address(), k = await theKey(); if (!had) mine(); return k.address; };
/** signed, but not in a block yet */
export const pendingOf = (x: Chain): Tx[] => recs.get(x.slug)?.pend.map((p) => ({ ...p.tx, n: Math.max(p.block, x.height + 1) })) ?? [];
/** actions the visitor did today, counted from the blocks (a day begins at midnight UTC). The first ones are free, those after them used fuel. What Fork itself does with fuel and new apps is not counted */
export function usedToday(x: Chain): number { const m = address(); if (!m) return 0; const day = Math.floor(Date.now() / 864e5); let k = recs.get(x.slug)?.pend.length ?? 0; const l = allTxs(x); for (let i = l.length - 1; i >= 0; i--) { if (l[i].from !== m || l[i].kind === 'fuel' || l[i].kind === 'apps') continue; if (Math.floor(timeOf(x, l[i].n) / 864e5) < day) break; k++; } return k; }
/** signs one action with the visitor's key and sends it. An action in a new app: kind 'new', data {id, program, hex}, see actIn in added.ts. Answers with the block it went into, or throws a plain sentence */
export async function doAct(x: Chain, a: { app: string; kind?: string; say?: string; data: Data }): Promise<number> {
  const r = recs.get(x.slug), kind = (a.kind === 'new' ? 'new' : a.app.split('-')[0]) as AnyKind; if (!r) throw new Error(OFF); if (soon(kind)) throw new Error('This app is in development.');
  watch(x); const from = await myKey();
  if (x.gas && loaded(x) && usedToday(x) >= x.free) { let n = 1; try { n = ((await (await ask(`/c/${x.slug}/fuel?key=${from}`)).json()) as { actions: number }).actions; } catch { /* the chain decides */ } if (n < 1) throw new Error(`Your ${x.free} free actions for today are used up, and there is no fuel left. Burn $${x.ticker} for fuel, or come back tomorrow.`); }
  const how = !!x.quantum, one = await sign(fromHex(x.id), kind as Kind, a.data, how), id = b58(how ? sha256Bytes(one.message) : one.tx.subarray(1, 65)), p: Wait = { block: x.height + 1, tx: toTx(r, id, from, kind, a.data, x.height + 1, 0) }; r.pend.push(p); tell();
  const drop = () => { r.pend = r.pend.filter((q) => q !== p); tell(); };
  const send = async (link: boolean) => (await post(`/c/${x.slug}/act`, { tx: toB64(one.tx), ...(link && { link: toB64(one.link()) }) })) as { n: number };
  try {
    // the first action on a chain brings the key along. The server says so if it does not know the key after all
    const { n } = await (how && !linked(x, from) ? send(true) : send(false).catch(async (e) => { if (how && (e as { status?: number }).status === 409) return send(true); if (!how && (e as { status?: number }).status === 409) { const i = (await (await ask('/c/' + x.slug)).json()) as Info; if (i.quantum) { x.quantum = i.quantum; drop(); return { n: await doAct(x, a) }; } } throw e; })); if (how) known(x, from); p.block = n; for (let i = 0; i < 20 && !r.ids.has(id); i++) { await new Promise((ok) => setTimeout(ok, 150)); if (i % 6 === 5) await actions(r); } drop(); return n; } catch (e) { drop(); throw e; }
}
const mark = (x: Chain, a: string) => `fork-key-${x.id.slice(0, 16)}-${a.slice(0, 16)}`, linked = (x: Chain, a: string) => { if (keyOf(x, a)) return true; try { return !!localStorage.getItem(mark(x, a)); } catch { return false; } }, known = (x: Chain, a: string) => { try { localStorage.setItem(mark(x, a), '1'); } catch { /* the key is sent once more */ } };
/** the quantum-safe key of an address on this chain, out of its blocks. A fork has those its parent had */
export function keyOf(x: Chain, a: string): Uint8Array | undefined { const own = recs.get(x.slug)?.keys.get(a); if (own) return own; const p = above(x); return p && keyOf(p.x, a); }
/** makes sure that this browser's key is on the chain, for people who make blocks */
export async function bringKey(x: Chain): Promise<void> { if (!x.quantum) return; const a = await myKey(); await post(`/c/${x.slug}/act`, { link: toB64(await linkTo(fromHex(x.id))) }); known(x, a); }
/** Checks in this browser who signed for a block of a quantum-safe chain. at: the block with the signature, which can be a later one of the same maker. null: it could not be checked */
export async function sealFor(x: Chain, b: SBlock): Promise<{ at: number; right: boolean } | null> {
  if (!x.quantum || b.n < x.quantum.since) return null; const { sealedBy } = (await (await ask(`/c/${x.slug}/block/${b.n}`)).json()) as { sealedBy?: number }; if (!sealedBy || sealedBy < b.n || sealedBy > b.n + 64) return null;
  let last: Raw | null = null; for (const q of readBlocks(await bytes(`/c/${x.slug}/blocks?from=${b.n}&to=${sealedBy}`))) { if (!q.ok || q.maker !== b.maker || (last ? q.parent !== last.hash : q.hash !== b.hash)) return { at: sealedBy, right: false }; last = q; } if (last?.n !== sealedBy || last.seal !== 'new') return null;
  if (!loaded(x)) await actions(recs.get(x.slug)!); const maker = b.maker || x.quantum.by, pub = keyOf(x, maker), at = unb58(maker); return pub && at ? { at: sealedBy, right: await rightSeal({ raw: last.raw, hash: fromHex(last.hash) }, fromHex(x.id), at, pub) } : null;
}
export type Form = { name: string; slug: string; ticker: string; message: string; about?: string; blockTime: 1 | 2 | 5; free: number; pic?: string; links?: Links; parent?: { slug: string; block: number } };
/** a chain the server started just now, by its slug */
export async function openChain(slug: string): Promise<Chain> { begin(); const i = (await (await ask('/c/' + slug)).json()) as Info, r = put(i, !i.tweet); r.want = Date.now(); void actions(r); tell(); return r.x; }
/** starts a real chain. Throws a plain sentence if the server says no */
export async function startChain(f: Form, /** the coin it was launched with */ mint?: string): Promise<Chain> { begin(); const i = (await post(mint ? '/coin/start' : '/chains', { ...(mint && { mint }), ...f, ...(await signStart(f.slug, f.name, f.message)) })) as Info, apart = recs.has(i.slug) && !order.includes(i.slug), r = put(i); if (!apart) order = [i.slug, ...order.filter((s) => s !== i.slug)]; r.want = Date.now(); void actions(r); tell(); return r.x; }

// ---- words
export const num = (n: number) => n.toLocaleString('en-US');
export const pct = (n: number) => (n > 0 ? '↑ +' : n < 0 ? '↓ −' : '') + Math.abs(n).toFixed(1) + '%';
export const ago = (t: number, from = now()) => { const s = Math.max(0, Math.round((from - t) / 1000)); return s < 2 ? 'now' : s < 60 ? s + ' s ago' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 172800 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' days ago'; };
export const clock = (t: number) => new Date(t).toISOString().slice(11, 19);
export const cut = (a: string, k = 4) => (a.length <= 2 * k + 1 ? a : a.slice(0, k) + '…' + a.slice(-k));
