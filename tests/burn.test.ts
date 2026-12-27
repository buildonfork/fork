import { beforeEach, expect, test, vi } from 'vitest'; import { MEMO, TOKEN, buildBurn, checkBurn, fuelWords, readBurn } from '@/lib/burn'; import { BurnCheck } from '@/lib/checker'; import { b58, message, readAct, signed, toB64, toHex, unb58, type Data } from '@/lib/wire'; import { join } from './fake';
const k = (n: number) => new Uint8Array(32).fill(n), KEY = b58(k(9)), MINT = b58(k(3)), x = { id: 'ab'.repeat(32), slug: 'fork', gas: { mint: MINT } }, words = fuelWords(x, KEY), text = (t: string) => new TextEncoder().encode(t);
const base = { wallet: b58(k(1)), account: b58(k(2)), mint: MINT, amount: 1_000_000_000n, blockhash: b58(k(4)), words };
type Step = [program: number, accounts: number[], data: Uint8Array];
const u64 = (n: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, n, true); return b; }, BURN = (n = 1_000_000_000n, mint = 2): Step => [3, [1, mint, 0], join(Uint8Array.of(15), u64(n), Uint8Array.of(6))], WORDS = (t = words): Step => [4, [0], text(t)], TIP: Step = [5, [0, 1], Uint8Array.of(2, 0, 0, 0)];
const len = (n: number) => (n < 128 ? Uint8Array.of(n) : Uint8Array.of((n & 127) | 128, n >> 7));
/** any transaction, written here on its own and not with buildBurn */
const tx = (steps: Step[], o: { v0?: boolean; table?: boolean } = {}) => join(Uint8Array.of(1), new Uint8Array(64).fill(8), o.v0 ? Uint8Array.of(128) : new Uint8Array(0), Uint8Array.of(1, 0, 3, 6), k(1), k(2), k(3), unb58(TOKEN)!, unb58(MEMO)!, k(6), k(4), len(steps.length), ...steps.flatMap(([p, a, d]) => [Uint8Array.of(p, a.length, ...a), len(d.length), d]), o.v0 ? (o.table ? join(Uint8Array.of(1), k(7), Uint8Array.of(1, 0, 1, 1)) : Uint8Array.of(0)) : new Uint8Array(0));

test('the transaction, byte for byte', () => {
  const memo = Buffer.from(words).toString('hex'), hand = '01' + '00'.repeat(64) + '01000205' + '01'.repeat(32) + '02'.repeat(32) + '03'.repeat(32) + '06ddf6e1d765a193d9cbe146ceeb79ac1cb485ed5f5b37913a8cf5857eff00a9' + '054a535a992921064d24e87160da387c7c35b5ddbc92bb81e41fa8404105448d' + '04'.repeat(32) + '02' + '0303010200' + '0a' + '0f00ca9a3b0000000006' + '040100' + (words.length | 128).toString(16) + '01' + memo;
  expect(words.length).toBeGreaterThan(127); expect(toHex(buildBurn(base))).toBe(hand); expect(readBurn(buildBurn(base))).toMatchObject({ wallet: base.wallet, mint: MINT, amount: '1000000000', words });
  for (const bad of [{ amount: 0n }, { amount: 1n << 64n }, { mint: 'x' }, { account: '' }]) expect(() => buildBurn({ ...base, ...bad })).toThrow();
});
test('what is a burn and what is not', () => {
  const good = { sig: b58(new Uint8Array(64).fill(8)), wallet: base.wallet, mint: MINT, amount: '1000000000', words };
  expect(readBurn(tx([BURN(), WORDS()]))).toEqual(good); expect(readBurn(tx([TIP, BURN(), TIP, WORDS()], { v0: true }))).toEqual(good); expect(readBurn(tx([BURN(), WORDS('gm'), WORDS()]))).toEqual(good); expect(readBurn(tx([[3, [1, 2, 0], join(Uint8Array.of(8), u64(5n))], WORDS()]))?.amount).toBe('5');
  // a table that nobody uses is fine. The mint, the wallet or a program out of the table is not
  expect(readBurn(tx([BURN(), WORDS()], { v0: true, table: true }))).toEqual(good); for (const s of [BURN(1n, 6), [3, [1, 2, 6], BURN()[2]], [6, [1, 2, 0], BURN()[2]]] as Step[]) expect(readBurn(tx([s, WORDS()], { v0: true, table: true }))).toBeNull(); expect(readBurn(tx([BURN(), WORDS(), [6, [], new Uint8Array(1)]], { v0: true, table: true }))).toBeNull();
  for (const l of [[], [BURN()], [WORDS()], [BURN(), BURN(), WORDS()], [BURN(), WORDS(), WORDS()], [BURN(0n), WORDS()], [BURN(), WORDS(words + ' ')], [BURN(), WORDS('hey ' + words)], [BURN(), WORDS(words.slice(0, -20))], [[3, [1, 2], BURN()[2]], WORDS()], [[3, [1, 2, 0], Uint8Array.of(15, 1)], WORDS()], [[3, [1, 2, 0], join(Uint8Array.of(3), u64(5n))], WORDS()]] as Step[][]) expect(readBurn(tx(l))).toBeNull();
});
test('nonsense never throws', () => {
  const t = tx([BURN(), WORDS()], { v0: true }); for (let i = 0; i < t.length; i++) expect(readBurn(t.slice(0, i))).toBeNull(); expect(readBurn(join(t, k(0)))).toBeNull(); let s = 7; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 8;
  for (let i = 0; i < 3000; i++) { const b = i % 2 ? t.slice() : Uint8Array.from({ length: r() % 400 }, r); if (i % 2) for (let j = 0; j < 4; j++) b[r() % b.length] = r(); expect(() => readBurn(b)).not.toThrow(); } expect(readBurn(new Uint8Array(500).fill(255))).toBeNull();
});
test('fuel actions, both ways, and strange bytes', () => {
  const act = (d: Data) => signed(new Uint8Array(64).fill(1), message(k(1), k(2), 5n, 'fuel', d)), gas = { gas: 1, mint: MINT, price: '100000000' }, fuel = { key: KEY, amount: '18446744073709551615', burn: b58(new Uint8Array(64).fill(7)) };
  expect([act(gas).length, act(fuel).length]).toEqual([203 + 41, 203 + 105]); for (const d of [gas, fuel]) expect(readAct(act(d))).toMatchObject({ kind: 'fuel', data: d });
  for (const d of [gas, fuel]) { const t = act(d); for (const cut of [1, 30]) { const b = t.slice(0, -cut); b[202] -= cut; expect(readAct(b)).toBeNull(); } const o = t.slice(); o[203] = 13 - o[203]; expect(readAct(o)).toBeNull(); } expect(() => message(k(1), k(2), 5n, 'fuel', { ...fuel, burn: 'abc' })).toThrow();
});

