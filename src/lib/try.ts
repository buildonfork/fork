import { CHAIN_URL } from './config'; import { whyNo } from './added'; import type { Card } from './wire';
/** Trying an app: the real engine and the real program, on a chain that exists only in this tab. public/try-worker.js does the work. Nothing is saved, and nothing leaves the browser. */
export type TryBuild = { id: string; program: string; card: string };
export type Try = {
  /** hears every change. Gives back how to stop */ on(f: () => void): () => void;
  readonly state: Uint8Array; /** the newest block */ readonly block: number; /** ms of the newest block. nextDay() moves it */ readonly time: number;
  /** test people */ readonly players: 3; /** who acts now: 0, 1 or 2 */ readonly player: number; as(i: number): void;
  /** their keys in hex, and how they are called */ readonly keys: readonly string[]; readonly names: readonly string[];
  readonly card: Card; /** blocks a second copy of the chain checked and found right */ readonly checked: number; /** why it ended, '' while it runs */ readonly over: string;
  /** one action of the player. Gives back its block, or throws a plain sentence, in the words of the app */ act(data: ArrayLike<number>): Promise<number>;
  /** goes on after the next midnight (UTC) */ nextDay(): Promise<void>;
  close(): void;
};
type Say = { id?: number; ok?: boolean; error?: string; over?: string; now?: { state: Uint8Array; block: number; time: number; checked: number }; ready?: { keys: string[]; card: Card } };
const CLOSED = 'This test is over.', SLOW = 'The test took too long to start. Try again.';
/** starts a test chain with this app in it. Throws a plain sentence */
export function openTry(b: TryBuild, onStep?: (say: string) => void): Promise<Try> {
  return new Promise((done, fail) => {
    let w: Worker; try { w = new Worker('/try-worker.js'); } catch { return fail(new Error('A test can’t run in this browser.')); }
    let now = { state: new Uint8Array(0) as Uint8Array, block: 0, time: 0, checked: 0 }, player = 0, count = 0, over = '', card: Card | null = null, keys: string[] = [], open = false; const subs = new Set<() => void>(), wait = new Map<number, { ok: (n: number) => void; no: (e: Error) => void }>();
    const tell = () => subs.forEach((f) => f()), late = setTimeout(() => end(SLOW), 60e3);
    const end = (say: string) => { if (over) return; over = say; clearTimeout(late); w.terminate(); for (const q of wait.values()) q.no(new Error(say)); wait.clear(); if (!open) fail(new Error(say)); tell(); };
    const send = (d: object) => (over ? Promise.reject(new Error(over)) : new Promise<number>((ok, no) => { wait.set(++count, { ok, no }); w.postMessage({ id: count, ...d }); }));
    w.onerror = (e) => { e.preventDefault?.(); end('The test could not go on in this browser.'); };
    w.onmessage = ({ data }: { data: Say & { step?: string } }) => {
      if (over) return; if (data.step) onStep?.(data.step); if (data.now) now = data.now; if (data.over) return end(data.over);
      if (data.ready) { ({ keys, card } = data.ready); open = true; clearTimeout(late); done(it); }
      const q = data.id === undefined ? undefined : wait.get(data.id); if (q) { wait.delete(data.id!); if (data.ok) q.ok(now.block); else q.no(new Error(whyNo(data.error ?? CLOSED, card))); } if (data.now) tell();
    };
    const it: Try = {
      on: (f) => { subs.add(f); return () => { subs.delete(f); }; }, get state() { return now.state; }, get block() { return now.block; }, get time() { return now.time; }, get checked() { return now.checked; }, get over() { return over; }, players: 3, get player() { return player; }, get keys() { return keys; }, names: ['player 1', 'player 2', 'player 3'], get card() { return card!; },
      as: (i) => { if (i === 0 || i === 1 || i === 2) { player = i; tell(); } }, act: (d) => send({ act: Uint8Array.from(d), player }), nextDay: () => send({ day: true }).then(() => {}), close: () => end(CLOSED),
    };
    w.postMessage({ base: CHAIN_URL, open: { id: b.id, program: b.program, card: b.card } });
  });
}
