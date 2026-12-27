'use client';
import { useEffect } from 'react';
import { ask, cardOf, claimed, cut, doAct, everyChain, fileOf, me, nameOf, newApp, seek, tell, touched, useLive, watch, type AddedRow, type Chain } from './chains'; import { appProgram, readCard, toHex, unb58, type Card } from './wire'; import { history } from '@/star/history'; import TUG from '../../chain/builds/out/tug-of-war/card.json';
/** The apps that came into a chain through a block: their cards, their state, and doing something in them. Names and words in a card come from strangers, so they are only ever shown as text. */
export { cardOf, fileOf } from './chains'; export type { Card } from './wire';
/** one row of Info.added. words: its card (rules, says, height, page ...), null while it is on its way */
export type Added = AddedRow & { readonly words: Card | null };
const kept = new WeakMap<AddedRow, Added>(), NONE: Added[] = [], lists = new WeakMap<AddedRow[], Added[]>();
/** the post was removed, and its card with it. The app goes on with the names and colors the chain still knows. The words are those of the app itself */
const lost = new WeakMap<object, Card>(), without = (t: NonNullable<Chain['tweet']>): Card => { let c = lost.get(t); if (!c) lost.set(t, (c = { ...(TUG as unknown as Card), idea: '', about: '', says: { 1: `pulled for ${t.sides[0]}`, 2: `pulled for ${t.sides[1]}` }, sides: t.sides, colors: t.colors })); return c; };
const whole = (x: Chain, r: AddedRow): Added => { let a = kept.get(r); if (!a) kept.set(r, (a = Object.defineProperty({ ...r }, 'words', { get: () => (x.tweet?.gone && x.tweet.card === r.card ? without(x.tweet) : cardOf(r.card)), enumerable: true }) as Added)); return a; };
/** the new apps of a chain, in the order they came. Call useLive() in the component */
export function addedOf(x: Chain | undefined): Added[] { const l = x?.added; if (!l) return NONE; let o = lists.get(l); if (!o) lists.set(l, (o = l.map((r) => whole(x!, r)))); return o; }
/** one new app, by its id or its slug */
export const addedIn = (x: Chain | undefined, id: string): Added | undefined => { const r = x && newApp(x, id); return r && whole(x, r); };
/** the app behind the address /apps/<slug>-<chain>. Both can hold a "-", so the chains that are there decide */
export function addedAt(at: string): { x: Chain; a: Added } | undefined { for (const x of everyChain()) if (at.endsWith('-' + x.slug)) { const slug = at.slice(0, -x.slug.length - 1), r = x.added?.findLast((q) => q.slug === slug); if (r) return { x, a: whole(x, r) }; } /* the chain of a post is not in the list: its game is looked for by the name of the chain */ if (at.startsWith('tug-of-war-')) seek(at.slice(11)); }
/** the part in front of -<chain>, the way doAct and history want it */
export const pathOf = (x: Chain, a: { slug: string }) => `${a.slug}-${x.slug}`;

export type AppState = { state: Uint8Array; /** the newest block */ block: number; /** ms of the newest block */ time: number };
type Kept = { state?: Uint8Array; block: number; time: number; busy: boolean; next: number; shown: AppState | null }; const states = new Map<string, Kept>();
/** the state of an app, null until it is here. Asked for again when a block had an action in this app */
export function stateNow(x: Chain, id: string): AppState | null {
  const a = newApp(x, id); if (!a) return null; const key = x.id + a.id; let k = states.get(key); if (!k) states.set(key, (k = { block: -1, time: 0, busy: false, next: 0, shown: null })); const s = k;
  if (!s.busy && Date.now() >= s.next && touched(x, a.id) > s.block) {
    s.busy = true; void ask(`/c/${x.slug}/app/${a.id}/state`).then(async (r) => { const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== a.size) throw new Error('This state has the wrong size.'); const block = Number(r.headers.get('x-block')); if (block >= s.block) Object.assign(s, { state: b, block, time: Number(r.headers.get('x-time')) }); if (touched(x, a.id) > s.block) s.next = Date.now() + 500; }).catch(() => { s.next = Date.now() + 3000; }).finally(() => { s.busy = false; s.shown = null; tell(); });
  }
  if (!s.state) return null; const block = Math.max(s.block, x.height), time = Math.max(s.time, x.lastTime); if (s.shown?.block !== block || s.shown.time !== time) s.shown = { state: s.state, block, time }; return s.shown;
}
export function useAppState(x: Chain | undefined, id: string): AppState | null { useLive(); useEffect(() => { if (!x) return; watch(x); const i = setInterval(() => { watch(x); tell(); }, 2000); return () => clearInterval(i); }, [x]); return x ? stateNow(x, id) : null; }

/** what an app says no with, in the words of its card */
export function whyNo(say: string, words: Pick<Card, 'no'> | null): string { const k = say.match(/^The app refused this action\. \((\d+)\)$/)?.[1]; return k === undefined ? say : words && Object.hasOwn(words.no, k) ? words.no[k] : 'The app did not take this action.'; }
/** does one action in a new app, signed by the key of this browser. Gives back its block, or throws a plain sentence */
export async function actIn(x: Chain, id: string, data: ArrayLike<number>): Promise<number> {
  const a = addedIn(x, id); if (!a) throw new Error('This app is not on this chain.'); if (a.paused) throw new Error('This app is paused.'); const q = Uint8Array.from(data); if (q.length < 1 || q.length > 127) throw new Error('An action has 1 to 127 bytes.');
  try { return await doAct(x, { app: pathOf(x, a), kind: 'new', data: { id: a.id, program: appProgram(a.id), hex: toHex(q) } }); }
  catch (e) { const words = a.words ?? (await fileOf(a.card).then(readCard, () => null)); throw Object.assign(new Error(whyNo(String((e as Error).message), words)), { status: (e as { status?: number }).status }); }
}
const people = new WeakMap<object, Set<string>>(), hexes = new Map<string, string>(), hexOf = (a: string) => { let h = hexes.get(a); if (!h) hexes.set(a, (h = toHex(unb58(a) ?? new Uint8Array(32)))); return h; };
/** everybody who did something in this app: key in hex -> claimed name, or a short address. The key of this browser is never in it */
export function namesFor(x: Chain, id: string): Record<string, string> { const a = newApp(x, id), o: Record<string, string> = {}; if (!a) return o; const l = history(x, pathOf(x, a)); let s = people.get(l); if (!s) people.set(l, (s = new Set(l.map((t) => t.from)))); for (const p of s) if (p !== me()) o[hexOf(p)] = nameOf(x, p); return o; }
/** how this browser is called on a chain: the claimed name, or a short address */
export const myNameOn = (x: Chain) => (me() ? claimed(x, me()) || cut(me()) : '');
