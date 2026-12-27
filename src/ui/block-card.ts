import { MONO, SANS, type Letters } from './block-card-letters';
/** The picture of one block, 1200 x 630, as an SVG text. The landscape is drawn from the hash of the block: the same block always looks the same, no two blocks look alike.
 * No clock, no browser, no fonts, so the server and the page draw exactly the same picture. */
export type CardBlock = { chain: string; /** on the $FORK chain: holders make the blocks */ holders: boolean; n: number; time: number; hash: string; /** '' = Fork's server */ maker: string; name: string; /** the block brought this app into the chain */ app?: CardApp };
/** an app: the idea in the person's own words and who had it. by '': a plain sentence, not an idea. say: the small line above the name */
export type CardApp = { id: string; name: string; idea: string; by: string; say: string };
export const CARD = { width: 1200, height: 630 };
const W = 1200, H = 630, CREAM = '#ECEAE2', MOON = '#F6F1E3', SOFT = '#ABA89E', PAGE = '#1C1C1B', DEEP = '#121211';
export const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
export const madeBy = (b: CardBlock) => (b.maker ? b.name || shortKey(b.maker) : b.holders ? 'Fork' : 'Fork’s server');
const shortKey = (k: string) => k.slice(0, 4) + '…' + k.slice(-4), r1 = (v: number) => Math.round(v * 10) / 10;

