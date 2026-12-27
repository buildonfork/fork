import { MONO, SANS, type Letters } from './block-card-letters'; import { blockSvg, CARD } from './block-card';
/** The picture of a chain that was made from a post, 1200 x 630, as an SVG text: the words of the post, big, over the landscape of block 1 in the two colors of the chain.
 * Every letter is an outline. next/og can't write Arabic (it stops), Hebrew (wrong way round), Hindi or Thai (signs in the wrong place), so it only turns the finished drawing into a PNG.
 * Letters our own font does not have come from Google Fonts, emoji from Twemoji: the same two places next/og takes them from. What can't be drawn right is never drawn: `Ink.has` says no, and the picture shows the chain instead. */
export type PicPost = { author: string; handle: string; time: number; text: string; cut: boolean };
export type PicChain = { name: string; ticker: string; /** of block 1. '' = the server did not say, then it is not written either */ hash: string; /** fingerprint of the card, the landscape is drawn from it when there is no hash */ card: string; sides: [string, string]; colors: [string, string]; /** null: the post was removed */ post: PicPost | null };
const W = CARD.width, H = CARD.height, L = 60, R = W - 60, CREAM = '#ECEAE2', MOON = '#F6F1E3', SOFT = '#B9B6AC', DEEP = '#121211', FROM = 'Made from a public post. The author has nothing to do with it.';
/** more than this never fits */
const MOST = 560, /** the landscape lies lower than on other blocks, so the words have the sky */ DOWN = 56, r1 = (v: number) => Math.round(v * 10) / 10;
type Glyph = [width: number, outline: string];

// ---- what a text is made of
const EMOJI = /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Emoji}\p{Emoji_Modifier}|\p{Extended_Pictographic}\u200D|\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3)/u, HAN = /\p{Script=Han}/u, ARAB = /[\p{Script=Arabic}\u0600-\u06FF]/u, RTL = /[\p{Script=Arabic}\p{Script=Hebrew}]/u, EAST = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u30FF\uFF00-\uFFEF]/u;
/** scripts that are right when one letter simply stands beside the next. Arabic is joined below */
const PLAIN = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Common}]$/u;
const pieces = new Intl.Segmenter('en', { granularity: 'grapheme' }), /** the sign U+200C (Persian: do not join here) stands by itself */ split = (t: string) => t.split(/(\u200C)/).flatMap((p) => Array.from(pieces.segment(p), (s) => s.segment));
/** the words as we draw them: 𝗯𝗼𝗹𝗱 letters of X become normal ones, signs nobody sees go, and so does the short link to its own picture at the end */
export const clean = (t: string) => t.normalize('NFC').replace(/[\u{1D400}-\u{1D7FF}]/gu, (c) => c.normalize('NFKC')).replace(/(?:\s*(?:https?:\/\/)?(?:t\.co|pic\.(?:twitter|x)\.com)\/\w+)+\s*$/i, '').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD\uFE0E]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
const emojiCode = (e: string) => [...(e.includes('\u200D') ? e : e.replace(/\uFE0F/g, ''))].map((c) => c.codePointAt(0)!.toString(16)).join('-');

// ---- Arabic: every letter has up to four shapes. Unicode lists them one after the other: alone, at the end, at the start, in the middle
const shapes = new Map<string, string[]>();
for (const [a, z] of [[0xfb50, 0xfbff], [0xfe80, 0xfefc]]) for (let i = a, was = '', l: string[] = []; i <= z; i++) { const c = String.fromCodePoint(i), b = c.normalize('NFKC'); if (b === c) { was = ''; continue; } if (b !== was) shapes.set((was = b), (l = [])); l.push(c); }
function join(t: string): string[] {
  const l: string[] = []; for (const c of split(t)) { const two = l.at(-1) + c; if (l.length && /^ل[اأإآ]$/.test(two)) l[l.length - 1] = two; else l.push(c); }
  const many = (c?: string) => (c === 'ـ' ? 4 : (c && shapes.get(c)?.length) || 0);
  return l.map((c, i) => { const s = shapes.get(c); if (!s || c === 'ـ') return c; const before = many(l[i - 1]) === 4 && s.length > 1, after = s.length === 4 && many(l[i + 1]) > 1; return s[after ? (before ? 3 : 2) : before ? 1 : 0]; });
}

