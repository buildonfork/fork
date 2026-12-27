import { expect, test } from 'vitest'; import { readFileSync } from 'node:fs';
test('the server has the newest copy of the pair code', async () => { const { made } = await import('../tools/pair-kit.mjs' as string); expect(readFileSync('chain/lib/pair-kit.mjs', 'utf8') === (await made()), 'run: node tools/pair-kit.mjs').toBe(true); });
