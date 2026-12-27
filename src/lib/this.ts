import { useCallback, useEffect, useRef, useState } from 'react'; import { ask as call, post } from './chains'; import type { Wallet } from './holder'; import { readBlocks, toB64 } from './wire';
/** Fork This: a post on X becomes its own small chain. */
export type Post = { id: string; url: string; author: string; handle: string; /** ms */ time: number; text: string; /** true: only the start, the rest is on X */ cut: boolean; /** at most 2, loaded from X */ pics: string[] };
type Mark = { sides: [string, string]; colors: [string, string]; /** fingerprint of the card */ card: string; block: 1 };
export type LivePost = Post & Mark & { gone: false };
/** what the server says about the post of a chain. gone: the post was removed, the chain goes on */
export type Tweet = LivePost | (Mark & { gone: true });
export type Card = { slug: string; name: string; ticker: string; /** ms */ at: number; people: number; height: number; /** '' = no coin yet */ coin: string; tweet: Tweet };
export type Wall = { /** handle of the bot, '' = it is not on */ bot: string; total: number; list: Card[]; /** ask for older ones with before=next, 0 = that was all */ next: number };
export type Made = { slug: string; name: string; fresh: boolean };
export type OwnerCard = Card & { hidden: boolean };
export type Ask = { slug: string; text: string; from: string; at: number };
export type OwnerLook = { list: OwnerCard[]; asks: Ask[]; spend: { day: string; usd: number; what: Record<string, number> }; bot: { on: boolean; handle: string } };
export type OwnerDo = 'hide' | 'show' | 'wipe' | 'done';

