'use client';
import { State } from '@/ui/parts';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { return <div className="wrap page"><State kind="error" title="Something on this page broke." text="It’s our fault, not yours. The chains are not affected." action={<button className="btn" onClick={reset}>Try again</button>} /></div>; }
