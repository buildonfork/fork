import { chain, num, type Chain, type SBlock } from '@/lib/chains'; import { Check, Warn } from './parts';
/** Every action of an app is run twice: by our engine and by Firedancer, see docs/FIREDANCER.md. This is what came out for one block. none: no app ran in it. wait: Firedancer has not looked at it yet, or it is not running */
export type Said = 'none' | /** whole Solana transactions: Firedancer does not run those here yet */ 'skip' | 'agree' | 'wait' | 'differ';
/** a fork shares the old blocks with its parent, and the parent knows about them */
const owner = (x: Chain, n: number): Chain | undefined => (x.parent && n <= x.parent.block ? (() => { const p = chain(x.parent.slug); return p && owner(p, n); })() : x);
export function engines(x: Chain, b: Pick<SBlock, 'n' | 'txs'>): Said {
  if (b.txs.some((t) => t.kind === 'solana')) return 'skip'; if (!b.txs.some((t) => t.kind !== 'fuel' && t.kind !== 'apps' && t.kind !== 'keys')) return 'none'; const e = owner(x, b.n)?.engines;
  return e?.bad?.n === b.n ? 'differ' : e && b.n <= e.upTo ? 'agree' : 'wait';
}
const SHORT: Record<Said, string> = { none: '', skip: 'Checked by one engine', agree: 'Both engines agree', wait: 'Waiting for the second engine', differ: 'The engines differ' };
export const enginesShort = (x: Chain, b: SBlock) => SHORT[engines(x, b)];
const STOPPED = 'This chain takes no new actions until a person has looked at it.';
/** the same for the page of a block */
export function EnginesSay({ x, b }: { x: Chain; b: SBlock }) {
  const s = engines(x, b); return s === 'agree' ? <><Check />Both agree. Our engine and Firedancer got the same result.</> : s === 'wait' ? <>Waiting. Firedancer hasn’t checked this block yet.</> : s === 'differ' ? <><Warn />They got different results. {STOPPED}</> : s === 'skip' ? <>Not compared. This block has whole Solana transactions, and Firedancer doesn’t check those yet.</> : <>No app ran in this block, so there was nothing to compare.</>;
}
/** on top of a chain that was stopped */
export const EnginesStop = ({ x }: { x: Chain }) => (x.engines?.bad ? <p className="wrap ferr" role="alert">Our engine and Firedancer got different results in block {num(x.engines.bad.n)}. {STOPPED}</p> : null);
/** one sentence about the whole chain */
export function EnginesNow({ x }: { x: Chain }) {
  const e = x.engines; if (!e) return null; if (e.bad) return <>Our engine and Firedancer got different results in block {num(e.bad.n)}. {STOPPED}</>;
  return <>Every action in an app is run twice, by our engine and by Firedancer. {e.actions > 0 && <><b>{num(e.actions)}</b> so far on this chain, with the same result every time.</>}{!e.on && ' Firedancer is not running right now, so new actions wait for it.'}</>;
}
