import { replay } from '@/lib/chess'; import { think, type Level } from './engine';
/** the opponent thinks in here, away from the page, so nothing ever stutters */
export type Ask = { id: number; line: string[]; level: Level; seed: number };
addEventListener('message', (e: MessageEvent<Ask>) => { const { id, line, level, seed } = e.data, r = replay(line.join(' ')); postMessage({ id, m: r && !r.end ? think(r.g, level, seed, line) : 0 }); });
