import type { Metadata } from 'next'; import { OwnerPage } from '@/ui/this-owner';
export const metadata: Metadata = { title: 'Owner', robots: { index: false, follow: false } };
export default function Page() { return <OwnerPage />; }
