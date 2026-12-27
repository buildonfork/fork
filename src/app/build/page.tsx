import type { Metadata } from 'next'; import { BuildPage } from '@/ui/build/page'; import { BRAND } from '@/lib/brand';
const title = 'What should this chain do next?', description = `Type one sentence. If Fork picks it, AI writes the app. If $${BRAND.ticker} holders vote yes, it goes live on their chain.`;
export const metadata: Metadata = { title, description, openGraph: { title, description, type: 'website' }, twitter: { card: 'summary_large_image', title, description } };
export default function Page() { return <BuildPage />; }
