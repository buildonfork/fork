import type { Metadata } from 'next'; import { DISCOVER, DiscoverPage } from '@/ui/discover';
export const metadata: Metadata = { title: 'Discover', description: DISCOVER };
export default function Page() { return <DiscoverPage />; }
