'use client';
import './pages.css'; import Link from 'next/link'; import { State } from './parts'; import { StarPane } from '@/star/frame'; import { StarPicture } from '@/star/picture'; import { history } from '@/star/history';
import { chain, height, isStar, soon, templateInfo, useLive, type App, type Chain, type Tx } from '@/lib/chains';

/** what people really did in this app, read from the blocks, the newest first */
export function appTxs(x: Chain, id: string, back = 700): Tx[] { const from = height(x) - back; return history(x, id).filter((t) => t.n >= from).reverse(); }
/** an app you can use, or an honest word when it is not built yet */
export function AppPane({ a, x }: { a: Pick<App, 'id' | 'template'> & Partial<App>; x: Chain; bare?: boolean }) {
  if (isStar(a.template) && !soon(a.template)) return <StarPane a={a} x={x} />;
  const [name, about] = templateInfo(a.template);
  if (a.template === 'names') return <State dark kind="empty" title="One name for you, in every app." text="You claim it at the top of The Crown or The Wall. It is written into a block and belongs to the key in your browser." action={<Link className="btn" href={`/apps/crown-${x.slug}`}>Open The Crown</Link>} />;
  return <State dark kind="empty" title={`${name} is in development.`} text={about} />;
}
/** the app itself, small, drawn from the real blocks */
export function AppShot({ a }: { a: App }) {
  useLive(); const x = chain(a.chain); return <div className="shot">{x && isStar(a.template) && !soon(a.template) ? <StarPicture x={x} t={a.template} /> : null}</div>;
}
