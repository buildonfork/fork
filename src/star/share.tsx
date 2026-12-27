'use client';
import { useMemo } from 'react'; import { ShareSheet, type Card } from '@/ui/share'; import type { Chain } from '@/lib/chains'; import { bestOf } from './badges'; import { useMe } from './me'; import type { ShareSpec } from './types';
/** a picture to share from a star app: its words on titanium, the app in its colors inside the black machine */
export function StarShare({ x, spec, onClose }: { x: Chain; spec: ShareSpec; onClose: () => void }) {
  const me = useMe(x), card = useMemo<Card>(() => ({ rows: spec.rows, text: spec.text, path: `/c/${x.slug}`, local: x.mine, paint: spec.paint, file: `${x.slug} ${spec.rows[0] ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), bar: { left: x.name, lit: x.mine, soft: x.ticker, you: me.name ?? undefined, mark: me.name ? bestOf(x, me.address)?.id : undefined } }), [x, spec, me.name, me.address]);
  return <ShareSheet title={`Share from ${x.name}`} card={card} onClose={onClose} />;
}
