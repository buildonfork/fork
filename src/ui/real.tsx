'use client';
/** small helpers for pages that read real blocks */
import type { ReactNode } from 'react'; import { allTxs, net, useLive, type Chain, type Tx } from '@/lib/chains'; import { Unreachable } from './kit'; import { Engraving } from './parts';
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s), dot = (s: string) => (/[.!?"]$/.test(s) ? '' : '.');
export const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
/** every action of a chain, the newest first */
export const actionsOf = (x: Chain): Tx[] => allTxs(x).slice().reverse();
export const utc = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
/** one action as a sentence. Your own is marked */
export const Say = ({ t }: { t: Tx }) => (t.who === 'you' && t.say.startsWith('you ') ? <><span className="mark">you</span> {t.say.slice(4)}</> : <>{t.say}</>);
/** something is on its way from the server, or the server does not answer */
export function Wait({ text }: { text: string }) { useLive(); return <div className="wrap page">{net() === 'off' ? <Unreachable top /> : <Engraving text={text} />}</div>; }
export const Rows2 = ({ l }: { l: [string, ReactNode][] }) => <dl className="kv">{l.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
