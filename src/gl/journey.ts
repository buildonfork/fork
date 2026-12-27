import type { Engine, Shot } from './engine';
/** What the visitor scrolls through after the hero. S is the place on the way: 0 is the hero, whole numbers are places where you stop and read. */
export type JourneyOpts = { /** text row and letter size of the name on the Core */ nameRow: number; nameEm: number; /** the second line on the lid is the visitor’s: 0 to 1 */ mint?: number; /** first text row of the layer names */ labels: number; /** which changed line lies over layer k, or -1 */ over: (k: number) => number; /** how bright the name is */ gain: number };
export interface Journey {
  /** where we are now, and where the scroll wants us to be. Home moves S to `to` */ S: number; to: number;
  /** where the hero left the Core, fades to 0. Add it to the Core’s place so nothing jumps */ off: [number, number];
  phone: boolean; /** the visitor’s own chain name, or empty */ mine: string;
  /** the camera at S. H is the camera of the hero, return exactly H for S = 0 */
  shot(H: Shot, w: number, h: number): Shot;
  /** draws everything for S above 0 */
  update(e: Engine, dt: number, o: JourneyOpts): void;
}
/** The world scene: how much of the screen belongs to the coin with a world. Half at S = 1, all of it at S = 2. Text and 3D both use this, so they never drift apart. On phones the line runs across, not down */
export const splitAt = (S: number) => { const t = Math.max(0, Math.min(1, (S - 1.08) / 0.84)); return 0.5 + 0.5 * t * t * (3 - 2 * t); };
