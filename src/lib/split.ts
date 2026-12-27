import { join, parse, sendRaw, short, solana } from './burn'; import { ask, cut, post, type Links } from './chains'; import { arrived } from './coin'; import { NO_LAUNCH, POOR, certain, launchTrouble, surelyNot, type Wallet } from './holder'; import { signStart, theKey } from './key'; import { poolOf } from './launchlab'; import { BUDGET, budget, message, pack } from './solana-tx'; import { SPLIT, claimIx, recordOf, splitLaunch } from './split-tx'; import { b58, fromB64, same, toB64 } from './wire';
/** Hard forks: a coin launched on Fork is split into two. */
export type SplitState = 'count' | 'ready' | 'write' | 'done' | 'off';
export type Split = { id: string; /** the old coin */ from: { slug: string; name: string; ticker: string; mint: string }; name: string; ticker: string; slug: string; about: string; links: Links; /** address of the picture */ image: string; /** who announced it */ wallet: string; by: string; state: SplitState; /** why it was called off */ why?: string; /** ms */ announced: number; at: number; /** the starter has to launch before */ until: number;
  counts: { good: number; missed: number }; /** holders so far, at most 500 get a share */ holders: number; /** from ready on */ block?: number; list?: string; message?: string; /** from write on */ mint?: string; pool?: string; creator?: string; sig?: string; written?: number };
export type CanSplit = { can: boolean; why?: string; /** ms, when the next one can be announced */ next?: number; now: Split | null };
export type SplitForm = { name: string; ticker: string; slug: string; about?: string; links?: Links; /** base64 of a square JPEG */ image: string; pic?: string; blockTime: 1 | 2 | 5; free: number };
export type Mine = { average: string; share: string; written: boolean };
export type Claimable = { /** base units */ share: bigint; released: bigint; claimed: bigint; /** ms, null = the new coin has not graduated */ start: number | null; end: number | null };
export type SplitStep = 'prepare' | 'wallet' | 'solana' | 'shares' | 'chain' | 'done';
const nothing = () => {}, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), json = async <T,>(path: string) => (await (await ask(path)).json()) as T;
/** asks the server. null = hard forks are not open there */
export async function canSplit(slug: string): Promise<CanSplit | null> { try { return await json<CanSplit>(`/c/${slug}/split`); } catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; } }
export const readSplit = (id: string) => json<Split>(`/split/${id}`);
export const mySplit = (id: string, wallet: string) => json<Mine>(`/split/${id}/of/${wallet}`);
/** the sentence the wallet signs, exactly as the server puts it together */
export const splitWords = (x: { from: string; name: string; ticker: string; wallet: string; by: string; at: number }) => `buildonfork.com hard fork\n\nThis is only a signature. It moves nothing and costs nothing.\n\nOld coin: ${x.from}\nNew coin: ${x.name} $${x.ticker}\nWallet: ${x.wallet}\nBrowser key: ${x.by}\nTime: ${new Date(x.at).toISOString()}`;
/** the wallet signs a sentence, nothing moves */
export async function announce(wallet: Wallet, slug: string, form: SplitForm): Promise<Split> {
  const by = (await theKey()).address, address = await wallet.connect(), at = Date.now(), sig = await wallet.signMessage(address, new TextEncoder().encode(splitWords({ from: slug, name: form.name, ticker: form.ticker, wallet: address, by, at }))); if (sig.length !== 64) throw new Error('The wallet did not sign. Try again.');
  return (await post(`/c/${slug}/split`, { ...form, wallet: address, at, sig: toB64(sig), by })) as Split;
}

