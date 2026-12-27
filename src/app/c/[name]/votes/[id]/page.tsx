import type { Metadata } from 'next'; import { notFound } from 'next/navigation'; import { VotePage } from '@/ui/vote';
type P = { params: Promise<{ name: string; id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const { name, id } = await params; return { title: `Vote ${decodeURIComponent(id)} on ${decodeURIComponent(name)}` }; }
export default async function Page({ params }: P) { const { name, id } = await params; if (!/^\d{1,4}$/.test(id)) notFound(); return <VotePage slug={decodeURIComponent(name)} n={Number(id)} />; }
