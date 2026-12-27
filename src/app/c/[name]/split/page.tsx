import type { Metadata } from 'next'; import { SplitPage } from '@/ui/split';
type P = { params: Promise<{ name: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name } = await params; return { title: `Hard fork, ${decodeURIComponent(name)}`, description: 'A coin is split into two. Started by the community. Not made by the old coin’s team.' }; }
export default async function Page({ params }: P) { return <SplitPage slug={decodeURIComponent((await params).name)} />; }
