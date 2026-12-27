import type { Metadata } from 'next'; import { BlockPage } from '@/ui/explorer'; import { count, madeBy } from '@/ui/block-card'; import { getBlock, type P } from './picture';
export async function generateMetadata(p: P): Promise<Metadata> {
  const { name, n } = await p.params, b = await getBlock(p), slug = decodeURIComponent(name), title = b?.app ? `${b.app.name} came into ${slug} in block ${count(b.n)}` : b ? `Block ${count(b.n)}, made by ${madeBy(b)}` : `Block ${n} on ${slug}`;
  const description = b?.app ? `The idea: “${b.app.idea}”` : !b ? 'Every block can be checked by anyone, in their own browser.' : b.maker ? `A $FORK holder made this block in a browser, and anyone can check it in theirs.` : `Fork’s server made this block of ${slug}, and anyone can check it in their own browser.`;
  return { title, description, openGraph: { title, description, type: 'article' }, twitter: { card: 'summary_large_image', title, description } };
}
export default async function Page({ params }: P) { const { name, n } = await params; return <BlockPage slug={decodeURIComponent(name)} n={/^\d+$/.test(n) ? Number(n) : NaN} />; }
