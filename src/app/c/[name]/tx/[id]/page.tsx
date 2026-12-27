import type { Metadata } from 'next'; import { TxPage } from '@/ui/explorer'; type P = { params: Promise<{ name: string; id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name } = await params; return { title: `Action on ${name}` }; }
export default async function Page({ params }: P) { const { name, id } = await params; return <TxPage slug={decodeURIComponent(name)} id={id} />; }
