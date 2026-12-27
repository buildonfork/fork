import { readFile } from 'node:fs/promises'; import { join } from 'node:path'; import { ImageResponse } from 'next/og';
import { appSvg, blockSvg, CARD, type CardApp } from '@/ui/block-card'; import { CHAIN_URL } from '@/lib/config'; import type { Build } from '@/lib/builds';
export type P = { params: Promise<{ slug: string }> };
/** one app from the chain server, or null: not there, or no answer */
export async function getBuild(slug: string): Promise<Build | null> {
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(slug)) return null;
  try { const r = await fetch(`${CHAIN_URL}/builds`, { cache: 'no-store', signal: AbortSignal.timeout(4000) }); if (!r.ok) return null; const l = ((await r.json()) as { apps?: Build[] }).apps; return (Array.isArray(l) && [...l].reverse().find((b) => b?.slug === slug && typeof b.name === 'string' && typeof b.idea === 'string')) || null; } catch { return null; }
}
/** the picture of an app, or the plain one of the site */
export async function draw(a: CardApp | null, seconds: number) {
  const mark = await readFile(join(process.cwd(), 'public/brand/mark-small-96.png')).then((f) => 'data:image/png;base64,' + f.toString('base64'), () => '');
  return new ImageResponse(<div style={{ display: 'flex', width: '100%', height: '100%' }}><img src={'data:image/svg+xml;base64,' + Buffer.from(a ? appSvg(a, 'later') : blockSvg(null, 'later')).toString('base64')} width={CARD.width} height={CARD.height} alt="" />{mark && <img src={mark} width={60} height={60} alt="" style={{ position: 'absolute', left: 50, top: 34 }} />}</div>, { ...CARD, headers: { 'Cache-Control': `public, max-age=0, s-maxage=${seconds}` } });
}