// ---- the letters of a font file
/** reads the outlines out of a TrueType file, 1000 units high, y down */
export function ttf(b: ArrayBuffer): (c: string) => Glyph | null {
  const v = new DataView(b), u = (o: number) => v.getUint16(o), s = (o: number) => v.getInt16(o), at: Record<string, number> = {}; for (let i = 0; i < u(4); i++) { const o = 12 + i * 16; at[String.fromCharCode(...new Uint8Array(b, o, 4))] = v.getUint32(o + 8); }
  const k = 1000 / u(at.head + 18), long = u(at.head + 50), wide = u(at.hhea + 34), subs = Array.from({ length: u(at.cmap + 2) }, (_, i) => at.cmap + v.getUint32(at.cmap + 8 + i * 8)), big = subs.find((o) => u(o) === 12), small = subs.find((o) => u(o) === 4);
  const id = (c: number) => {
    if (big) for (let i = 0, n = v.getUint32(big + 12); i < n; i++) { const o = big + 16 + i * 12; if (c >= v.getUint32(o) && c <= v.getUint32(o + 4)) return v.getUint32(o + 8) + c - v.getUint32(o); }
    if (small && c < 65536) { const n = u(small + 6); for (let i = 0; i < n; i += 2) { const end = small + 14 + i, start = end + n + 2; if (c > u(end)) continue; if (c < u(start)) return 0; const far = u(start + n * 2); if (!far) return (c + u(start + n)) & 65535; const g = u(start + n * 2 + far + (c - u(start)) * 2); return g && (g + u(start + n)) & 65535; } }
    return 0;
  };
  type M = [number, number, number, number, number, number];
  const draw = (g: number, m: M, deep = 0): string => {
    const loca = (i: number) => at.glyf + (long ? v.getUint32(at.loca + i * 4) : u(at.loca + i * 2) * 2); let o = loca(g); if (loca(g + 1) <= o || deep > 5) return ''; const n = s(o); o += 10; let d = '';
    if (n < 0) for (;;) { const f = u(o), part = u(o + 2); o += 4; let x: number, y: number; if (f & 1) { x = s(o); y = s(o + 2); o += 4; } else { x = v.getInt8(o); y = v.getInt8(o + 1); o += 2; } if (!(f & 2)) x = y = 0; const f2 = () => { o += 2; return s(o - 2) / 16384; }; let q = [1, 0, 0, 1]; if (f & 8) { const z = f2(); q = [z, 0, 0, z]; } else if (f & 64) q = [f2(), 0, 0, f2()]; else if (f & 128) q = [f2(), f2(), f2(), f2()]; const [a, e, c, h, tx, ty] = m; d += draw(part, [a * q[0] + c * q[1], e * q[0] + h * q[1], a * q[2] + c * q[3], e * q[2] + h * q[3], a * x + c * y + tx, e * x + h * y + ty], deep + 1); if (!(f & 32)) return d; }
    const ends = Array.from({ length: n }, (_, i) => u(o + i * 2)), all = ends[n - 1] + 1; o += n * 2; o += 2 + u(o); const flags: number[] = []; while (flags.length < all) { const f = v.getUint8(o++); flags.push(f); if (f & 8) for (let t = v.getUint8(o++); t; t--) flags.push(f); }
    const read = (short: number, same: number) => { let p = 0; return flags.map((f) => { if (f & short) p += f & same ? v.getUint8(o++) : -v.getUint8(o++); else if (!(f & same)) { p += s(o); o += 2; } return p; }); }, xs = read(2, 16), ys = read(4, 32), P = (i: number): [number, number] => [Math.round((m[0] * xs[i] + m[2] * ys[i] + m[4]) * k), Math.round(-(m[1] * xs[i] + m[3] * ys[i] + m[5]) * k)], half = (a: number[], z: number[]): [number, number] => [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
    let from = 0; for (const end of ends) { const l = end - from + 1, i = (q: number) => from + (q % l), on = (q: number) => flags[i(q)] & 1; if (l > 1) { let f = 0; while (f < l && !on(f)) f++; const none = f === l; if (none) f = 0; const start = none ? half(P(i(l - 1)), P(i(0))) : P(i(f)); d += `M${start.join(' ')}`; for (let q = none ? 0 : 1; q < l + (none ? 0 : 1); q++) { const a = f + q; if (on(a)) d += `L${P(i(a)).join(' ')}`; else { const to = on(a + 1) ? P(i(a + 1)) : half(P(i(a)), P(i(a + 1))); d += `Q${P(i(a)).join(' ')} ${to.join(' ')}`; if (on(a + 1)) q++; } } d += 'Z'; } from = end + 1; }
    return d;
  };
  return (c) => { const g = id(c.codePointAt(0)!); return g ? [Math.round(u(at.hmtx + Math.min(g, wide - 1) * 4) * k), draw(g, [1, 0, 0, 1, 0, 0])] : null; };
}

/** all the letters and emoji one picture needs */
export class Ink {
  g = new Map<string, Glyph | null>(); pics = new Map<string, string>();
  glyph(c: string): Glyph | null { return (SANS.g[c] as Glyph | undefined) ?? this.g.get(c) ?? null; }
  /** can every sign of this text be drawn right? */
  has(t: string) { return t.split('\n').every((p) => join(p).every((c) => c === ' ' || c === '\u200C' || (EMOJI.test(c) ? this.pics.has(emojiCode(c)) : !!this.glyph(c)))); }
}
const AGENT = 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1';
/** asks for exactly the letters these texts need. What does not come in time is missing in the ink, nothing is thrown */
export async function getInk(texts: string[], ms: number): Promise<Ink> {
  const ink = new Ink(), signal = AbortSignal.timeout(ms), jobs: Promise<unknown>[] = [], found: Array<{ rank: number; list: string[]; get: (c: string) => Glyph | null }> = [];
  const font = async (rank: number, family: string, list: string[]) => {
    if (!list.length) return; const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(list.join(''))}`, { headers: { 'User-Agent': AGENT }, signal })).text(), url = css.match(/src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('truetype'\)/)?.[1]; if (!url) return;
    const f = await fetch(url, { signal }); if (f.ok) found.push({ rank, list, get: ttf(await f.arrayBuffer()) });
  };
  const add = (p: Promise<unknown>) => jobs.push(p.catch(() => {}));
  for (const t of texts) {
    const all = [...new Set(t.split('\n').flatMap(join))].filter((c) => c !== ' '), signs = all.filter((c) => EMOJI.test(c)), rest = all.filter((c) => !EMOJI.test(c) && !SANS.g[c] && [...c].length === 1 && PLAIN.test(c)), east = rest.filter((c) => EAST.test(c)), arab = rest.filter((c) => ARAB.test(c)), other = rest.filter((c) => !EAST.test(c) && !ARAB.test(c));
    for (const e of signs.slice(0, 60)) add(fetch(`https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${emojiCode(e)}.svg`, { signal }).then(async (r) => { const s = r.ok && (await r.text()).match(/^<svg[^>]*viewBox="0 0 36 36"[^>]*>(.*)<\/svg>\s*$/s)?.[1]; if (s) ink.pics.set(emojiCode(e), s); }));
    // the same Chinese sign looks a little different in Japan, Korea and China: the language of the text decides
    const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t), first = kana ? 'JP' : /\p{Script=Hangul}/u.test(t) ? 'KR' : HAN.test(t) ? 'SC' : 'JP'; [first, ...['SC', 'JP', 'TC', 'KR'].filter((x) => x !== first)].forEach((x, i) => add(font(i, `Noto+Sans+${x}:wght@500`, east)));
    add(font(0, 'Noto+Sans+Arabic:wght@500', arab)); const latin = other.filter((c) => !/\p{Script=Hebrew}/u.test(c)); add(font(0, 'Noto+Sans+Hebrew:wght@500', other.filter((c) => /\p{Script=Hebrew}/u.test(c))));
    ['Archivo:wght@500', 'Noto+Sans:wght@500', 'Noto+Sans+Symbols:wght@500', 'Noto+Sans+Symbols+2', 'Noto+Sans+Math', ...(/\p{Script=Armenian}/u.test(t) ? ['Noto+Sans+Armenian:wght@500'] : []), ...(/\p{Script=Georgian}/u.test(t) ? ['Noto+Sans+Georgian:wght@500'] : [])].forEach((x, i) => add(font(i, x, latin)));
  }
  await Promise.all(jobs); for (const f of found.sort((a, b) => a.rank - b.rank)) for (const c of f.list) if (!ink.g.get(c)) { const g = f.get(c); if (g && (g[1] || /\s/.test(c))) ink.g.set(c, g); } return ink;
}

// ---- lines
type Sign = { c: string; /** 1000 units high */ w: number; ls: number };
const signs = (ink: Ink, t: string, ls: number): Sign[] => { const l = join(t); return l.map((c, i) => { const own = SANS.g[c], tight = own || /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u.test(c) ? ls : 0; return { c, ls: tight, w: c === '\u200C' ? 0 : EMOJI.test(c) ? 1160 : (ink.glyph(c)?.[0] ?? 0) + tight + (SANS.k[c + l[i + 1]] ?? 0) }; }); }, long = (l: Sign[]) => l.reduce((a, s) => a + s.w, 0);
/** the order in which the signs of one line stand, from left to right (a short form of the rules of Unicode: words from right to left, numbers and Latin words inside them from left to right) */
export function order(l: string[], rtl: boolean): number[] {
  const n = l.length, base = rtl ? 1 : 0, kind = l.map((c, i) => (RTL.test(c) ? 'R' : /\p{Nd}/u.test(c) ? 'N' : /\p{L}/u.test(c) || (/[@#]/.test(c) && /[A-Za-z0-9_]/.test(l[i + 1] ?? '')) || (c === '_' && /\w/.test(l[i - 1] ?? '')) ? 'L' : '')); if (!rtl && !kind.includes('R')) return l.map((_, i) => i);
  for (let i = 0; i < n; i++) if (!kind[i]) { if (/[.,:/]/.test(l[i]) && kind[i - 1] === 'N' && kind[i + 1] === 'N') kind[i] = 'N'; else if (/[%$€£]/.test(l[i]) && (kind[i - 1] === 'N' || kind[i + 1] === 'N')) kind[i] = 'N'; }
  let strong = rtl ? 'R' : 'L'; for (let i = 0; i < n; i++) if (kind[i] === 'N') { if (strong === 'L') kind[i] = 'L'; } else if (kind[i]) strong = kind[i];
  for (let i = 0; i < n; i++) if (!kind[i]) { let z = i; while (z < n && !kind[z]) z++; const side = (k?: string) => (k ? (k === 'L' ? 'L' : 'R') : rtl ? 'R' : 'L'), a = side(kind[i - 1]), e = side(kind[z]); for (; i < z; i++) kind[i] = a === e ? a : rtl ? 'R' : 'L'; i--; }
  const level = kind.map((k) => (k === 'R' ? 1 : k === 'N' ? 2 : base ? 2 : 0)), o = l.map((_, i) => i); for (let v = 2; v > 0; v--) for (let i = 0; i < n; i++) if (level[o[i]] >= v) { let z = i; while (z < n && level[o[z]] >= v) z++; o.splice(i, z - i, ...o.slice(i, z).reverse()); i = z; } return o;
}
const isRtl = (t: string) => { const c = t.match(/\p{L}/u)?.[0]; return !!c && RTL.test(c); }, MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '«': '»', '»': '«', '<': '>', '>': '<', '{': '}', '}': '{' };
/** draws one line. at: its left edge, or its right edge with end */
function line(ink: Ink, l: Sign[], x: number, y: number, size: number, color: string, o: { rtl?: boolean; end?: boolean } = {}): string {
  const k = size / 1000; let at = o.end ? x - long(l) * k : x, d = '', pics = ''; const ord = order(l.map((s) => s.c), !!o.rtl), odd = !!o.rtl;
  for (const i of ord) { const s = l[i]; if (EMOJI.test(s.c)) { pics += `<svg x="${r1(at + 40 * k)}" y="${r1(y - 0.86 * size)}" width="${r1(1.08 * size)}" height="${r1(1.08 * size)}" viewBox="0 0 36 36">${ink.pics.get(emojiCode(s.c)) ?? ''}</svg>`; } else { const near = [l[i - 1], l[i + 1]].some((q) => q && /[A-Za-z]/.test(q.c)), g = ink.glyph(odd && !near && MIRROR[s.c] ? MIRROR[s.c] : s.c); if (g?.[1]) d += `<path transform="translate(${r1((at - x) / k)})" d="${g[1]}"/>`; } at += s.w * k; }
  return (d && `<g transform="translate(${r1(x)} ${r1(y)}) scale(${Math.round(k * 1e5) / 1e5})" fill="${color}">${d}</g>`) + pics;
}
const NOT_FIRST = /^[、。，．,.!?！？)）」』】〕］｝》〉…:：;；ーゃゅょっぁぃぅぇぉャュョッァィゥェォ々％%”’]$/, NOT_LAST = /^[「『（(【〔［｛《〈“‘]$/;
/** breaks one paragraph into lines of this width (1000 units high) */
function wrap(l: Sign[], room: number): { l: Sign[][]; broken: boolean } {
  const out: Sign[][] = []; let at: Sign[] = [], w = 0, broken = false;
  for (const s of l) {
    if (s.c === ' ' && !at.length) continue; at.push(s); w += s.w; if (w <= room || s.c === ' ' || at.length < 2) continue;
    let i = at.length - 1; const free = (q: number) => at[q - 1].c === ' ' || at[q].c === ' ' || ((EAST.test(at[q].c) || EAST.test(at[q - 1].c) || EMOJI.test(at[q].c) || EMOJI.test(at[q - 1].c)) && !/\p{Script=Hangul}/u.test(at[q - 1].c + at[q].c) && !NOT_FIRST.test(at[q].c) && !NOT_LAST.test(at[q - 1].c)); while (i > 0 && !free(i)) i--; if (!i) { i = at.length - 1; broken = true; }
    const next = at.slice(i); at = at.slice(0, i); while (at.at(-1)?.c === ' ') at.pop(); out.push(at); while (next[0]?.c === ' ') next.shift(); at = next; w = long(at);
  }
  while (at.at(-1)?.c === ' ') at.pop(); if (at.length) out.push(at); return { l: out, broken };
}
/** the same number of lines, but about equally long, so no word stands alone at the end */
function even(s: Sign[], room: number, had: Sign[][]): Sign[][] { let best = had; if (had.length > 1 && had.length < 5) for (let w = room * 0.97; w > room * 0.5; w -= room * 0.03) { const n = wrap(s, w); if (n.broken || n.l.length > had.length) break; best = n.l; } return best; }
type Block = { l: Array<{ s: Sign[]; rtl: boolean }>; size: number; step: number };
/** the words of the post at the biggest size at which all of them fit. Too long: cut, with … */
function setPost(ink: Ink, text: string, cut: boolean, room: number, high: number): Block {
  const all = split(text), short = all.length > MOST, parts = (short ? all.slice(0, MOST).join('') : text).split('\n').map((t) => ({ s: signs(ink, t, -24), rtl: isRtl(t) })), only = all.every((c) => c === ' ' || c === '\n' || EMOJI.test(c)), east = EAST.test(text), lead = east || RTL.test(text) || /\p{Emoji_Presentation}/u.test(text) ? 1.34 : 1.18;
  // down to 32 when all of it fits then. If not even that is enough, it is cut at 38, where it reads better
  for (let size = only ? 170 : 124, end = false; ; size -= 2) {
    if (size < 32) { size = 38; end = true; }
    const step = size * (size < 48 ? lead + 0.06 : lead), w = (room * 1000) / size, set = parts.map((p) => ({ ...p, ...wrap(p.s, w) })), l = set.flatMap((p) => p.l.map((s) => ({ s, rtl: p.rtl }))), most = Math.floor((high - size) / step) + 1, last = end;
    if (!last && (l.length > most || (size > 50 && set.some((p) => p.broken)))) continue;
    const over = l.length > most || short || cut; if (l.length > most) l.length = most; if (!over) return { l: set.flatMap((p) => even(p.s, w, p.l).map((s) => ({ s, rtl: p.rtl }))), size, step }; if (over && l.length) { const z = l[l.length - 1], dots: Sign = { c: '…', ls: 0, w: SANS.g['…'][0] }; z.s = [...z.s]; while (z.s.length > 1 && (long(z.s) + dots.w > w || /^[ .,;:、。…]$/.test(z.s.at(-1)!.c))) z.s.pop(); const gap = z.s.findLastIndex((q) => q.c === ' '); if (l.length === most && gap > 0 && z.s.length - gap < 16 && !east) z.s.length = gap; z.s.push(dots); } return { l, size, step };
  }
}

// ---- the picture
/** one line in our own letters */
function word(t: string, x: number, y: number, size: number, color: string, o: { ls?: number; end?: boolean; f?: Letters } = {}) { const f = o.f ?? SANS; let w = 0, d = ''; const l = [...t]; l.forEach((c, i) => { const g = f.g[c] ?? f.g[c.normalize('NFD')[0]] ?? f.g['-']; if (g[1]) d += `<path transform="translate(${r1(w)})" d="${g[1]}"/>`; w += g[0] + (o.ls ?? 0) + (f.k[c + l[i + 1]] ?? 0); }); const k = size / 1000; return { w: w * k, svg: `<g transform="translate(${r1(o.end ? x - w * k : x)} ${r1(y)}) scale(${Math.round(k * 1e5) / 1e5})" fill="${color}">${d}</g>` }; }
const fit = (t: string, size: number, room: number, ls = 0) => Math.min(size, (size * room) / word(t, 0, 0, size, '', { ls }).w);
const day = (ms: number) => { const t = new Date(ms); return Number.isFinite(t.getTime()) && ms > 0 ? `${t.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[t.getUTCMonth()]} ${t.getUTCFullYear()}` : ''; };
const color = (c: unknown, or: string) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : or);
/** the landscape of the block, with the moon engraved and the light of the two sides in the lines of the road and of the dunes */
function land(hash: string, a: string, b: string): string {
  const all = blockSvg({ chain: 'x', holders: false, n: 1, time: 0, hash, maker: '', name: '' }, 'later'), cutAt = all.indexOf('<g class="say">'); let s = all.slice(all.indexOf('<defs>'), cutAt);
  s = s.replace(/<g class="moon">.*?<\/g>/s, (m) => { const [cx, cy, r] = [...m.matchAll(/c[xy]="([\d.]+)"|r="([\d.]+)"/g)].slice(3, 6).map((q) => Number(q[1] ?? q[2])); let d = ''; for (let y = -r + 3; y < r; y += 5.2) { const w = Math.sqrt(r * r - y * y); d += `M${r1(cx - w)} ${r1(cy + y)}h${r1(2 * w)}`; } return `<circle cx="${cx}" cy="${cy}" r="${r1(r * 2.3)}" fill="url(#bc-halo)" opacity=".6"/><path d="${d}" stroke="url(#tp-two)" stroke-width="1.8" opacity=".7"/>`; });
  s = s.replace(/<path class="r" style="--i:(\d+)" d="([^"]+)" fill="[^"]+"\/>/g, (_, i, d) => `<path d="${d}" fill="${Number(i) < 7 ? a : b}"/>`);
  let hill = 0; const hills = [...s.matchAll(/<g class="l"/g)].length; s = s.replace(/<g class="l".*?<\/g>/gs, (g) => { const i = hill++; return i < hills - 2 ? g : g.replaceAll(`stroke="${CREAM}"`, `stroke="${i === hills - 2 ? a : b}"`); });
  return `<defs><linearGradient id="tp-two" gradientUnits="userSpaceOnUse" x1="640" y1="0" x2="1120" y2="0"><stop offset=".3" stop-color="${a}"/><stop offset=".7" stop-color="${b}"/></linearGradient><linearGradient id="tp-top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DEEP}" stop-opacity=".72"/><stop offset=".6" stop-color="${DEEP}" stop-opacity=".42"/><stop offset=".78" stop-color="${DEEP}" stop-opacity="0"/></linearGradient><linearGradient id="tp-low" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff"/></linearGradient><mask id="tp-mask"><path d="M0 440H${W}V${H}H0Z" fill="url(#tp-low)"/></mask><linearGradient id="tp-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DEEP}" stop-opacity="0"/><stop offset=".42" stop-color="${DEEP}" stop-opacity=".84"/><stop offset="1" stop-color="${DEEP}" stop-opacity=".94"/></linearGradient><linearGradient id="tp-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${DEEP}" stop-opacity=".94"/><stop offset=".34" stop-color="${DEEP}" stop-opacity=".86"/><stop offset=".56" stop-color="${DEEP}" stop-opacity=".3"/><stop offset=".68" stop-color="${DEEP}" stop-opacity=".3"/><stop offset=".78" stop-color="${DEEP}" stop-opacity=".84"/><stop offset="1" stop-color="${DEEP}" stop-opacity=".84"/></linearGradient></defs><g transform="translate(0 ${DOWN})">${s}</g><path d="M0 0H${W}V${H}H0Z" fill="url(#tp-top)"/><path d="M0 440H${W}V${H}H0Z" fill="url(#tp-side)" mask="url(#tp-mask)"/><path d="M0 545H${W}V${H}H0Z" fill="url(#tp-foot)"/>`;
}
const head = () => word('Fork', 114, 78, 38, CREAM, { ls: -22 }).svg + word('buildonfork.com', R, 76, 25, CREAM, { ls: -6, end: true }).svg;
const sheet = (s: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><path d="M0 0H${W}V${H}H0Z" fill="${DEEP}"/>${s}</svg>`;

export function tweetSvg(c: PicChain, ink: Ink): string {
  const a = color(c.colors[0], CREAM), b = color(c.colors[1], MOON), p = c.post, text = p ? clean(p.text) : '', words = !!text && ink.has(split(text).slice(0, MOST).join('')); let say = head();
  const block = (y: number) => { const h = c.hash && `${c.hash.slice(0, 6)}…${c.hash.slice(-6)}`, w = word(h, R, y, 22, SOFT, { f: MONO, end: true }); return w.svg + word('Block 1', R - w.w - (h ? 18 : 0), y, 30, CREAM, { ls: -10, end: true }).svg; };
  const who = (x: number, y: number, before = '') => { // name, @handle, date
    if (!p) return ''; const name = clean(p.author).replace(/\n/g, ' '), when = day(p.time), tail = `@${p.handle}${when ? `  ·  ${when}` : ''}`, size = 30, tw = word(tail, 0, 0, size, '', { ls: -8 }).w, lead = before ? word(before, x, y, size, SOFT, { ls: -8 }) : { w: 0, svg: '' }; let out = lead.svg, at = x + lead.w;
    if (name && ink.has(name)) { let l = signs(ink, name, -10); const room = ((R - at - tw - 14) * 1000) / size; if (long(l) > room) { while (l.length && long(l) + SANS.g['…'][0] > room) l = l.slice(0, -1); l.push({ c: '…', ls: 0, w: SANS.g['…'][0] }); } out += line(ink, l, at, y, size, CREAM, { rtl: isRtl(name) }); at += (long(l) * size) / 1000 + 14; }
    return out + word(tail, at, y, size, SOFT, { ls: -8 }).svg; };
  const ticker = c.ticker ? '$' + c.ticker : '';
  if (words) {
    const top = 122, high = 284, t = setPost(ink, text, p!.cut, R - L, high), tall = t.size * 0.76 + (t.l.length - 1) * t.step, y0 = top + t.size * 0.76 + Math.max(0, (high - tall) / 2) * 0.55;
    say += t.l.map((l, i) => line(ink, l.s, l.rtl ? R : L - t.size * 0.04, y0 + i * t.step, t.size, CREAM, { rtl: l.rtl, end: l.rtl })).join('') + who(L, y0 + (t.l.length - 1) * t.step + Math.max(50, t.size * 0.3 + 38));
    const s = fit(c.name, 58, 560, -30), n = word(c.name, L - 2, 560, s, CREAM, { ls: -30 }); say += n.svg + (ticker ? word(ticker, L + n.w + 16, 560, 30, SOFT, { ls: -6 }).svg : '') + block(560) + word(FROM, R, 602, 25, SOFT, { ls: -4, end: true }).svg;
  } else {
    const s = fit(c.name, 150, R - L, -38), y = 262, z = Math.min(1, (R - L) / (word(`${c.sides[0]}  or  ${c.sides[1]}`, 0, 0, 58, '', { ls: -20 }).w)) * 58; say += word(c.name, L - s * 0.06, y, s, CREAM, { ls: -38 }).svg;
    const pic = !!p && !text; if (pic) say += who(L, 330, 'A picture by '); else { const one = word(c.sides[0], L - 2, 346, z, a, { ls: -20 }), or = word('or', L + one.w + z * 0.26, 346, z, SOFT, { ls: -20 }); say += one.svg + or.svg + word(c.sides[1], L + one.w + or.w + z * 0.56, 346, z, b, { ls: -20 }).svg; if (p) say += who(L, 404, 'Read the post  ·  '); }
    if (p) say += (ticker ? word(ticker, L, 560, 40, CREAM, { ls: -10 }).svg : '') + block(560) + word(FROM, R, 602, 25, SOFT, { ls: -4, end: true }).svg; else say += block(590);
  }
  return sheet(land(c.hash || c.card, a, b) + say);
}
/** the picture of the page buildonfork.com/this */
export const thisSvg = () => sheet(land('f04c7415'.repeat(8), CREAM, MOON) + head() + word('A post on X', L - 6, 236, 124, CREAM, { ls: -40 }).svg + word('gets its own chain', L - 6, 362, 124, CREAM, { ls: -40 }).svg);
/** the texts of a post for which letters must be loaded */
export const inkTexts = (p: PicPost | null) => (p ? [split(clean(p.text)).slice(0, MOST).join(''), clean(p.author)].filter(Boolean) : []);
