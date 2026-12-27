import { readFile } from 'node:fs/promises'; import { join } from 'node:path'; import { ImageResponse } from 'next/og';
import { CARD } from '@/ui/block-card'; import { getInk, inkTexts, tweetSvg, type PicChain, type PicPost } from '@/ui/tweet-picture'; import { CHAIN_URL } from '@/lib/config'; import { HOST, SLUG } from '@/lib/brand';
/** a post can be taken away, so its picture is only kept for five minutes */
const KEEP = 300, cache = (s: number) => ({ 'Cache-Control': `public, max-age=0, s-maxage=${s}` });
/** the picture every chain without a post has: the one of the site, byte for byte */
const plain = (s: number) => readFile(join(process.cwd(), 'src/app/opengraph-image.jpg')).then((f) => new Response(new Uint8Array(f), { headers: { 'Content-Type': 'image/jpeg', ...cache(s) } }), () => new Response(null, { status: 302, headers: { Location: `https://${HOST}/opengraph-image.jpg`, ...cache(20) } }));
/** the chain of a post. null: a chain without a post. Throws when the server does not answer */
export async function getTweetChain(slug: string): Promise<PicChain | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(slug) || slug === SLUG) return null; const signal = AbortSignal.timeout(1000), get = async (p: string) => { const r = await fetch(`${CHAIN_URL}/c/${slug}${p}`, { cache: 'no-store', signal }); if (r.status === 404) return null; if (!r.ok) throw new Error(p); return r.json(); };
  const [c, b] = (await Promise.all([get(''), get('/block/1').catch(() => null)])) as [{ name?: string; ticker?: string; tweet?: Partial<PicPost & PicChain> & { gone?: boolean } } | null, { hash?: string } | null], t = c?.tweet; if (!c || !t) return null; const is = (h: unknown) => (typeof h === 'string' && /^[0-9a-f]{64}$/.test(h) ? h : ''); if (!Array.isArray(t.sides) || !Array.isArray(t.colors)) throw new Error('not whole');
  const post = t.gone ? null : { author: String(t.author ?? ''), handle: String(t.handle ?? ''), time: Number(t.time), text: String(t.text ?? ''), cut: !!t.cut }; return { name: String(c.name), ticker: String(c.ticker ?? ''), hash: is(b?.hash), card: is(t.card), sides: [String(t.sides[0]), String(t.sides[1])], colors: [t.colors[0], t.colors[1]], post };
}
/** a finished drawing as a PNG, whole, so a mistake shows up here and not in the middle of the answer */
export async function png(svg: string, seconds: number) {
  const mark = await readFile(join(process.cwd(), 'public/brand/mark-small-96.png')).then((f) => 'data:image/png;base64,' + f.toString('base64'), () => '');
  const r = new ImageResponse(<div style={{ display: 'flex', width: '100%', height: '100%' }}><img src={'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')} width={CARD.width} height={CARD.height} alt="" />{mark && <img src={mark} width={60} height={60} alt="" style={{ position: 'absolute', left: 50, top: 34 }} />}</div>, CARD);
  return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/png', ...cache(seconds) } });
}
export const drawTweet = async (c: PicChain) => png(tweetSvg(c, await getInk(inkTexts(c.post), 1100)), KEEP);
export async function picture({ params }: { params: Promise<{ name: string }> }) {
  try { const c = await getTweetChain(decodeURIComponent((await params).name)); return c ? await drawTweet(c) : await plain(KEEP); } catch { return plain(20); }
}
