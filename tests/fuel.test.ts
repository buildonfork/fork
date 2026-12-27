import { beforeEach, expect, test, vi } from 'vitest'; import * as C from '@/lib/chains'; import { fuelWords, readBurn } from '@/lib/burn'; import { burn, forget, pendingBurns, resume } from '@/lib/fuel'; import { burnTrouble, surelyNot, walletList, type Standard } from '@/lib/holder'; import { b58, fromB64, message, signed, toB64, type Data } from '@/lib/wire'; import { Fake, serve, until } from './fake';
import { BRAND } from '../src/lib/brand';
const k = (n: number) => new Uint8Array(32).fill(n), MINT = BRAND.mint, PRICE = '100000000', s = new Fake('fork'); s.extra = { holders: true, madeBy: { holders: 0, fork: 0 }, ticker: 'FORK', gas: { mint: MINT, price: PRICE, decimals: 6, burned: '0', burns: 0 } };
let height = 100, down = false, onSolana: Uint8Array[] = [], sends = 0, refuse = ''; const box = new Map<string, string>(), pair = (await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])) as CryptoKeyPair, me = b58(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), sigOf = (t: Uint8Array) => b58(t.slice(1, 65));
serve(s); const chains = fetch; vi.stubGlobal('localStorage', { getItem: (q: string) => box.get(q) ?? null, setItem: (q: string, v: string) => box.set(q, v), removeItem: (q: string) => box.delete(q) });
vi.stubGlobal('fetch', async (url: string, i: RequestInit) => {
  if (!url.includes('publicnode')) return chains(url, i); if (down) throw new Error('offline'); const { method, params } = JSON.parse(String(i.body)), has = (sig: string) => onSolana.find((t) => sigOf(t) === sig), say = (result: unknown) => new Response(JSON.stringify({ result }));
  if (method === 'sendTransaction') { sends++; if (refuse) return new Response(JSON.stringify({ error: { code: -32002, message: refuse } })); const t = fromB64(params[0]); if (!has(sigOf(t))) onSolana.push(t); return say(sigOf(t)); }
  return say(method === 'getBlockHeight' ? height : method === 'getBalance' ? { value: 1e9 } : method === 'getFirstAvailableBlock' ? 0 : method === 'getSignatureStatuses' ? { value: [has(params[0][0]) ? { confirmationStatus: 'finalized', err: null } : null] } : has(params[0]) ? { transaction: [toB64(has(params[0])!), 'base64'], meta: { err: null } } : null);
});
const sign = async (t: Uint8Array) => { const o = t.slice(); o.set(new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, o.slice(65))), 1); return o; };
let asked = 0; const wallet = (name: string, f: Record<string, (i: { transaction: Uint8Array }) => Promise<unknown>>) => { const features = ['solana:signMessage', ...Object.keys(f)], account = { address: me, chains: ['solana:mainnet'], features }; return walletList([{ name, icon: '', chains: ['solana:mainnet'], accounts: [account], features: { 'standard:connect': { connect: async () => ({ accounts: [account] }) }, 'solana:signMessage': {}, ...Object.fromEntries(Object.entries(f).map(([n, g]) => [n, { [n.slice(7)]: (i: { transaction: Uint8Array }) => { asked++; return g(i); } }])) } } as Standard], {})[0]; };
const sends_ = wallet('Sends', { 'solana:signAndSendTransaction': async ({ transaction }) => { const t = await sign(transaction); onSolana.push(t); return [{ signature: t.slice(1, 65) }]; } }), signs = (name: string, change = (t: Uint8Array) => t) => wallet(name, { 'solana:signTransaction': async ({ transaction }) => [{ signedTransaction: await sign(change(transaction.slice())) }] });
const done = (sig: string) => { const b = readBurn(onSolana.find((t) => sigOf(t) === sig) ?? new Uint8Array(0)); return b ? { state: 'done', n: 7, key: b.words.split(' ')[4], amount: b.amount, actions: Number(BigInt(b.amount) / 100000000n) } : { state: 'wait', say: '' }; };
beforeEach(async () => { box.clear(); onSolana = []; asked = sends = 0; down = false; refuse = ''; height = 100; s.gas = { burn: { account: b58(k(2)), amount: '5000000000', all: '9000000000', blockhash: b58(k(4)), until: 250 }, lost: { burns: [] }, fuel: { left: '0', actions: 0, burned: '0' }, post: done }; C.begin(); await until(() => C.net() === 'on'); });
const x = () => C.chain('fork')!;