// ---- a transaction the wallet signs
/** what some wallets add to protect the person: it can only stop a transaction */
const GUARD = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95';
/** the wallet gave it back signed. '' = it still does exactly what we asked for and nothing else */
export function changed(asked: Uint8Array, raw: Uint8Array): string {
  try {
    const line = (t: Uint8Array) => { const p = parse(t), name = (i: number) => (p.keys[i] ? b58(p.keys[i]) : (p.loaded[i - p.keys.length] ?? '?')); return { who: p.keys.slice(0, p.sigs.length).map((k) => b58(k)), does: p.list.map((q) => ({ program: name(q.program), all: [name(q.program), ...Array.from(q.accounts, name), toB64(q.data)].join() })) }; }, a = line(asked), b = line(raw), real = (l: typeof a) => l.does.filter((q) => q.program !== BUDGET && q.program !== GUARD).map((q) => q.all).join('|');
    return a.who.join() !== b.who.join() ? 'other signers' : real(a) !== real(b) ? 'something else' : '';
  } catch { return 'not a transaction'; }
}
/** the words for a launch, turned into the words for a claim */
const claimTrouble = (e: unknown): Error => { const t = launchTrouble(e), say = t.message === POOR ? 'There is not enough SOL in this wallet for Solana’s fee. Nothing was claimed.' : t.message === NO_LAUNCH ? 'This wallet can’t claim on a website. Try Phantom or Solflare.' : t.message.replace('did not accept the launch. Nothing was launched', 'did not accept it. Nothing was claimed'); return surelyNot(t) ? certain(say) : new Error(say); };
type Status = { confirmationStatus: string | null; err: unknown } | null;
/** the wallet signs a transaction, and it is on Solana when this returns */
export async function through(wallet: Wallet, address: string, tx: Uint8Array): Promise<string> {
  let sig: string, raw: Uint8Array | undefined;
  try {
    const r = await wallet.launchWith(address, tx, tx); if ('raw' in r) { if (changed(tx, r.raw)) throw certain('The wallet changed the claim, so it was not sent. Nothing was claimed.'); const had = parse(tx), got = parse(r.raw); if (had.sigs.length > 1 && !same(had.message, got.message)) throw certain('This wallet changes the claim before it signs. Try Phantom or Solflare.');
      raw = join(short(got.sigs.length), ...got.sigs.map((q, i) => (i && q.every((v) => !v) ? had.sigs[i] : q)), got.message); sig = b58(got.sigs[0]); await sendRaw(raw); } else sig = r.sig;
  } catch (e) { throw claimTrouble(e); }
  for (let i = 0; i < 60; i++) { const s = (await solana<{ value: Status[] }>('getSignatureStatuses', [[sig]]).catch(() => null))?.value[0]; if (s?.err) throw new Error('Solana refused it. Nothing was claimed. Try again.'); if (s && s.confirmationStatus !== 'processed') return sig; if (raw && i % 3 === 2) await sendRaw(raw).catch(nothing); await wait(1200); }
  throw new Error('Solana is slow right now. Look again in a minute before you try once more.');
}
export const latest = async () => (await solana<{ value: { blockhash: string; lastValidBlockHeight: number } }>('getLatestBlockhash', [{ commitment: 'confirmed' }])).value;