export const FROM = 'Made from a public post. The author has nothing to do with it.', REMOVED = 'The post was removed.';
const statusOf = (e: unknown) => (e as { status?: number } | null)?.status ?? 0;
/** the number of the post in a link to X, '' = this is not one. x.com, twitter.com, mobile., with or without https and what comes behind the number */
export function postId(link: string): string { return link.trim().match(/^(?:https?:\/\/)?(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\/(?:i\/(?:web\/)?status|[A-Za-z0-9_]{1,20}\/status(?:es)?)\/(\d{1,20})(?:[/?#].*)?$/i)?.[1] ?? ''; }

/** newest first, 30 at a time. Throws with status 404 while it is closed on the server */
export const wall = async (before = 0, n = 0): Promise<Wall> => (await call('/this' + (before ? `?before=${before}` : n ? `?n=${n}` : ''))).json() as Promise<Wall>;
/** takes 2 to 10 seconds. Throws a plain sentence */
export async function forkPost(url: string): Promise<Made> {
  if (!postId(url)) throw new Error('This is not a link to a post on X.');
  try { return (await post('/this', { url: url.trim() })) as Made; } catch (e) { throw Object.assign(new Error(statusOf(e) === 404 ? 'Posts can’t be forked right now.' : (e as Error).message), { status: statusOf(e) }); }
}
/** the words of a post, asked by the browser itself from X's own open address for embeds. Only so that the person sees the post while the server works. null = no answer in time */
export async function peek(url: string): Promise<Post | null> {
  const id = postId(url); if (!id) return null;
  try {
    const r = await fetch(`https://publish.x.com/oembed?omit_script=1&dnt=1&url=${encodeURIComponent(`https://x.com/i/status/${id}`)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(3500) }); if (!r.ok) return null; const j = (await r.json()) as { html: string; author_name: string; author_url: string; url: string };
    // a document made by DOMParser runs nothing. Only its text is taken
    const d = new DOMParser().parseFromString(j.html, 'text/html'), t = d.querySelector('p'); if (!t) return null; t.querySelectorAll('br').forEach((b) => b.replaceWith('\n')); const handle = j.author_url.split('/').pop() ?? '', big = BigInt(id);
    return { id, url: j.url, author: j.author_name, handle, time: big > 29700859247n ? Number(big >> 22n) + 1288834974657 : Date.parse(`${[...d.querySelectorAll('a')].pop()?.textContent ?? ''} UTC`) || 0, text: (t.textContent ?? '').replace(/(\s*(https:\/\/t\.co\/\w+|pic\.(twitter|x)\.com\/\w+))+\s*$/, '').trim(), cut: false, pics: [] };
  } catch { return null; }
}
/** the hash of block 1, read from the block itself and checked. '' = it is not there yet */
export async function firstHash(slug: string): Promise<string> { try { for (const b of readBlocks(new Uint8Array(await (await call(`/c/${slug}/blocks?from=1&to=1`)).arrayBuffer()))) if (b.n === 1 && b.ok) return b.hash; } catch { /* asked again */ } return ''; }
/** the post of one chain */
export const tweetOf = async (slug: string): Promise<Tweet | null> => { try { return ((await (await call(`/c/${slug}`)).json()) as { tweet?: Tweet }).tweet ?? null; } catch { return null; } };
/** somebody wants a post to go */
export const ask = (slug: string, text: string, from: string): Promise<{ ok: true }> => post(`/this/${slug}/ask`, { text, from }) as Promise<{ ok: true }>;

// ---- the owner
export const ownerText = (at: number) => `fork: open the owner page ${at}`;
/** the wallet signs one sentence, the pass is good for an hour */
export async function ownerPass(w: Wallet): Promise<string> { const wallet = await w.connect(), at = Date.now(), sig = await w.signMessage(wallet, new TextEncoder().encode(ownerText(at))); return ((await post('/this/owner', { wallet, at, sig: toB64(sig) })) as { pass: string }).pass; }
export const ownerLook = (pass: string): Promise<OwnerLook> => post('/this/owner/look', { pass }) as Promise<OwnerLook>;
export const ownerSet = (pass: string, slug: string, what: OwnerDo): Promise<{ ok: true }> => post('/this/owner/set', { pass, slug, do: what }) as Promise<{ ok: true }>;

// ---- the live wall
export type WallNow = { /** wait: not answered yet, none: closed on the server */ state: 'wait' | 'on' | 'off' | 'none'; bot: string; total: number; list: Card[]; next: number; /** slugs that came in while the page was open */ fresh: Set<string>; more: () => Promise<void>; now: () => Promise<void> };
const EVERY = 5000;
/** asks every 5 seconds while the page is seen. n: only the newest few, and less often */
export function useWall(n = 0): WallNow {
  const [v, set] = useState<Omit<WallNow, 'more' | 'now'>>({ state: 'wait', bot: '', total: 0, list: [], next: 0, fresh: new Set() }), r = useRef(v), keep = useCallback((n: typeof v) => { r.current = n; set(n); }, []);
  const now = useCallback(async () => {
    try {
      const w = await wall(0, n), o = r.current, had = new Set(o.list.map((c) => c.slug)), top = new Set(w.list.map((c) => c.slug)), end = w.next || 0;
      /* what is older than the first page stays as it was loaded. If more than a page came in at once, start again, so nothing is missing in between */
      const joined = !o.list.length || w.list.some((c) => had.has(c.slug)), old = joined && end ? o.list.filter((c) => !top.has(c.slug) && c.at < w.list[w.list.length - 1].at) : [];
      const fresh = new Set(o.fresh); if (o.state === 'on') for (const c of w.list) if (!had.has(c.slug)) fresh.add(c.slug);
      keep({ state: 'on', bot: w.bot, total: w.total, list: [...w.list, ...old], next: old.length ? o.next : end, fresh });
    } catch (e) { const s = statusOf(e); if (s === 404) keep({ ...r.current, state: 'none', list: [] }); else if (!r.current.list.length) keep({ ...r.current, state: 'off' }); }
  }, [keep, n]);
  const more = useCallback(async () => { const b = r.current.next; if (!b) return; const w = await wall(b), o = r.current, had = new Set(o.list.map((c) => c.slug)); keep({ ...o, list: [...o.list, ...w.list.filter((c) => !had.has(c.slug))], next: w.next || 0 }); }, [keep]);
  useEffect(() => {
    let on = true, t: ReturnType<typeof setTimeout> | undefined; const go = async () => { clearTimeout(t); if (document.hidden) return; await now(); if (on && !document.hidden) { clearTimeout(t); t = setTimeout(go, r.current.state === 'none' ? 60000 : n ? 4 * EVERY : EVERY); } }, seen = () => { if (document.hidden) clearTimeout(t); else void go(); };
    void go(); document.addEventListener('visibilitychange', seen); return () => { on = false; clearTimeout(t); document.removeEventListener('visibilitychange', seen); };
  }, [now, n]);
  return { ...v, more, now };
}

// ---- the menu
let known: boolean | null = null, looking: Promise<void> | null = null; const waiting = new Set<(v: boolean) => void>();
/** true when posts can be forked on this server. Asked once, so that the menu never leads to a closed page */
export function useOpen(): boolean {
  const [v, set] = useState(known === true); useEffect(() => { if (known !== null) { set(known); return; } waiting.add(set); looking ??= wall(0, 1).then(() => { known = true; }, (e) => { if (statusOf(e) === 404) known = false; else looking = null; }).then(() => waiting.forEach((f) => f(known === true))); return () => { waiting.delete(set); }; }, []); return v;
}
