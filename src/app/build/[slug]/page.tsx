import type { Metadata } from 'next'; import { BuildAppPage } from '@/ui/build/app'; import { getBuild, type P } from './picture';
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug), b = await getBuild(slug); if (!b) return { title: 'An app' };
  const title = b.state === 'live' ? `${b.name} is live` : b.state === 'vote' ? `${b.name}: try it, then vote` : b.state === 'building' ? `${b.name}, being built` : `Try ${b.name}`, description = `The idea: “${b.idea}”`;
  return { title, description, openGraph: { title, description, type: 'website' }, twitter: { card: 'summary_large_image', title, description } };
}
export default async function Page({ params }: P) { return <BuildAppPage slug={decodeURIComponent((await params).slug)} />; }
