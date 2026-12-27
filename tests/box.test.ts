import { expect, test } from 'vitest'; import { cleanName, cleanNames, hideKey, pack, refuse, MOST_PAGE } from '../src/lib/box'; import { ideaBy } from '../src/lib/box';
// what needs no browser
const key = Uint8Array.from({ length: 32 }, (_, i) => (i ? i : 9)), hex = [...key].map((v) => v.toString(16).padStart(2, '0')).join(''), FF = new Uint8Array(32).fill(255), at = (n: number, ...places: number[]) => { const s = new Uint8Array(n).fill(9); for (const p of places) s.set(key, p); return s; };
test('the own key is gone at every place, and nothing else changes', () => {
  for (let p = 0; p <= 40; p++) { const s = at(72, p), was = s.slice(), o = hideKey(s, key); expect(o.slice(p, p + 32)).toEqual(FF); expect([...o.slice(0, p), ...o.slice(p + 32)]).toEqual(Array(40).fill(9)); expect(s).toEqual(was); }
  const two = hideKey(at(200, 0, 32, 168), key); expect([two.slice(0, 64), two.slice(168)]).toEqual([new Uint8Array(64).fill(255), FF]);
  // a key that begins with the byte before it, one byte wrong, cut off at the end, no key at all
  const near = at(64, 10); near[41] ^= 1; expect(hideKey(near, key)).toEqual(near); expect(hideKey(at(40, 8).slice(0, 39), key)).toEqual(at(40, 8).slice(0, 39)); expect(hideKey(at(64, 3), null)).toEqual(at(64, 3)); expect(hideKey(new Uint8Array(0), key).length).toBe(0);
  const same = new Uint8Array(32).fill(4), s = new Uint8Array(70).fill(4); expect([...hideKey(s, same)]).toEqual([...Array(64).fill(255), ...Array(6).fill(4)]);
});
test('names are plain letters', () => {
  expect(cleanName('<img src=x onerror=alert(1)>')).toBe('img srcx onerroralert1'); expect(cleanName('a\u202eb\u200b\u0000&amp;"\'`c')).toBe('abampc'); expect(cleanName('Zoë_7.x  y')).toBe('Zoë_7.x y'); expect([...cleanName('x'.repeat(99))].length).toBe(24); expect(cleanName('9xQe…Vb2k')).toBe('9xQe…Vb2k');
  expect(cleanNames({ [hex]: 'mia', ['a'.repeat(64)]: 'leo', nothex: 'x', ['b'.repeat(64)]: '<>' }, hex)).toEqual({ ['a'.repeat(64)]: 'leo' });
});
test('our rules stand before the first byte of the page', () => {
  const page = '<!doctype html><head><meta http-equiv="Content-Security-Policy" content="default-src *">', t = pack(page); expect(t.endsWith(page)).toBe(true); const before = t.slice(0, -page.length); expect(before).toMatch(/Content-Security-Policy" content="default-src 'none';/); expect(before.match(/<script>/g)!.length).toBe(1); expect(before.endsWith('</script>')).toBe(true); expect(before.indexOf('Content-Security-Policy')).toBeLessThan(before.indexOf('<script>'));
  new Function(before.slice(before.indexOf('<script>') + 8, -9)); expect(before.slice(before.indexOf('<script>') + 8, -9)).not.toMatch(/<\/script|<!--/i);
});
test('pages that are not even opened', () => {
  for (const t of ['<link rel=preconnect>', '<IFRAME\nsrc=x>', '<frame>', '<object/data=x>', '<embed>', '<base href=x>', '<template shadowrootmode="open">', '<template id=a\n shadowRootMode=closed>']) expect(refuse('<p>hi</p>' + t), t).toMatch(/may not use/);
  for (const t of ['<p>links and frames</p>', 'if(a<link)x()', '<template id=t></template>', '<framework>', '<header><linkx>']) expect(refuse(t), t).toBe(''); expect(refuse('ä'.repeat(MOST_PAGE / 2 + 1))).toMatch(/too big/); expect(refuse('  ')).toMatch(/no page/);
});
test('who had the idea', () => { expect(ideaBy('Fork')).toBe('Idea by Fork'); expect(ideaBy('@Fork')).toBe('Idea by somebody who says they are @Fork'); expect(ideaBy('mia_1')).toBe('Idea by somebody who says they are @mia_1'); });
