import type { Metadata } from 'next'; import { FlywheelPage } from '@/ui/flywheel'; import { BRAND } from '@/lib/brand';
const title = 'Flywheel', description = `100% of the fees ${BRAND.name} earns go into buybacks of $${BRAND.ticker} and the top coins launched on ${BRAND.name}. 0.5 SOL at a time, day and night.`;
export const metadata: Metadata = { title, description };
export default function Page() { return <FlywheelPage />; }
