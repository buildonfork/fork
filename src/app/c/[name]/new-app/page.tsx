import { redirect } from 'next/navigation';
import { SLUG } from '@/lib/brand';
/** new apps come in through /build, on our first chain only. Links to other chains end at the chain */
export default async function Page({ params }: { params: Promise<{ name: string }> }) { const c = decodeURIComponent((await params).name); redirect(c === SLUG ? '/build' : '/c/' + encodeURIComponent(c)); }
