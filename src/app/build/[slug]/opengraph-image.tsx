import { cardOfBuild } from '@/ui/build/card'; import { draw, getBuild, type P } from './picture';
export const size = { width: 1200, height: 630 }, contentType = 'image/png', alt = 'An app somebody thought of: its name, the idea in their own words, and hills under a big moon';
export default async function Image({ params }: P) { const b = await getBuild(decodeURIComponent((await params).slug)); return draw(b && cardOfBuild(b), b ? 300 : 20); }
