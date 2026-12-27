import { BRAND } from '@/lib/brand';
import type { Metadata } from 'next'; import { ChainPage, type Tab } from '@/ui/chain';
type P = { params: Promise<{ name: string }>; searchParams: Promise<{ tab?: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name } = await params; return { title: name, description: `${name}, a chain on ${BRAND.name}. Its blocks, its apps, and a way to check all of it.` }; }
export default async function Page({ params, searchParams }: P) { const { name } = await params, { tab } = await searchParams; return <ChainPage slug={decodeURIComponent(name)} tab={(tab as Tab) ?? 'overview'} />; }
