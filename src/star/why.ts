import { firstOwn, height, isStar, now, num, soon, templateInfo, timeOf, type Chain, type Star, type Template, type Tx } from '@/lib/chains'; import { history } from './history'; import { artOf } from './art'; import { firstToday, reigns, secs, words } from './crown/logic';

// ---- plain sentences about a chain, all of them read from its blocks
const kindOf = (id: string) => id.split('-')[0] as Template;
/** what a chain shows first: its star apps, or its simple ones if it has no star app */
export const stageOf = (x: Chain) => { const s = x.apps.filter((id) => isStar(kindOf(id)) && !soon(kindOf(id))); return s.length ? s : x.apps.slice(0, 4); };
/** "mia painted tile 3, 4 on The Wall" becomes "mia painted a tile on The Wall" */
export const plain = (say: string) => say.replace(/\b(tile|field|block|game) \d+(?:,\d{3})*(?:, ?\d+)?/g, 'a $1');
/** the newest thing that happened in each app, newest first. Filled up with older ones if the chain has few apps */
export function news(x: Chain, k: number, onlyYou = false): Tx[] {
  const first: Tx[] = [], rest: Tx[] = []; for (const id of x.apps) { const l = history(x, id); for (let i = l.length - 1, c = 0; i >= 0 && c < k; i--) if (!onlyYou || l[i].who === 'you') (c++ ? rest : first).push(l[i]); }
  const by = (a: Tx, b: Tx) => b.n - a.n || b.i - a.i; first.sort((a, b) => Number(isStar(kindOf(b.app))) - Number(isStar(kindOf(a.app))) || by(a, b)); rest.sort(by); return [...first, ...rest].slice(0, k).sort(by);
}
export type Fact = { app: string; t: Star; say: string };
const count = <K,>(l: K[]) => { const m = new Map<K, number>(); for (const q of l) m.set(q, (m.get(q) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }, folk = (n: number) => (n === 1 ? '1 person' : `${n} people`), Up = (s: string) => s[0].toUpperCase() + s.slice(1);
/** why people go to this app today. Counted from the blocks of today, nothing else */
function reason(x: Chain, id: string, a: number, h: number): string | null {
  const t = kindOf(id), all = history(x, id), l = all.filter((q) => q.n >= a), who = count(l.map((q) => q.who)), n = who.length, name = templateInfo(t)[0]; if (!l.length) return null;
  if (t === 'crown') { const rs = reigns(all), day = rs.filter((r) => r.n >= a), long = (r: (typeof rs)[number]) => secs(r, h, x.blockTime, a), best = rs.reduce<(typeof rs)[number] | null>((b, r) => ((r.end ?? h) >= a && (!b || long(r) > long(b)) ? r : b), null), p = new Set(day.map((r) => r.from)).size; if (!best || !p) return null; const s = long(best), full = [60, 120, 180, 240, 300].find((q) => s < q); return p === 1 ? `${Up(day[day.length - 1].who)} ${day[day.length - 1].who === 'you' ? 'have' : 'has'} The Crown, and nobody has taken it back yet.` : full ? `${p} people took The Crown today, and nobody kept it for ${full === 60 ? 'a full minute' : full === 120 ? 'two minutes' : full === 180 ? 'three minutes' : full === 240 ? 'four minutes' : 'five minutes'}.` : `${p} people took The Crown today. ${Up(best.who)} kept it longest, for ${words(s)}.`; }
  // what most people did, in the app’s own words, without the name and the numbers
  const did = count(l.map((q) => plain(q.say).replace(q.who + ' ', ''))), top = did[0]?.[0] ?? '', doers = new Set(l.filter((q) => plain(q.say).endsWith(top)).map((q) => q.who)).size;
  if (t === 'wall') { const px = artOf(x).px, m = new Map<number, number>(); for (const q of all) { const i = Number(q.data.y) * 64 + Number(q.data.x), c = Number(q.data.c); if (Number.isInteger(i) && i >= 0 && i < 4096 && Number.isInteger(c)) m.set(i, c); } let k = 0; m.forEach((c, i) => { if (px[i] !== c) k++; }); const z = count(l.map((q) => ['the top left', 'the top right', 'the bottom left', 'the bottom right'][(Number(q.data.y) >= 32 ? 2 : 0) + (Number(q.data.x) >= 32 ? 1 : 0)])); if (doers > 2 && !/ a tile /.test(top)) return `${doers} people ${top} today.`; if (m.size && z[0][1] > l.length * 0.4) return `${num(l.length)} tiles were painted on The Wall today, most of them in ${z[0][0]}.`; if (k > 60) return `${num(k)} of the 4,096 tiles on The Wall look different by now.`; }
  return doers > 1 ? `${doers} people ${top} today.` : `${folk(n)} used ${name} today.`;
}
const day = (x: Chain, h: number) => firstToday(h, firstOwn(x), (n) => timeOf(x, n), now());
/** one sentence about why people go to a chain, and the app it is about */
export function why(x: Chain): Fact { const h = height(x), a = day(x, h), s = stageOf(x); for (const id of s) { const say = reason(x, id, a, h); if (say) return { app: id, t: kindOf(id) as Star, say }; } return { app: s[0], t: kindOf(s[0]) as Star, say: 'Nobody was here today. The first one decides what happens.' }; }
