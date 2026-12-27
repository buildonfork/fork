import { BRAND } from '@/lib/brand';
import type { Metadata } from 'next'; import { DocsPage } from '@/ui/docs'; export const metadata: Metadata = { title: 'Docs', description: `How ${BRAND.name} works, in plain English and in code.` }; export default function Page() { return <DocsPage />; }
