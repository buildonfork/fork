import type { Metadata } from 'next'; import { AddressPage } from '@/ui/explorer'; type P = { params: Promise<{ name: string; a: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name } = await params; return { title: `Address on ${name}` }; }
export default async function Page({ params }: P) { const { name, a } = await params; return <AddressPage slug={decodeURIComponent(name)} a={decodeURIComponent(a)} />; }
