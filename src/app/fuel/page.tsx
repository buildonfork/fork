import type { Metadata } from 'next'; import { FuelPage } from '@/ui/fuel'; import { BRAND } from '@/lib/brand';
export const metadata: Metadata = { title: 'Fuel', description: `$${BRAND.ticker} is the gas of its own chain. Burned coins become actions, and anyone can check every burn.` };
export default function Page() { return <FuelPage />; }
