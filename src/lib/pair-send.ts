import { parse } from './burn'; import { b58, fromB64 } from './wire';
/** Sends the signed transactions of a launch in their order and looks until all of them are in. Doing it twice, or from two places at once, does no harm: Solana takes the same signed transaction only once. The page and the server both do it, so a closed page or a restart in the middle changes nothing. See docs/PAIRS.md */
export type Rpc = (method: string, params: unknown[]) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** open = the pool is there, and it is not locked: the lock has to be signed again */
export type Pushed = { state: 'locked' | 'failed' | 'open' | 'later'; why: string };
type Status = { err: unknown; confirmationStatus: string | null } | null;
export const sigOfTx = (raw: string) => b58(parse(fromB64(raw)).sigs[0]);
/** until: the last block these transactions can go into. go: false = stop looking */
export async function pushLaunch(ask: Rpc, txs: string[], until: number, o: { onStep?: (group: number) => void; go?: () => boolean; pause?: number } = {}): Promise<Pushed> {
  const groups = txs.length === 1 ? [[0]] : [[0, 1], [2], [3]], sigs = txs.map(sigOfTx), end = groups.length - 1, nap = (ms: number) => new Promise((r) => setTimeout(r, ms)), pause = o.pause ?? 600; let shown = -1, late = 0, sentAt = 0;
  for (let i = 0; i < 400 && (o.go?.() ?? true); i++) {
    try {
      const st = (await ask('getSignatureStatuses', [sigs, { searchTransactionHistory: i % 8 === 0 || late > 0 }])).value as Status[], ok = st.map((s) => !!s && !s.err && s.confirmationStatus !== 'processed'), at = groups.findIndex((g) => g.some((k) => !ok[k])); if (at < 0) return { state: 'locked', why: '' }; if (at !== shown) { shown = at; late = 0; sentAt = 0; o.onStep?.(at); }
      const stop = (why: string): Pushed => ({ state: at === end ? 'open' : 'failed', why }); if (groups[at].some((k) => st[k]?.err && st[k]?.confirmationStatus !== 'processed')) return stop(at === end ? 'Solana did not take the lock.' : 'Solana did not take the launch.');
      const open = groups[at].filter((k) => !st[k]); if (open.length && i % 3 === 2 && (await ask('getBlockHeight', [{ commitment: 'confirmed' }])) > until + 5) { if (++late > 2) return stop(at === end ? 'The lock came too late.' : 'The launch took too long.'); } else if (!late && Date.now() - sentAt > 1500) { sentAt = Date.now(); await Promise.all(open.map((k) => ask('sendTransaction', [txs[k], { encoding: 'base64', skipPreflight: true, maxRetries: 0 }]).catch(() => null))); }
    } catch { await nap(pause * 2); /* Solana does not answer: ask again */ } await nap(pause);
  } return { state: 'later', why: 'Solana does not answer clearly yet.' };
}
