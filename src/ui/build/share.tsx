'use client';
import '../block-card.css'; import { useState } from 'react'; import dynamic from 'next/dynamic';
import type { Build } from '@/lib/builds'; import { cardOfBuild } from './card'; import { hrefOf } from './parts';
/** the picture and its letters only load when somebody presses the button */
const AppShare = dynamic(() => import('../block-card-view').then((m) => m.AppShare), { ssr: false });
export function AppShareButton({ b }: { b: Build }) {
  const [open, setOpen] = useState(false), text = b.state === 'live' ? `${b.name} is live on the ${b.chain} chain. Play it.` : b.state === 'vote' ? `Try ${b.name}, then vote if it goes live on the ${b.chain} chain.` : `Try ${b.name}. ${b.by === 'Fork' ? 'Fork had the idea' : 'Someone typed an idea'}, and AI wrote the app.`;
  return <><button type="button" className="btn alt" onClick={() => setOpen(true)}>Send it to a friend</button>{open && <AppShare a={cardOfBuild(b)} text={text} link={hrefOf(b)} onClose={() => setOpen(false)} />}</>;
}
