import type { Build } from '@/lib/builds'; import type { CardApp } from '../block-card';
/** what stands in the share picture of an app. No browser in here: the server draws the same picture */
export const sayOf = (state: Build['state'], chain: string) => (state === 'live' ? `Live on the ${chain} chain` : state === 'vote' ? 'Try it, then vote' : state === 'won' ? `Holders said yes. Next on the ${chain} chain` : state === 'building' ? 'Being built' : 'Try it in your browser');
export const cardOfBuild = (b: Pick<Build, 'id' | 'slug' | 'name' | 'idea' | 'by' | 'state' | 'chain'>): CardApp => ({ id: b.id || b.slug, name: b.name, idea: b.idea, by: b.by || 'somebody who left no name', say: sayOf(b.state, b.chain || 'fork') });
