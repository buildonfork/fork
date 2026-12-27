import { readFile } from 'node:fs/promises'; import { join } from 'node:path'; import { preload } from 'react-dom'; import { HomeStage } from '@/ui/home-stage'; import { HomeBelow, Play } from '@/ui/home-below'; import { Way } from '@/ui/way'; import { HomeCoin } from '@/ui/home-coin'; import { HomeThis } from '@/ui/this';
/** first why, then what, then how */
/** the same two sizes as .poster in globals.css */
const PHONE = '(max-width:760px),(max-width:1100px) and (orientation:portrait)', first = { as: 'image', type: 'image/webp', fetchPriority: 'high' } as const;
/** the real programs of the chain, shown as they are */
const program = (n: string) => readFile(join(process.cwd(), 'chain', 'apps', `${n}.rs`), 'utf8').catch(() => '');
export default async function Page() { const [crown, wall] = await Promise.all([program('crown'), program('wall')]); preload('/poster/city-phone.webp', { ...first, media: PHONE }); preload('/poster/city.webp', { ...first, media: '(min-width:1101px),(min-width:761px) and (orientation:landscape)' }); return <><HomeStage /><HomeThis /><HomeCoin /><Play source={{ crown, wall }} /><Way /><HomeBelow /></>; }
