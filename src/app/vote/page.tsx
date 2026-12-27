import type { Metadata } from 'next'; import { VotePage } from '@/ui/vote'; import { BRAND } from '@/lib/brand';
export const metadata: Metadata = { title: 'Vote', description: `$${BRAND.ticker} holders vote on the next app. Every vote is written into a block.` };
export default function Page() { return <VotePage />; }
