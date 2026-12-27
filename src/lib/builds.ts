'use client';
import { useEffect, useMemo } from 'react';
import { actIn, addedIn } from './added'; import { ask, callApp, chain, loaded, post, tell, useLive, watch, type Chain, type Tx } from './chains'; import { again, holder } from './holder'; import { fromHex } from './wire'; import { history } from '@/star/history';
/** What is being built: ideas, apps to try, votes about them. The list comes from Fork's server, the votes are counted from the blocks. Times are ms. */
export type Idea = { id: string; text: string; /** an X name somebody typed, or '' */ by: string; at: number; state: 'new' | 'open' | 'building' | 'no'; /** the slug of the app it became */ app?: string };
export type Build = { slug: string; name: string; by: string; idea: string; about: string; rules: string[]; id: string; /** fingerprints */ program: string; card: string; page: string | null; source: string; size: number; state: 'building' | 'try' | 'vote' | 'won' | 'lost' | 'live'; paused: boolean; /** what did not happen yet is missing */ times: { idea?: number; built?: number; try?: number; vote?: number; won?: number; lost?: number; live?: number }; poll: { n: number; /** the block */ opened: number; ends: number; yes: number; no: number; voters: number } | null; /** when it goes live */ at: number | null; /** the block it went live in */ block: number | null; chain: string };
export type Builds = { /** wait: not asked yet. off: Fork's server cannot be reached, what is here is the last answer */ net: 'wait' | 'on' | 'off'; min: { voters: number }; ideas: Idea[]; apps: Build[] };
const EMPTY: Builds = { net: 'wait', min: { voters: 10 }, ideas: [], apps: [] }; let now = EMPTY, going: Promise<void> | null = null, after: Promise<void> | null = null, last = 0;
/** asks the server now. While an older question is on its way, one more is asked after it, so the answer is never from before the call */
export function lookBuilds(): Promise<void> { if (going) return (after ??= going.then(() => { after = null; return lookBuilds(); })); return (going = look().finally(() => { going = null; })); }
async function look(): Promise<void> {
  last = Date.now();
  try { const b = (await (await ask('/builds')).json()) as Omit<Builds, 'net'>, next: Builds = { net: 'on', min: b.min ?? EMPTY.min, ideas: b.ideas ?? [], apps: b.apps ?? [] }; if (JSON.stringify(next) !== JSON.stringify(now)) { now = next; for (const a of next.apps) if (a.id) callApp(a.id, a.name); tell(); } }
  catch { if (now.net !== 'off') { now = { ...now, net: 'off' }; tell(); } }
}
export const buildsNow = () => now;
/** the list, asked for every 10 seconds while somebody looks, and every 2 seconds shortly before an app goes live */
export function useBuilds(): Builds { useLive(); useEffect(() => { const f = () => { const t = Date.now(), soon = now.apps.some((a) => a.state === 'won' && a.at !== null && a.at - t < 20e3); if (!document.hidden && t - last > (soon ? 2000 : 10e3)) void lookBuilds(); }; f(); const i = setInterval(f, 1000); return () => clearInterval(i); }, []); return now; }

// ---- ideas
const KEEP = 'fork-ideas'; let memory: Idea[] = [], read = false, asked = 0;
function mine(): Idea[] { if (!read && typeof window !== 'undefined') { read = true; try { const l = JSON.parse(localStorage.getItem(KEEP) ?? '[]') as Idea[]; if (Array.isArray(l)) memory = l.filter((i) => i && [i.id, i.text, i.by, i.state].every((v) => typeof v === 'string') && Number.isFinite(i.at)); } catch { /* no storage: it lasts until the tab is closed */ } } return memory; }
const save = (l: Idea[]) => { memory = l; try { localStorage.setItem(KEEP, JSON.stringify(l)); } catch { /* no storage */ } tell(); };
/** sends an idea to Fork. Throws a plain sentence */
export async function sendIdea(text: string, by = ''): Promise<Idea> {
  const t = text.trim(), name = by.trim().replace(/^@/, ''), size = [...t].length; if (!size) throw new Error('Write your idea first.'); if (size > 280) throw new Error('An idea has at most 280 letters.'); if (name && !/^[A-Za-z0-9_]{1,15}$/.test(name)) throw new Error('This is not an X name.');
  const r = (await post('/ideas', { text: t, by: name })) as { id: string; state: Idea['state'] }, i: Idea = { id: String(r.id), text: t, by: name, at: Date.now(), state: r.state }; save([i, ...mine()].slice(0, 50)); return i;
}
/** the ideas that were sent from this browser, newest first. Looks once a minute what became of them. Draws again with useBuilds() */
export function myIdeas(): Idea[] {
  const l = mine(), t = Date.now(); if (typeof window !== 'undefined' && l.length && t - asked > 60e3) { asked = t; void Promise.all(l.slice(0, 20).filter((i) => i.state !== 'no').map(async (i) => { try { const n = (await (await ask('/ideas/' + encodeURIComponent(i.id))).json()) as Idea; return n.state !== i.state || n.app !== i.app ? { ...i, state: n.state, app: n.app } : null; } catch { return null; } })).then((c) => { const by = new Map(c.flatMap((i) => (i ? [[i.id, i] as const] : []))); if (by.size) save(mine().map((i) => by.get(i.id) ?? i)); }); }
  return l;
}
/** tells Fork what is wrong with an app */
export async function report(app: string, why: string): Promise<void> { const t = why.trim(); if (!t) throw new Error('Write what is wrong.'); if ([...t].length > 280) throw new Error('At most 280 letters.'); await post('/report', { app, why: t }); }

