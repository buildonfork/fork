import { readFileSync } from 'node:fs'; import { sha256Bytes } from '@/lib/sha256'; import { appId, toHex, type Card } from '@/lib/wire';
const enc = new TextEncoder(), ROOT = new URL('../', import.meta.url), print = (b: Uint8Array) => toHex(sha256Bytes(b));
export type Pack = { id: string; card: Card; prints: { program: string; card: string; page: string; source: string }; files: Map<string, Uint8Array> };
/** the files of a small new app: The Crown's program, taken in a second time under another name */
export function pack(more: Partial<Card> = {}, program = new Uint8Array(readFileSync(new URL('chain/apps/built/crown.so', ROOT)))): Pack {
  const page = enc.encode('<p>hello</p>'), source = enc.encode('// the source'), card: Card = { v: 1, slug: 'hot-seat', name: 'Hot seat', by: 'mia', idea: 'One seat for everybody', about: 'One seat.', rules: ['Sit down.'], size: 48, page: print(page), source: print(source), says: { '1': 'took the seat' }, no: { '10': 'You already sit there.' }, height: { phone: 400, wide: 400 }, keeper: null, try: [], ...more };
  const raw = enc.encode(JSON.stringify(card)), prints = { program: print(program), card: print(raw), page: print(page), source: print(source) };
  return { id: appId(prints.program, prints.card), card, prints, files: new Map([[prints.program, program], [prints.card, raw], [prints.page, page], [prints.source, source]]) };
}
