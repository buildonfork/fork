import type { Metadata } from 'next'; import { Launch } from '@/ui/launch';
export const metadata: Metadata = { title: 'Launch a coin', description: 'Launch a coin on Raydium and get its own chain with it. Or start only a chain, for free.' };
export default function Page() { return <Launch />; }
