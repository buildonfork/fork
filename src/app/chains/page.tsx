import { BRAND } from '@/lib/brand';
import type { Metadata } from 'next'; import { ChainsPage } from '@/ui/lists';
export const metadata: Metadata = { title: 'Chains', description: `Every chain on ${BRAND.name}, as a table or as a map of versions.` };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) { return <ChainsPage view={(await searchParams).view === 'map' ? 'map' : 'table'} />; }