// ---- the launch
type Try = { mint: string; sig: string; until: number }; const KEEP = 'fork.split.', mem = new Map<string, Try | null>();
const tried = (id: string): Try | null => { if (mem.has(id)) return mem.get(id)!; try { return JSON.parse(localStorage.getItem(KEEP + id) ?? 'null') as Try | null; } catch { return null; } };
const note = (id: string, t: Try | null) => { mem.set(id, t); try { if (t) localStorage.setItem(KEEP + id, JSON.stringify(t)); else localStorage.removeItem(KEEP + id); } catch { /* storage is off: it lasts until the tab is closed */ } };
/** true = the coin is there, false = it surely never comes */
async function settled(id: string, t: Try, raw?: Uint8Array): Promise<boolean> { for (let i = 0; i < 100; i++) { const a = await arrived(t).catch(() => null); if (a !== null) { if (!a) note(id, null); return a; } if (raw && i % 2) await sendRaw(raw).catch(nothing); await wait(1500); } throw new Error('Solana does not answer clearly yet. Leave this page open and look again in a minute.'); }
/** the server sees the coin by itself, writes the shares and starts the chain */
async function finished(id: string, onStep: (s: SplitStep, sig?: string) => void, sig?: string): Promise<Split> { onStep('shares', sig); let chain = false; for (let i = 0; i < 400; i++) { const s = await readSplit(id).catch(() => null); if (s?.state === 'done') { note(id, null); onStep('done', sig); return s; } if (s?.state === 'off') throw new Error(s.why || 'This hard fork was called off.'); if (!chain && s?.state === 'write' && (s.written ?? 0) >= Math.min(s.holders, 500)) { chain = true; onStep('chain', sig); } await wait(1500); } throw new Error('The coin is launched. The server still writes the shares, look again in a few minutes.'); }
/** the starter, once the split is ready. Signs one transaction. During 'shares' the page reads readSplit for written. Safe to call again after a closed page */
export async function launchSplit(wallet: Wallet, s: Split, onStep: (s: SplitStep, sig?: string) => void = nothing): Promise<Split> {
  onStep('prepare'); const address = await wallet.connect(); if (address !== s.wallet) throw certain(`Only the wallet that announced it can launch: ${cut(s.wallet)}. Switch to it and try again.`); if ((await theKey()).address !== s.by) throw certain('Open this page in the browser you announced it with. Only that browser has the key for the new chain.');
  const last = tried(s.id); if (last) { onStep('solana', last.sig); if (await settled(s.id, last)) return finished(s.id, onStep, last.sig); onStep('prepare'); }
  let pair: CryptoKeyPair; try { pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair; } catch { throw certain('This browser can’t make the key a coin needs. A newer version of Chrome, Edge, Firefox or Safari can.'); }
  const mint = b58(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), coinSigns = async (m: Uint8Array) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, m as BufferSource));
  const p = (await post(`/split/${s.id}/prepare`, { mint, ...(await signStart(s.slug, s.name, s.message ?? '')) })) as { uri: string; name: string; ticker: string; creator: string; lamports: number }, need = p.lamports + 21_000_000;
  const [has, block] = await Promise.all([solana<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }]).catch(() => null), latest()]), few = certain(`There is not enough SOL in this wallet. This launch needs about ${(need / 1e9).toFixed(3)} SOL. Nothing was launched.`); if (has && has.value < need) throw few;
  const m = splitLaunch({ wallet: address, creator: p.creator, mint, name: p.name, ticker: p.ticker, uri: p.uri, blockhash: block.blockhash, gift: BigInt(p.lamports) }), open = pack(m), half = pack(m, { [mint]: await coinSigns(m.message) }), t: Try = { mint, sig: '', until: block.lastValidBlockHeight + 151 }; let raw: Uint8Array | undefined;
  onStep('wallet'); try {
    const r = await wallet.launchWith(address, open, half); if ('raw' in r) { if (changed(open, r.raw)) throw certain('The wallet changed the launch, so it was not sent. Nothing was launched.'); const q = parse(r.raw); raw = join(short(2), q.sigs[0], await coinSigns(q.message), q.message); t.sig = b58(q.sigs[0]); } else t.sig = r.sig;
  } catch (e) { const x = launchTrouble(e); throw x.message === POOR ? few : x; }
  // from here on the coin may exist, so it is remembered before it goes out
  note(s.id, t); onStep('solana', t.sig); if (raw) try { await sendRaw(raw); } catch (e) { const x = launchTrouble(e); if (surelyNot(x)) { note(s.id, null); throw x.message === POOR ? few : x; } }
  if (!(await settled(s.id, t, raw))) throw certain('Solana did not take the launch. No coin was made, try again.'); return finished(s.id, onStep, t.sig);
}

// ---- the shares
type Account = { data: [string, string] } | null;
/** what a wallet can claim, read from Solana itself. null = no share */
export async function claimable(s: Split, wallet: string): Promise<Claimable | null> {
  if (!s.mint) return null; const pool = poolOf(s.mint), [p, q] = (await solana<{ value: Account[] }>('getMultipleAccounts', [[pool, recordOf(pool, wallet)], { encoding: 'base64', commitment: 'confirmed' }])).value; if (!p || !q) return null;
  const at = (a: NonNullable<Account>, i: number) => new DataView(fromB64(a.data[0]).buffer).getBigUint64(i, true), share = at(q, 88), claimed = at(q, 80), start = Number(at(p, 125)); if (!start) return { share, released: 0n, claimed, start: null, end: null };
  const gone = BigInt(Math.max(0, Math.floor(Date.now() / 1000) - start)); return { share, released: gone >= SPLIT.unlock ? share : (share * gone) / SPLIT.unlock, claimed, start: start * 1000, end: (start + Number(SPLIT.unlock)) * 1000 };
}
/** the holder signs, Raydium's program pays out. Returns the signature */
export async function claimShare(wallet: Wallet, s: Split): Promise<string> { const address = await wallet.connect(); if (!s.mint) throw new Error('The new coin is not launched yet.'); const c = await claimable(s, address); if (!c) throw new Error('This wallet has no share.'); if (c.start === null) throw new Error('The new coin has not graduated yet, so nothing is released.'); if (c.released <= c.claimed) throw new Error('Nothing new is released right now.'); return through(wallet, address, pack(message(address, [...budget(120_000), claimIx({ holder: address, mint: s.mint })], (await latest()).blockhash))); }
/** the starter takes the 1% of the trades. Returns the signature */
export async function claimFees(wallet: Wallet, s: Split): Promise<string> { const address = await wallet.connect(); if (address !== s.wallet) throw new Error(`Only the wallet that launched it can take this: ${cut(s.wallet)}.`); return through(wallet, address, fromB64(((await post(`/split/${s.id}/fees`, {})) as { tx: string }).tx)); }
