import { allTxs, doAct, loaded, type Chain, type Tx } from './chains'; import { again, holder } from './holder'; import { pollText } from './wire';
/** The votes of the holders, counted from the blocks the way chain/apps/vote.rs counts them: one vote per tag, a second one moves the first, a new vote closes the one before. */
export type Poll = { n: number; question: string; choices: string[]; /** ms */ ends: number; /** the block */ opened: number; counts: number[]; voters: number; /** what this browser's holder chose, -1 */ mine: number; votes: Tx[] };
type Count = Omit<Poll, 'mine'> & { tags: Map<string, number> }; const MOST = 32;
/** only the counting, oldest vote first */
export function count(txs: Tx[]): Count[] {
  const l: Count[] = []; let admin = '';
  for (const t of txs) {
    if (t.kind !== 'vote') continue;
    if (t.data.open) { if ((admin && t.from !== admin) || l.length >= MOST) continue; admin ||= t.from; const { question, choices } = pollText(t.data); l.push({ n: l.length + 1, question, choices, ends: Number(t.data.ends) * 1000, opened: t.n, counts: choices.map(() => 0), voters: 0, votes: [], tags: new Map() }); continue; }
    const p = l[l.length - 1], c = Number(t.data.choice), tag = String(t.data.tag), old = p?.tags.get(tag); if (!p || !(c < p.choices.length) || old === c) continue;
    if (old === undefined) p.voters++; else p.counts[old]--; p.counts[c]++; p.tags.set(tag, c); p.votes.push(t);
  }
  return l;
}
const memo = new WeakMap<Chain, { of: number; end: string; l: Count[] }>();
/** every vote on this chain, newest first. Empty until its actions are here */
export function polls(x: Chain): Poll[] {
  const txs = allTxs(x); if (!loaded(x)) return []; const end = txs[txs.length - 1]?.id ?? ''; let m = memo.get(x); if (!m || m.of !== txs.length || m.end !== end) memo.set(x, (m = { of: txs.length, end, l: count(txs) }));
  const tag = holder()?.tag; return m.l.map(({ tags, ...p }) => ({ ...p, mine: tag ? (tags.get(tag) ?? -1) : -1 })).reverse();
}
/** votes, or moves the vote. Gives back the block it went into, or throws a plain sentence */
export async function vote(x: Chain, choice: number): Promise<number> {
  const h = holder(), p = polls(x)[0]; if (!h) throw new Error('Sign in with your wallet first.');
  if (loaded(x)) { if (!p) throw new Error('There is no open vote.'); if (Date.now() >= p.ends) throw new Error('This vote is over.'); if (!p.choices[choice]) throw new Error('There is no such choice.'); if (p.mine === choice) throw new Error('You already chose this.'); }
  const go = (tag: string) => doAct(x, { app: 'vote-' + x.slug, kind: 'vote', data: { choice, tag } });
  // a server that started again may have forgotten the sign in: it gets the kept one, and then the vote once more
  try { return await go(h.tag); } catch (e) { if ((e as { status?: number }).status !== 401) throw e; return go((await again(x.slug)).tag); }
}
