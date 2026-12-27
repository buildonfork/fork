import { lazy, type ComponentType, type LazyExoticComponent } from 'react'; import type { PaintArgs, StarProps } from './types'; import type { Star } from '@/lib/chains';
type Entry = { View: LazyExoticComponent<ComponentType<StarProps>>; paint: () => Promise<{ paint: (g: CanvasRenderingContext2D, w: number, h: number, p: PaintArgs) => void }> };
/** the four star apps. Loaded only when somebody looks at one */
export const STAR: Record<Star, Entry> = {
  wall: { View: lazy(() => import('./wall/view')), paint: () => import('./wall/paint') },
  crown: { View: lazy(() => import('./crown/view')), paint: () => import('./crown/paint') },
  island: { View: lazy(() => import('./island/view')), paint: () => import('./island/paint') },
  arena: { View: lazy(() => import('./arena/view')), paint: () => import('./arena/paint') },
};
