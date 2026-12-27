import { useEffect, useState } from 'react'; import { CHAIN_URL } from './config'; import { BRAND } from './brand'; import { solana } from './burn'; import { budget, message, pack } from './solana-tx'; import { bagOf, cpOf, feeIx, feeVaultOf, poolFeeIx } from './split-tx'; import { latest, through } from './split'; import type { Wallet } from './holder';
/** Coins with a price, read from Solana by our server. */
export type CoinNow = { slug: string; name: string; ticker: string; mint: string; /** path on the chain server, '' = it has none */ pic: string; born: number; /** who launched it */ wallet: string; /** SOL for one coin */ price: number; supply: number; /** market cap in SOL */ cap: number; graduated: boolean; /** SOL */ raised: number; goal: number; /** 0.1 = 10% up. null = not known yet */ change: number | null; /** true: against a day ago. false: since the launch */ day: boolean; /** 40 prices over the last day, or since the launch */ line: number[]; /** the coin it is paired with, null = SOL */ pair?: { slug: string; mint: string; name: string; ticker: string } | null; /** how a trade with SOL gets to it */ way?: { root: string; levels: { mint: string; low: number; table: string }[] } };
export type Market = { /** ms of the last look */ at: number; /** dollars for one SOL, 0 = unknown */ usd: number; coins: CoinNow[] };
/** [minute, high, low, last, second of the last, first, second of the first] in SOL */
export type Candle = [number, number, number, number, number, number, number];
export type OneCoin = { at: number; usd: number; coin: CoinNow; /** older trades are still being read */ filling: boolean; candles: Candle[] };

const get = async <T,>(path: string): Promise<T> => { const r = await fetch(CHAIN_URL + path, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Object.assign(new Error('no answer'), { status: r.status }); return (await r.json()) as T; };
/** asks again every few seconds while the page is in front. null = not answered yet, 'off' = no answer, 'none' = there is no such thing */
function usePoll<T>(key: string, ask: (old: T | null) => Promise<T>, ms = 4000): T | 'off' | 'none' | null {
  const [v, set] = useState<{ key: string; v: T | 'off' | 'none' } | null>(null);
  useEffect(() => {
    let on = true, have: T | null = null, t: ReturnType<typeof setTimeout>; const go = async () => { if (!document.hidden || !have) try { have = await ask(have); if (on) set({ key, v: have }); } catch (e) { if (on && !have) set({ key, v: (e as { status?: number }).status === 404 ? 'none' : 'off' }); } if (on) t = setTimeout(go, ms); };
    void go(); return () => { on = false; clearTimeout(t); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]); return v?.key === key ? v.v : null;
}
export const useMarket = () => usePoll<Market>('all', () => get<Market>('/market'));
/** one coin. After the first time only the newest candles are asked for, and everything again while old trades are being read */
export const useCoin = (slug: string) => usePoll<OneCoin>(slug, async (old) => { const all = !old || old.filling, last = old?.candles.at(-1)?.[0] ?? 0, n = await get<OneCoin>(`/c/${slug}/market${all ? '' : `?from=${last}`}`); return all ? n : { ...n, candles: [...old.candles.filter((c) => c[0] < last), ...n.candles] }; });
/** our own coin, by its address: a name can be copied, an address can't */
export const isOurs = (c: Pick<CoinNow, 'mint'>) => c.mint === BRAND.mint;
export const pictureOf = (c: Pick<CoinNow, 'pic' | 'mint'>) => (c.pic ? CHAIN_URL + c.pic : isOurs(c) ? '/brand/coin.webp' : '/icon.png');

// ---- numbers
const few = (n: number) => (!n ? '0' : n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));
/** 21934 becomes 21.9K */
export const short = (n: number): string => (n >= 1e9 ? few(n / 1e9) + 'B' : n >= 1e6 ? few(n / 1e6) + 'M' : n >= 1e3 ? few(n / 1e3) + 'K' : few(n));
/** an amount of SOL in dollars, or in SOL while the dollar price is unknown */
export const money = (sol: number, usd: number): string => (usd ? '$' + short(sol * usd) : `${short(sol)} SOL`);
/** the price of one coin. Very small, so with four digits that count */
export const tiny = (sol: number, usd: number): string => { const v = usd ? sol * usd : sol, d = v > 0 ? Math.max(2, 3 - Math.floor(Math.log10(v))) : 2, t = v.toFixed(Math.min(14, d)); return usd ? '$' + t : t + ' SOL'; };
export const percent = (c: number): string => { const v = Math.abs(c) * 100; return (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 100 ? v.toFixed(0) : v.toFixed(1)) + '%'; };

// ---- what the person who launched it can take
/** lamports. early: 1% of the trades before graduation, of every coin this wallet launched. late: from the normal pool of this coin. deposit: what Solana keeps for the account of the coin, once, when this wallet has none */
export type Waiting = { early: bigint; late: bigint; deposit: bigint };
type Account = { data: [string, string] } | null;
export async function waiting(wallet: string, mint: string): Promise<Waiting> {
  const { pool, solFirst } = cpOf(mint), [{ value: [v, p, bag] }, rent] = await Promise.all([solana<{ value: Account[] }>('getMultipleAccounts', [[feeVaultOf(wallet), pool, bagOf(wallet, mint)], { encoding: 'base64', commitment: 'confirmed' }]), solana<number>('getMinimumBalanceForRentExemption', [165])]), at = (a: Account, i: number) => { if (!a) return 0n; const b = Uint8Array.from(atob(a.data[0]), (c) => c.charCodeAt(0)); return b.length >= i + 8 ? new DataView(b.buffer).getBigUint64(i, true) : 0n; };
  /* Raydium keeps 5% of the second one */ const late = (at(p, solFirst ? 397 : 405) * 95n) / 100n, deposit = bag ? 0n : BigInt(rent); return late > deposit ? { early: at(v, 64), late: late - deposit, deposit } : { early: at(v, 64), late: 0n, deposit: 0n };
}
export const claimIx = (w: Waiting, address: string, mint: string) => { const t = { creator: address, to: address }; return [...budget(250_000), ...(w.early ? feeIx(t) : []), ...(w.late ? poolFeeIx({ ...t, mint }) : [])]; };
/** the wallet that launched the coin signs, Raydium's own programs pay. Returns the signature */
export async function claimLaunch(wallet: Wallet, address: string, mint: string): Promise<string> { const w = await waiting(address, mint); if (!w.early && !w.late) throw new Error('Nothing is waiting right now.'); return through(wallet, address, pack(message(address, claimIx(w, address, mint), (await latest()).blockhash))); }
