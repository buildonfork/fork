import type { Metadata } from 'next'; import { CheckPage } from '@/ui/check'; type P = { params: Promise<{ name: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: `Check ${(await params).name}` }; }
export default async function Page({ params }: P) { return <CheckPage slug={decodeURIComponent((await params).name)} />; }