test('a burn, from the press to the block, with a wallet that sends and one that only signs', async () => {
  const steps: string[] = []; expect(await burn(x(), sends_, 1000, (q) => steps.push(q))).toEqual({ n: 7, actions: 10 }); expect(steps).toEqual(['ready', 'wallet', 'solana', 'done']); expect(readBurn(onSolana[0])).toMatchObject({ wallet: me, mint: MINT, amount: '1000000000', words: fuelWords(x(), C.me()) }); expect(pendingBurns()).toEqual([]);
  expect(await burn(x(), signs('Signs'), 500)).toEqual({ n: 7, actions: 5 }); expect([asked, sends]).toEqual([2, 1]);
});
test('what can go wrong before anything is burned', async () => {
  const no = (e: Promise<unknown>, t: RegExp) => expect(e).rejects.toThrow(t); await no(burn(x(), sends_, 150), /multiple of 100/); await no(burn(x(), sends_, 200_000), /at most/); await no(burn(x(), sends_, 6000), /several accounts/); await no(burn(x(), sends_, 10_000), /not enough coins/); expect(asked).toBe(0);
  // the server names another coin: the page never burns that
  const g = x().gas!; g.mint = b58(k(3)); await no(burn(x(), sends_, 100), /can’t be burned here/); g.mint = MINT; expect(asked).toBe(0);
  await no(burn(x(), wallet('No', { 'solana:signAndSendTransaction': async () => { throw { code: 4001, message: 'User rejected the request.' }; } }), 100), /said no/); await no(burn(x(), signs('Changes', (t) => { t[269] ^= 1; return t; }), 100), /changed the burn/); expect(sends).toBe(0); await no(burn(x(), wallet('Old', {}), 100), /can’t burn/);
  refuse = 'Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1'; await no(burn(x(), signs('Poor'), 100), /not enough coins/); expect(pendingBurns()).toEqual([]); expect(onSolana).toEqual([]);
  expect(burnTrouble(new Error('Attempt to debit an account but found no record of a prior credit.')).message).toMatch(/not enough SOL/); for (const t of ['The window was closed', 'Connection cancelled', 'boom']) expect(surelyNot(burnTrouble(new Error(t)))).toBe(false);
});
test('a wallet that sent the burn and then said it failed: it is found, and nobody is asked twice', async () => {
  const w = wallet('Silent', { 'solana:signAndSendTransaction': async ({ transaction }) => { const t = await sign(transaction); onSolana.push(t); s.gas.lost = { burns: [{ sig: sigOf(t), time: 1 }] }; throw new Error('The window was closed.'); } }); expect(await burn(x(), w, 300)).toEqual({ n: 7, actions: 3 }); expect([asked, onSolana.length]).toEqual([1, 1]);
});
test('as long as it is not clear, nothing new is burned', async () => {
  const w = wallet('Gone', { 'solana:signAndSendTransaction': async () => { down = true; throw new Error('The window was closed.'); } }); await expect(burn(x(), w, 300)).rejects.toThrow(/not clear yet/); expect(pendingBurns()).toMatchObject([{ sig: '', coins: 300 }]); await expect(burn(x(), sends_, 100)).rejects.toThrow(/not clear yet/); expect(asked).toBe(1);
  // Solana is back and can not take the old one any more: now it is sure
  down = false; height = 400; await expect(resume(x(), '')).rejects.toThrow(/did not go out/); expect(pendingBurns()).toEqual([]); expect((await burn(x(), sends_, 100)).actions).toBe(1);
});
test('a closed page goes on, and a burn the server refuses stays on the list with its reason', async () => {
  const t = await sign(new Uint8Array(65 + 10).fill(1)); await expect((async () => { s.gas.post = () => ({ error: 'This transaction burned another coin.' }); return resume(x(), sigOf(t)); })()).rejects.toThrow(/another coin/); expect(pendingBurns()).toMatchObject([{ sig: sigOf(t), error: 'This transaction burned another coin.' }]); forget(sigOf(t)); expect(pendingBurns()).toEqual([]);
  let n = 0; s.gas.post = () => (++n < 2 ? { state: 'wait', say: '' } : { state: 'done', n: 9, key: C.me(), amount: '1', actions: 4 }); const [a, b] = await Promise.all([resume(x(), 'Abc'), resume(x(), 'Abc')]); expect([a, b, n]).toEqual([{ n: 9, actions: 4 }, { n: 9, actions: 4 }, 2]); expect(pendingBurns()).toEqual([]);
});
test('the words, and going on with fuel after the free ones', { timeout: 20000 }, async () => {
  const key = await C.myKey(), burned = (n: number) => b58(new Uint8Array(64).fill(n)); let nr = 0; const act = (d: Data) => signed(new Uint8Array(64).fill(++nr), message(k(9), k(1), 5n, 'fuel', d)); C.watch(x()); await until(() => C.loaded(x()) && s.streams.length);
  s.make(act({ gas: 1, mint: MINT, price: PRICE })); s.make(act({ key, amount: '1000000000', burn: burned(7) })); s.make(act({ key: b58(k(5)), amount: '100000000', burn: burned(6) }));
  await until(() => C.allTxs(x()).length === 3); const l = C.allTxs(x()); expect(l.map((t) => t.say)).toEqual(['Fork made $FORK the gas of this chain', 'you added fuel for 10 actions', expect.stringMatching(/ added fuel for 1 action$/)]); expect(C.usedToday(x())).toBe(0);
  const go = () => C.doAct(x(), { app: 'crown-fork', data: { take: 1 } }); for (let i = 0; i < 3; i++) await go(); await expect(go()).rejects.toThrow(/3 free actions for today are used up.*Burn \$FORK/); s.gas.fuel = { left: PRICE, actions: 1, burned: PRICE }; expect(await go()).toBe(7);
});
