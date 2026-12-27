import type { Metadata } from 'next'; import { HomeStage } from '@/ui/home-stage';
export const metadata: Metadata = { title: 'Inside', description: 'Scroll through the five floors of a chain: ledger, engine, rules, apps and check.' };
export default function Page() { return <HomeStage inside />; }