// ---- looking it up
let node: (method: string, sig: string) => unknown; beforeEach(() => { vi.stubGlobal('fetch', async (_: string, i: RequestInit) => { const b = JSON.parse(String(i.body)), r = node(b.method, b.params[0]); if (r instanceof Error) throw r; return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: r })); }); });
const real = async (o: Partial<typeof base> = {}) => { const p = (await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])) as CryptoKeyPair, wallet = b58(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))), t = buildBurn({ ...base, ...o, wallet }); t.set(new Uint8Array(await crypto.subtle.sign('Ed25519', p.privateKey, t.slice(65))), 1); return t; };
const shows = (raw: Uint8Array | null, err: unknown = null, first = 0) => (m: string) => (m === 'getFirstAvailableBlock' ? first : raw && { transaction: [toB64(raw), 'base64'], meta: { err } }), act = (raw: Uint8Array, d: Data = {}) => ({ data: { key: KEY, amount: '1000000000', burn: readBurn(raw)!.sig, ...d } });
test('the check asks Solana and believes nobody', { timeout: 20000 }, async () => {
  const raw = await real(), say = async (n: typeof node, a = act(raw), c = x) => { node = n; const r = await checkBurn(c, a); return r.ok ? 'ok' : `${r.ok} ${r.why}`; }; expect(await say(shows(raw))).toBe('ok');
  expect(await say(shows(raw, { InstructionError: [0, 'x'] }))).toMatch(/^false .*failed/); expect(await say(shows(raw), act(raw, { amount: '2000000000' }))).toMatch(/^false .*different amount/); expect(await say(shows(raw), act(raw, { key: b58(k(5)) }))).toMatch(/^false .*another key/); expect(await say(shows(raw), act(raw), { ...x, id: 'cd'.repeat(32) })).toMatch(/^false .*another chain/);
  const wrong = await real({ mint: b58(k(77)) }); expect(await say(shows(wrong), act(wrong))).toMatch(/^false .*different coin/); expect(await say(shows(wrong))).toMatch(/^false .*different transaction/); const forged = raw.slice(); forged[5] ^= 1; expect(await say(shows(forged), act(forged))).toMatch(/^false The signature/);
  expect(await say(shows(null))).toMatch(/^false Solana does not know/);
});
test('not reachable and too old are never called right, and never wrong', async () => {
  const raw = await real(); node = () => new Error('offline'); expect((await checkBurn(x, act(raw))).ok).toBeNull(); vi.resetModules(); const fresh = await import('@/lib/burn'); node = shows(null, null, 485889455); const r = await fresh.checkBurn(x, act(raw)); expect(r.ok).toBeNull(); expect(r.ok === null && r.why).toMatch(/only keep the newest/);
});
test('all burns of a chain are looked up, at most four at a time, and only after the blocks are right', async () => {
  const raw = (d: Data) => signed(new Uint8Array(64), message(k(1), k(2), 5n, 'fuel', d)), sums: string[] = []; let open = 0, most = 0, first = true, mint = ''; const c = new BurnCheck((s) => sums.push(`${s.right}/${s.of} ${s.wrong.length} ${s.unknown.length}`), undefined, async (g, a) => { mint = g.gas!.mint; open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 5)); open--; const n = Number(a.data.amount); return n === 3 ? { ok: false, why: 'no' } : n === 4 && first ? ((first = false), { ok: null, why: 'far' }) : { ok: true }; });
  const add = (d: Data) => c.add({ n: 1, slug: 'fork', id: x.id, raw: raw(d) }); add({ gas: 1, mint: MINT, price: '1' }); for (let i = 1; i <= 11; i++) add({ key: KEY, amount: String(i), burn: b58(new Uint8Array(64).fill(i)) }); await new Promise((r) => setTimeout(r, 20)); expect(sums).toEqual([]);
  c.start(); await vi.waitFor(() => expect(sums.at(-1)).toBe('9/11 1 1')); expect([most, mint]).toEqual([4, MINT]); c.again(); await vi.waitFor(() => expect(sums.at(-1)).toBe('10/11 1 0'));
});
