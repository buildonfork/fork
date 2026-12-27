import type { Metadata } from 'next'; import { CoinPage } from '@/ui/discover';
type P = { params: Promise<{ name: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name } = await params; return { title: `${decodeURIComponent(name)}, the coin`, description: 'Its chart, its chain, and the fees for whoever launched it.' }; }
export default async function Page({ params }: P) { return <CoinPage slug={decodeURIComponent((await params).name)} />; }
