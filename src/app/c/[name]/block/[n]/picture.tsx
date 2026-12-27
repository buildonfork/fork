import { readFile } from 'node:fs/promises'; import { join } from 'node:path'; import { ImageResponse } from 'next/og';
import { blockSvg, CARD, count, type CardApp, type CardBlock } from '@/ui/block-card'; import { CHAIN_URL } from '@/lib/config'; import { SLUG } from '@/lib/brand'; import { drawTweet, getTweetChain } from '../../tweet-picture';
export type P = { params: Promise<{ name: string; n: string }> };
type Row = { id: string; name: string; by: string; card: string; block: number };
/** the app a block brought into the chain, with the idea out of its card. undefined: it brought none */
export async function getApp(slug: string, n: number): Promise<CardApp | undefined> {
  const get = async (path: string) => { const r = await fetch(CHAIN_URL + path, { cache: 'no-store', signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error(path); return r.json(); };
  const l = ((await get(`/c/${slug}`)) as { added?: Row[] }).added, a = Array.isArray(l) ? l.find((q) => q.block === n && /^[0-9a-f]{64}$/.test(q.card) && /^[0-9a-f]{64}$/.test(q.id)) : undefined; if (!a) return;
  const card = (await get('/file/' + a.card)) as { idea?: unknown }; return { id: a.id, name: String(a.name), by: String(a.by) || 'somebody who left no name', idea: String(card.idea ?? ''), say: `Block ${count(n)} brought a new app` };
}
/** one block from the chain server, or null: not there yet, or no answer */
export async function getBlock({ params }: P): Promise<CardBlock | null> {
  const q = await params, slug = decodeURIComponent(q.name); if (!/^\d{1,12}$/.test(q.n) || !/^[a-z0-9-]{1,40}$/.test(slug)) return null;
  try {
    const r = await fetch(`${CHAIN_URL}/c/${slug}/block/${Number(q.n)}`, { cache: 'no-store', signal: AbortSignal.timeout(4000) }); if (!r.ok) return null; const b = (await r.json()) as Partial<CardBlock>;
    if (typeof b.hash !== 'string' || !/^[0-9a-f]{64}$/.test(b.hash) || !Number.isFinite(b.time) || Math.abs(b.time!) > 8.6e15) return null; const app = await getApp(slug, Number(q.n)); return { app, chain: slug, holders: slug === SLUG, n: Number(q.n), time: b.time!, hash: b.hash, maker: String(b.maker ?? ''), name: String(b.name ?? '') };
  } catch { return null; }
}
export async function picture(p: P) {
  // block 1 of a chain that was made from a post shows the post. No answer: the plain picture, and only for a moment
  let lost = false; const q = await p.params; if (q.n === '1') try { const t = await getTweetChain(decodeURIComponent(q.name)); if (t) return await drawTweet(t); } catch { lost = true; }
  const b = lost ? null : await getBlock(p), mark = await readFile(join(process.cwd(), 'public/brand/mark-small-96.png')).then((f) => 'data:image/png;base64,' + f.toString('base64'), () => '');
  // the logo goes on top by itself: a picture inside an SVG is not drawn here
  // a finished block never changes, so its picture is kept for a long time. The plain one only for a moment
  return new ImageResponse(<div style={{ display: 'flex', width: '100%', height: '100%' }}><img src={'data:image/svg+xml;base64,' + Buffer.from(blockSvg(b, 'later')).toString('base64')} width={CARD.width} height={CARD.height} alt="" />{mark && <img src={mark} width={60} height={60} alt="" style={{ position: 'absolute', left: 50, top: 34 }} />}</div>, { ...CARD, headers: { 'Cache-Control': b ? 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=31536000' : 'public, max-age=0, s-maxage=20' } });
}
