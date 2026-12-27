import { BRAND } from '@/lib/brand';
import type { Metadata } from 'next'; import { AppsPage } from '@/ui/lists'; export const metadata: Metadata = { title: 'Apps', description: `Apps that run on ${BRAND.name} chains. Play one now, for free.` }; export default function Page() { return <AppsPage />; }