// ---- the votes about new apps, counted from the blocks like ballot counts them
type Count = { n: number; /** the app id */ subject: string; opened: number; ends: number; yes: number; no: number; voters: number; tags: Map<string, boolean> };
/** only the counting. l: the actions in ballot, oldest first. What ballot refuses is never in a block */
export function countBallot(l: Tx[]): Map<number, Count> {
  const o = new Map<number, Count>(); let count = 0;
  for (const t of l) {
    const q = fromHex(String(t.data.hex)), v = new DataView(q.buffer); if (q[0] === 1 && q.length === 41) { if (q.every((b, i) => !i || !b)) continue; /* only names the keeper */ o.set(++count, { n: count, subject: String(t.data.hex).slice(2, 66), opened: t.n, ends: Number(v.getBigInt64(33, true)) * 1000, yes: 0, no: 0, voters: 0, tags: new Map() }); continue; }
    if (q[0] !== 2 || q.length !== 22 || q[5] > 1) continue; const p = o.get(v.getUint32(1, true)), tag = String(t.data.hex).slice(12), yes = q[5] === 1, old = p?.tags.get(tag); if (!p || old === yes) continue;
    if (old === undefined) p.voters++; else if (old) p.yes--; else p.no--; if (yes) p.yes++; else p.no++; p.tags.set(tag, yes);
  }
  return o;
}
const counted = new WeakMap<Tx[], { size: number; m: Map<number, Count> }>();
const counts = (x: Chain) => { const l = history(x, 'ballot-' + x.slug); let c = counted.get(l); if (c?.size !== l.length) counted.set(l, (c = { size: l.length, m: countBallot(l) })); return c.m; };
const home = (b: Pick<Build, 'chain'>) => chain(b.chain);
/** the count of a build's vote out of the blocks this browser has, newer than the server's list. null while they are not here */
export function pollNow(b: Build): { yes: number; no: number; voters: number; ends: number } | null { const x = home(b); if (!x || !b.poll) return null; watch(x); if (!loaded(x)) return null; const c = counts(x).get(b.poll.n); return c?.subject === b.id ? { yes: c.yes, no: c.no, voters: c.voters, ends: c.ends } : null; }
/** what the signed in holder of this browser voted: true = yes, null = nothing yet */
export function myVote(b: Build): boolean | null { const x = home(b), tag = holder()?.tag; if (!x || !b.poll || !tag) return null; watch(x); const c = counts(x).get(b.poll.n); return c?.subject === b.id ? (c.tags.get(tag) ?? null) : null; }
/** the bytes ballot wants: [2] number choice tag */
export function ballotVote(number: number, yes: boolean, tag: string): Uint8Array { const q = new Uint8Array(22); q[0] = 2; new DataView(q.buffer).setUint32(1, number, true); q[5] = yes ? 1 : 0; q.set(fromHex(tag), 6); return q; }
/** votes, or moves the vote. Gives back the block it went into, or throws a plain sentence */
export async function voteFor(b: Build, yes: boolean): Promise<number> {
  const h = holder(), x = home(b); if (!h) throw new Error('Sign in with your wallet first.'); if (!x) throw new Error('The chains can’t be reached right now. Try again in a moment.'); if (b.state !== 'vote' || !b.poll) throw new Error('There is no open vote about this app.');
  if (Date.now() >= b.poll.ends) throw new Error('This vote is over.'); if (myVote(b) === yes) throw new Error('You already chose this.'); if (!addedIn(x, 'ballot')) throw new Error('Votes about new apps are not open yet.');
  const { n } = b.poll, go = async (tag: string) => { const at = await actIn(x, 'ballot', ballotVote(n, yes, tag)); void lookBuilds(); return at; };
  // a server that started again may have forgotten the sign in: it gets the kept one, and then the vote once more
  try { return await go(h.tag); } catch (e) { if ((e as { status?: number }).status !== 401) throw e; return go((await again(x.slug)).tag); }
}
/** one build by its slug, the newest first */
export function useBuild(slug: string): Build | undefined { const b = useBuilds(); return useMemo(() => [...b.apps].reverse().find((a) => a.slug === slug), [b, slug]); }
