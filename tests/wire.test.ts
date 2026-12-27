import { expect, test } from 'vitest'; import { b58, instruction, message, pollText, readAct, readBlock, readBlocks, signed, toHex, type Data } from '@/lib/wire'; import { join, makeBlock, u32 } from './fake';
const key = (n: number) => new Uint8Array(32).fill(n), tx = (d: Data) => signed(new Uint8Array(64).fill(1), message(key(9), key(2), 5n, 'vote', d)), TAG = '0f'.repeat(16), OPEN = { open: 1, ends: 1800000000, choices: 2, text: 'Which app?|The Island|Schach' };
/** a vote action with any bytes in it */
const odd = (...q: number[]) => { const t = tx({ choice: 0, tag: TAG }), head = t.slice(0, 203); head[202] = q.length; return join(head, Uint8Array.from(q)); };
test('a block of a browser: the maker is read and is part of the hash. A block of the server is as before', () => {
  const old = makeBlock(4, 99, 'ab'.repeat(32), [tx(OPEN)]), own = makeBlock(4, 99, 'ab'.repeat(32), [tx(OPEN)], key(7)); expect(readBlock(old.raw)).toMatchObject({ ok: true, maker: '', hash: old.hash }); expect(readBlock(own.raw)).toMatchObject({ ok: true, maker: b58(key(7)), hash: own.hash }); expect(own.hash).not.toBe(old.hash); expect(own.raw.length).toBe(old.raw.length + 96);
  const lie = own.raw.slice(); lie[lie.length - 90] ^= 1; expect(readBlock(lie).ok).toBe(false); expect(readBlock(own.raw.slice(0, -1)).ok).toBe(false); expect(readBlock(own.raw.slice(0, -96)).ok).toBe(false); expect(readBlock(join(old.raw, key(7), key(0), key(0))).ok).toBe(false);
  expect([...readBlocks(join(u32(old.raw.length), old.raw, u32(own.raw.length), own.raw))].map((b) => b.maker)).toEqual(['', b58(key(7))]);
});
test('the bytes of a vote, both ways', () => {
  expect(toHex(instruction('vote', { choice: 3, tag: TAG }))).toBe('0503' + TAG); expect(toHex(instruction('vote', { ...OPEN, text: 'a|b|c' }))).toBe('040000d2496b0000000002' + '617c627c63');
  for (const d of [OPEN, { choice: 7, tag: TAG }]) expect(readAct(tx(d))).toMatchObject({ kind: 'vote', data: d });
});
test('short and strange bytes are null and never throw', () => {
  for (const q of [[], [5], [5, 1], [4], [4, 0], [4, 1, ...Array(20).fill(65)], [6, ...Array(17).fill(0)], [5, ...Array(16).fill(0)], [5, ...Array(18).fill(0)], [4, 0, ...Array(8).fill(0), 1, 65], [4, 0, ...Array(8).fill(0), 9, 65], [4, 0, ...Array(8).fill(0), 2]]) expect(readAct(odd(...q)), String(q)).toBeNull();
  // an end that no clock can show, letters that are no text, fewer choices in the text than there are
  const a = readAct(odd(4, 0, ...Array(7).fill(255), 127, 3, 255, 254, 124, 65))!; expect(() => new Date(Number(a.data.ends) * 1000).toISOString()).not.toThrow(); expect(pollText(a.data).choices).toEqual(['A', 'Choice 2', 'Choice 3']); expect(Number(readAct(odd(4, 0, ...Array(8).fill(255), 2, 65))!.data.ends)).toBe(0);
});