/** numbers from the hash, always the same ones */
function dice(hash: string) { let s = 0x9e3779b9; for (let i = 0; i < hash.length; i += 8) s = Math.imul(s ^ parseInt(hash.slice(i, i + 8), 16), 0x85ebca6b) ^ (s >>> 13); return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
type P = [number, number];
/** a soft line through these points */
const soft = (p: P[], start = 'M') => { let o = `${start}${r1(p[0][0])} ${r1(p[0][1])}`; for (let i = 1; i < p.length - 1; i++) o += `Q${r1(p[i][0])} ${r1(p[i][1])} ${r1((p[i][0] + p[i + 1][0]) / 2)} ${r1((p[i][1] + p[i + 1][1]) / 2)}`; const z = p[p.length - 1]; return o + `L${r1(z[0])} ${r1(z[1])}`; };
/** one line of text as outlines. end: it ends at x instead of starting there */
function words(f: Letters, t: string, x: number, y: number, size: number, color: string, o: { ls?: number; end?: boolean } = {}) {
  let w = 0, d = ''; const l = [...t]; l.forEach((c, i) => { const g = f.g[c] ?? f.g[c.normalize('NFD')[0]] ?? f.g[c === '\n' ? ' ' : '-']; if (g[1]) d += `<path transform="translate(${r1(w)})" d="${g[1]}"/>`; w += g[0] + (o.ls ?? 0) + (f.k[c + l[i + 1]] ?? 0); }); const k = size / 1000; return { w: w * k, svg: `<g transform="translate(${r1(o.end ? x - w * k : x)} ${r1(y)}) scale(${k})" fill="${color}">${d}</g>` };
}
/** the biggest size at which it still fits */
const fit = (f: Letters, t: string, size: number, room: number, ls = 0) => Math.min(size, (size * room) / words(f, t, 0, 0, size, '', { ls }).w);

/** a text in lines that fit. The letters get smaller until all of it has room */
function lines(t: string, size: number, room: number, high: number): { l: string[]; size: number } {
  for (let z = size; ; z -= 1) { const l: string[] = []; let at = ''; for (const w of t.split(/\s+/)) { const n = at ? at + ' ' + w : w; if (at && words(SANS, n, 0, 0, z, '', { ls: -8 }).w > room) { l.push(at); at = w; } else at = n; } l.push(at); if (l.length * z * 1.3 <= high || z <= 17) return { l, size: z }; }
}
/** the words of an app picture */
function appWords(a: CardApp): string {
  const s = fit(SANS, a.name, 104, 700, -38), idea = lines(a.by ? `“${a.idea.trim().replace(/^["“]+|["”]+$/g, '')}”` : a.idea, 33, 640, 142), top = 294, by = /^(Fork|somebody .*)$/.test(a.by) ? `Idea by ${a.by}` : `Idea by somebody who says they are ${/^\w{1,15}$/.test(a.by) ? '@' : ''}${a.by}`, z = Math.min(24, fit(SANS, by, 24, 640, -6));
  return words(SANS, a.say, 60, 152, 25, SOFT, { ls: -8 }).svg + words(SANS, a.name, 60 - s * 0.05, 240, s, CREAM, { ls: -38 }).svg + idea.l.map((t, i) => words(SANS, t, 60, top + i * idea.size * 1.3, idea.size, CREAM, { ls: -8 }).svg).join('') + (a.by ? words(SANS, by, 60, top + (idea.l.length - 1) * idea.size * 1.3 + 44, z, SOFT, { ls: -6 }).svg : '');
}
/** the picture of an app that is not in a block yet */
export const appSvg = (a: CardApp, mark = '', cls = '') => blockSvg({ chain: 'fork', holders: true, n: 0, time: 0, hash: a.id, maker: '', name: '', app: a }, mark, cls);

export function blockSvg(b: CardBlock | null, /** where the logo is. 'later': only leave the room for it */ mark = '', cls = '') {
  const rnd = dice(b?.hash || '5aXK'.repeat(4)), pick = (a: number, z: number) => a + rnd() * (z - a), HOR = 372;
  const mx = pick(800, 990), my = pick(238, 268), mr = pick(112, 138);
  /** a slow wave made of a few slower ones, between -1 and 1 */
  const wave = (len: number) => { const a = [pick(0, 7), pick(0, 7), pick(0, 7)], l = [len, len * pick(0.42, 0.56), len * pick(0.2, 0.27)]; return (x: number) => (Math.sin(x / l[0] + a[0]) + 0.5 * Math.sin(x / l[1] + a[1]) + 0.2 * Math.sin(x / l[2] + a[2])) / 1.7; };
  let out = '', layer = 0; const put = (s: string) => { out += `<g class="l" style="--i:${layer++}">${s}</g>`; };
  /** a hill: a dark body and lines that run along its slope */
  const hill = (top: (x: number) => number, foot: (x: number) => number, lines: number, drift: number, light: number, body: string, step = 40, swell = 9) => {
    const xs: number[] = []; for (let x = -40; x <= W + 40; x += step) xs.push(x); const f = wave(260), at = (k: number, x: number) => { const t = k / lines, e = t ** 1.25; return top(x + drift * k) * (1 - e) + foot(x) * e + f(x + k * 9) * swell * Math.sin(Math.PI * t); };
    let s = `<path d="${soft(xs.map((x) => [x, top(x)] as P))}V${H + 10}H-40Z" fill="${body}"/>`; const deep = [1, 0.62, 0.42, 0.28];
    deep.forEach((o, q) => { let d = ''; for (let k = Math.floor((lines * q) / 4) + (q ? 1 : 0); k <= (lines * (q + 1)) / 4; k++) d += soft(xs.map((x) => [x, Math.max(at(k, x), top(x))] as P)); s += `<path d="${d}" stroke="${CREAM}" stroke-opacity="${r1(light * o * 100) / 100}" stroke-width="${q ? 0.9 : 1.1}" fill="none"/>`; }); put(s);
  };
  // the night and the moon
  let dots = ''; for (let i = 0; i < 520; i++) { const y = HOR - 260 * rnd() ** 2.2; dots += `M${Math.round(rnd() * W)} ${r1(y)}h.1`; }
  const haze = Array.from({ length: 30 }, (_, i) => { const y = HOR - 4 - i * i * 0.2 - i * 2, a = pick(-80, W), l = pick(260, 900); return `M${r1(a)} ${r1(y)}h${r1(l)}`; }).join('');
  put(`<path d="${dots}" stroke="${CREAM}" stroke-opacity=".34" stroke-width="1.3" stroke-linecap="round"/>`);
  out += `<g class="moon"><circle cx="${r1(mx)}" cy="${r1(my)}" r="${r1(mr * 2.3)}" fill="url(#bc-halo)"/><circle cx="${r1(mx)}" cy="${r1(my)}" r="${r1(mr)}" fill="${MOON}"/></g>`;
  put(`<rect y="${HOR - 150}" width="${W}" height="190" fill="url(#bc-mist)"/><path d="${haze}" stroke="${CREAM}" stroke-opacity=".12" stroke-width=".8"/>`);
  // far hills
  for (let i = 0; i < 3; i++) { const f = wave(150 - i * 22), g = wave(48), up = [24, 20, 14][i], base = [364, 374, 386][i]; hill((x) => base - (f(x) * 0.8 + 0.5) * up - g(x) * 3.5, () => base + 46, 9, 5, 0.32 + i * 0.05, ['#242423', '#20201F', '#1B1B1A'][i], 20); }
  // the hill between the two roads, in front of the moon
  const px = mx - pick(-26, 40), pw = pick(150, 190), ph = pick(76, 104), rough = wave(38); hill((x) => HOR + 34 - ph * Math.exp(-(((x - px) / pw) ** 2) * 1.5) - 6 * Math.exp(-(((x - px) / 60) ** 2)) - rough(x) * 2.4, (x) => 470 + 16 * Math.sin((x - px) / 160), 22, 0, 0.36, '#161615', 24);
  // the road, lying on the ground: every point (X, Z) is seen from a little above it
  const eye = mx - pick(110, 160), see = (X: number, Z: number): P => [eye + (X / Z) * 600, HOR + 20 + 228 / Z], side = rnd() < 0.5 ? -1 : 1, bend = pick(0.28, 0.5) * side, turn = pick(0, 0.8), split = pick(1.5, 1.8), lean = pick(0.1, 0.35), wl = pick(1.5, 2.6), wr = pick(2.7, 3.9), sl = pick(1.6, 2.2), ease = (t: number) => { const v = Math.max(0, t); return (v * v) / (0.5 + v); };
  const mid = (Z: number) => -lean + bend * Math.sin((Z - 0.8) * 1.9 + turn) * Math.min(1, (Z - 0.6) * 1.1), HALF = 0.3, N = 7;
  const lane = (s: -1 | 1) => { const zs = Array.from({ length: 46 }, (_, i) => 0.78 * (13 / 0.78) ** (i / 45)), c = zs.map((Z): P => { const t = ease(Z - split); return [mid(Math.min(Z, 3) + Math.max(0, Z - 3) * 0.25) + (s * HALF) / 2 + (s < 0 ? -wl * 0.42 * t + Math.sin(t * 0.8) * -0.3 * sl : wr * 0.2 * t + Math.sin(t * 0.62) * 0.75), Z]; });
    const n = c.map((_, i): P => { const a = c[Math.max(0, i - 1)], z = c[Math.min(c.length - 1, i + 1)], dx = z[0] - a[0], dz = z[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; }), edge = (o: number) => c.map((p, i) => see(p[0] + n[i][0] * o, Math.max(0.6, p[1] + n[i][1] * o)));
    const w = HALF / 2, body = soft(edge(-w)) + soft(edge(w).reverse(), 'L') + 'Z'; let s2 = `<path d="${body}" fill="#3A3936"/>`; for (let i = 0; i < N; i++) { const a = -w + (i / N) * 2 * w, z = a + ((2 * w) / N) * 0.74; s2 += `<path class="r" style="--i:${s < 0 ? i : N + i}" d="${soft(edge(a)) + soft(edge(z).reverse(), 'L')}Z" fill="${i % 3 ? CREAM : MOON}"/>`; } return s2; };
  { const g = wave(300), foot = (k: number) => HOR + 46 + k * k * 0.92; let d = ''; for (let k = 0; k < 17; k++) d += soft(Array.from({ length: 28 }, (_, i) => [i * 46 - 20, foot(k) + g(i * 46 + k * 26) * (3 + k * 0.9)] as P)); put(`<rect y="${HOR + 40}" width="${W}" height="${H - HOR - 40}" fill="url(#bc-ground)"/><path d="${d}" stroke="${CREAM}" stroke-opacity=".17" stroke-width=".9" fill="none"/>`); }
  out += `<g class="road">${lane(1)}${lane(-1)}</g>`;
  // dunes in front, left and right
  const dl = wave(210), dr = wave(190), hl = pick(150, 200), hr = pick(170, 230), el = pick(420, 520), er = pick(330, 400), near = (v: number, r: number) => Math.max(0, 1 - v / r);
  hill((x) => H + 14 - (hl * (1 + dl(x) * 0.2)) * Math.sin((near(x, el) * Math.PI) / 2) ** 1.5 - dl(x * 1.7) * 26 * near(x, el) ** 0.5, (x) => H + 60 - Math.max(0, 200 - x) * 0.1, 24, -6, 0.62, DEEP, 30, 24);
  hill((x) => H + 14 - (hr * (1 + dr(x) * 0.2)) * Math.sin((near(W - x, er) * Math.PI) / 2) ** 1.5 - dr(x * 1.7) * 26 * near(W - x, er) ** 0.5, (x) => H + 60 - Math.max(0, x - 1000) * 0.12, 26, 6, 0.66, DEEP, 30, 24);
  // the words
  let say = mark && mark !== 'later' ? `<image href="${mark}" x="50" y="34" width="60" height="60"/>` : ''; say += words(SANS, 'Fork', mark ? 114 : 60, 78, 38, CREAM, { ls: -22 }).svg + words(SANS, 'buildonfork.com', 1140, 76, 25, CREAM, { ls: -6, end: true }).svg;
  if (b?.app) say = `<path d="M0 0H${W}V${H}H0Z" fill="url(#bc-shade)"/>` + say + appWords(b.app);
  else if (b) {
    const big = `Block ${count(b.n)}`, s = fit(SANS, big, 112, 640, -38), who = madeBy(b), a = words(SANS, 'made by ', 60, 286, 48, SOFT, { ls: -18 }), ws = fit(SANS, who, 48, 640 - a.w, -18);
    say += words(SANS, big, 60 - s * 0.07, 216, s, CREAM, { ls: -38 }).svg + a.svg + words(SANS, who, 60 + a.w, 286, ws, CREAM, { ls: -18 }).svg;
    const t = new Date(b.time), when = `${t.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${t.toISOString().slice(11, 19)} UTC`; say += words(MONO, `${b.chain === 'fork' ? '' : b.chain + '   '}${when}   ${b.hash.slice(0, 6)}…${b.hash.slice(-6)}`, 61, 330, 18.5, SOFT).svg;
  } else say += words(SANS, 'Every coin gets', 56, 220, 82, CREAM, { ls: -34 }).svg + words(SANS, 'its own chain', 56, 304, 82, CREAM, { ls: -34 }).svg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${cls ? ` class="${cls}" aria-hidden="true"` : ''}><defs><linearGradient id="bc-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#181817"/><stop offset=".6" stop-color="#262624"/><stop offset="1" stop-color="${DEEP}"/></linearGradient><linearGradient id="bc-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CREAM}" stop-opacity="0"/><stop offset=".72" stop-color="${CREAM}" stop-opacity=".2"/><stop offset="1" stop-color="${CREAM}" stop-opacity=".04"/></linearGradient><linearGradient id="bc-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232321" stop-opacity="0"/><stop offset=".2" stop-color="${PAGE}"/><stop offset="1" stop-color="${DEEP}"/></linearGradient><radialGradient id="bc-halo"><stop offset=".4" stop-color="${CREAM}" stop-opacity=".2"/><stop offset="1" stop-color="${CREAM}" stop-opacity="0"/></radialGradient><linearGradient id="bc-shade"><stop offset="0" stop-color="${DEEP}" stop-opacity=".94"/><stop offset=".42" stop-color="${DEEP}" stop-opacity=".78"/><stop offset=".72" stop-color="${DEEP}" stop-opacity="0"/></linearGradient><clipPath id="bc-card"><path d="M0 0H${W}V${H}H0Z"/></clipPath></defs><g clip-path="url(#bc-card)"><path d="M0 0H${W}V${H}H0Z" fill="url(#bc-night)"/>${out}</g><g class="say">${say}</g></svg>`;
}
