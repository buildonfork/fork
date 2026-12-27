import { readFile } from 'node:fs/promises'; import { join } from 'node:path';
import type { Metadata } from 'next'; import { CHAIN_URL } from '@/lib/config'; import { SLUG } from '@/lib/brand'; import { AppPage } from '@/ui/builder'; type P = { params: Promise<{ id: string }> };
const NAMES: Record<string, string> = { crown: 'The Crown', wall: 'The Wall', island: 'The Island', arena: 'The Arena', names: 'Names' }, split = (id: string) => [id.split('-')[0], id.slice(id.indexOf('-') + 1)];
export async function generateMetadata({ params }: P): Promise<Metadata> { const id = decodeURIComponent((await params).id), [t, c] = split(id); if (NAMES[t] && !id.slice(t.length + 1).includes('-')) return { title: `${NAMES[t]} on ${c}` };
  const a = await added(id); if (!a) return { title: NAMES[t] ? `${NAMES[t]} on ${c}` : 'App' };
  const title = `${a.name} on ${SLUG}`, description = a.idea ? `The idea: “${a.idea}”` : 'An app that came into the running chain through a block.', images = [`/build/${a.slug}/opengraph-image`]; return { title, description, openGraph: { title, description, type: 'website', images }, twitter: { card: 'summary_large_image', title, description, images } }; }
/** an app that came into our first chain through a block. Asked again after 5 minutes */
async function added(id: string): Promise<{ slug: string; name: string; idea?: string } | null> {
  if (!id.endsWith('-' + SLUG)) return null; const slug = id.slice(0, -SLUG.length - 1);
  try { const r = await fetch(`${CHAIN_URL}/builds`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) }); if (!r.ok) return null; const l = ((await r.json()) as { apps?: { slug: string; name: string; idea: string; state: string }[] }).apps ?? []; return l.find((a) => a.slug === slug && a.state === 'live') ?? null; } catch { return null; }
}
/** the real program behind the app. Only these files are ever read */
const program = (t: string) => (['crown', 'wall', 'names'].includes(t) ? readFile(join(process.cwd(), 'chain', 'apps', `${t}.rs`), 'utf8').catch(() => '') : '');
/** the old ones are made with the site. A new app gets its page when somebody opens it, and its title may change */
export const generateStaticParams = () => ['crown-fork', 'wall-fork', 'names-fork'].map((id) => ({ id }));
export default async function Page({ params }: P) { const id = decodeURIComponent((await params).id); return <AppPage id={id} source={await program(split(id)[0])} />; }
