import type { Metadata } from 'next'; import { ThisPage } from '@/ui/this';
export const metadata: Metadata = { title: 'Fork This', description: 'Paste a link to a post on X. The post becomes block 1 of its own small chain.' };
export default function Page() { return <ThisPage />; }
