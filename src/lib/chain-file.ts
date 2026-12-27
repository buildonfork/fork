import { TEMPLATES, chain, height, templateInfo, type Template } from './chains';
/** The settings file of a chain. The form and the file are two views of the same text. */
export type Fields = { name: string; block_time: string; message: string; coin: string; ticker: string; image: string; about: string; website: string; x: string; telegram: string; discord: string; first_buy: string; fees_to: string; parent: string; forked_at_block: string; template: Template; wish: string; free: string; others: string; publish: string; hold: string };
export const BLANK: Fields = { name: '', block_time: '1.0', message: '', coin: '', ticker: '', image: '', about: '', website: '', x: '', telegram: '', discord: '', first_buy: '0', fees_to: '', parent: '', forked_at_block: '0', template: 'wall', wish: '', free: '40', others: '10', publish: 'holders', hold: '10000' };
/** the usual numbers of LaunchLab, out of its own docs: 85 SOL fill the curve, 80% of the coins are sold on it. The preview counts with a billion coins */
export const CURVE = { supply: 1e9, sold: 0.8, target: 85 };
/** how many coins the very first buy gets, by the formula of the curve, before fees. The price at the end of the curve is the price the pool opens with */
export function firstCoins(sol: number) { const out = CURVE.supply * CURVE.sold, rest = CURVE.supply - out, q = (CURVE.target * rest) / (out - rest), b = out + (q * out) / CURVE.target, n = (b * sol) / (q + sol); if (!(n > 0)) return { n: 0, share: 0 }; const u = 10 ** (Math.floor(Math.log10(n)) - 1); return { n: Math.floor(n / u) * u, share: (n / CURVE.supply) * 100 }; }
export const coinsText = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en-US')} million` : n.toLocaleString('en-US')), shareText = (s: number) => (s < 0.1 ? 'less than 0.1%' : `${s < 10 ? s.toFixed(1) : Math.round(s)}%`);
/** what every setting is called on the page */
export const LABEL: Record<keyof Fields, string> = { name: 'Chain name', block_time: 'Block speed', message: 'First message', coin: 'Coin name', ticker: 'Ticker', image: 'Picture', about: 'Your sentence', website: 'Website', x: 'X', telegram: 'Telegram', discord: 'Discord', first_buy: 'First buy', fees_to: 'Where your share goes', parent: 'Chain to fork', forked_at_block: 'Fork at block', template: 'First app', wish: 'Your own app', free: 'Free actions for holders', others: 'Free actions for everyone else', publish: 'Who can publish apps', hold: 'Coins needed to vote' };
type Spec = { f: keyof Fields; sec: string; key: string; num?: boolean; check: (v: string, all: Fields) => string | null; norm?: (v: string) => string };
const len = (n: number) => (v: string) => (v.length > n ? `At most ${n} characters.` : null), range = (a: number, b: number) => (v: string) => (!/^\d+$/.test(v.replace(/_/g, '')) || Number(v.replace(/_/g, '')) < a || Number(v.replace(/_/g, '')) > b ? `A whole number from ${a.toLocaleString('en-US')} to ${b.toLocaleString('en-US')}.` : null);
export const SPEC: Spec[] = [
  { f: 'name', sec: 'chain', key: 'name', check: (v) => (!v ? null : !/^[a-z0-9-]{2,20}$/.test(v) ? 'Two to 20 letters, digits or dashes, all lowercase.' : !/[a-z0-9]/.test(v) ? 'Use at least one letter or digit.' : !chain(v) ? null : chain(v)!.mine ? `You already launched ${v}. Pick another name.` : `${v} already exists. Pick another name.`) },
  { f: 'block_time', sec: 'chain', key: 'block_time', num: true, norm: (v) => Number(v).toFixed(1), check: (v) => ([1, 2, 5].includes(Number(v)) ? null : 'Pick 1.0, 2.0 or 5.0 seconds.') },
  { f: 'message', sec: 'chain', key: 'message', check: len(80) },
  { f: 'coin', sec: 'coin', key: 'name', check: len(32) },
  { f: 'ticker', sec: 'coin', key: 'ticker', check: (v) => (v && !/^[A-Z0-9]{1,10}$/.test(v) ? 'Up to 10 capital letters or digits.' : null) },
  { f: 'image', sec: 'coin', key: 'image', check: len(80) },
  { f: 'website', sec: 'coin', key: 'website', check: (v) => (v && !/^https:\/\/[^\s"]+\.[^\s"]+$/.test(v) ? 'Start with https://' : null) },
  { f: 'x', sec: 'coin', key: 'x', check: (v) => (v && !/^(@?\w{1,15}|https:\/\/x\.com\/i\/communities\/\d{5,25})$/.test(v) ? 'Only the handle, like @name, or the link to an X community.' : null) },
  { f: 'telegram', sec: 'coin', key: 'telegram', check: (v) => (v && !/^(@\w{4,32}|https:\/\/t\.me\/\+[\w-]{6,40})$/.test(v) ? 'Only the name, like @name, or an invite link.' : null) },
  { f: 'discord', sec: 'coin', key: 'discord', check: (v) => (v && !/^https:\/\/discord\.gg\/[\w-]{2,40}$/.test(v) ? 'An invite link, like https://discord.gg/name.' : null) },
  { f: 'about', sec: 'coin', key: 'about', check: len(140) },
  { f: 'first_buy', sec: 'coin', key: 'first_buy_sol', num: true, check: (v) => (/^\d+(\.\d{1,4})?$/.test(v) && Number(v) <= CURVE.target - 1 ? null : `A number from 0 to ${CURVE.target - 1}. At ${CURVE.target} SOL the launch curve is full.`) },
  { f: 'fees_to', sec: 'coin', key: 'fees_to', check: (v) => (v && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) ? 'That isn’t a Solana address. It has 32 to 44 letters and digits.' : null) },
  { f: 'parent', sec: 'start', key: 'parent', check: (v) => (v && !chain(v) ? `There is no chain called ${v}.` : null) },
  { f: 'forked_at_block', sec: 'start', key: 'forked_at_block', num: true, check: (v, a) => { const p = a.parent && chain(a.parent); return !/^[\d_]+$/.test(v) ? 'A block number.' : p && Number(v.replace(/_/g, '')) > height(p) ? `${p.name} is only at block ${height(p)}.` : !p && Number(v) > 0 ? 'Set a parent first, or use 0.' : null; } },
  { f: 'template', sec: 'app', key: 'template', check: (v) => (TEMPLATES.includes(v as Template) ? null : `One of: ${TEMPLATES.join(', ')}.`) },
  { f: 'wish', sec: 'app', key: 'wish', check: len(120) },
  { f: 'free', sec: 'rules', key: 'free_actions_holders', num: true, check: range(1, 500) },
  { f: 'others', sec: 'rules', key: 'free_actions_others', num: true, check: range(0, 500) },
  { f: 'publish', sec: 'rules', key: 'publish_apps', check: (v) => (['anyone', 'holders', 'launcher'].includes(v) ? null : 'One of: anyone, holders, launcher.') },
  { f: 'hold', sec: 'rules', key: 'vote_min_hold', num: true, check: range(0, 100000000) },
];
/** the ticker we suggest: the letters and digits of the name, without "chain" or "coin" at the end */
export const tickerOf = (name: string) => { const all = name.replace(/[^a-z0-9]/g, ''), cut = all.replace(/(chain|coin)$/, ''); return (cut.length > 1 ? cut : all).slice(0, 10).toUpperCase(); };
export const coinOf = (name: string) => { const t = name.replace(/-+/g, ' ').trim(); return t && t[0].toUpperCase() + t.slice(1); };
const quote = (s: Spec, v: string) => (s.num ? v : `"${v.replace(/["\\\n]/g, "'")}"`);
export const BLANK_FILE = `# this file is your chain. the form follows it

[chain]
name = ""
block_time = 1.0
message = ""

[coin]
name = ""
ticker = ""
image = ""
website = ""
x = ""
telegram = ""
discord = ""
about = ""
first_buy_sol = 0
fees_to = ""
launch_on = "Raydium LaunchLab"

[start]
parent = ""
forked_at_block = 0

[app]
template = "wall"
wish = ""

[rules]
free_actions_holders = 40
free_actions_others = 10
publish_apps = "holders"
vote_min_hold = 10000
`;
export type Line = { text: string; sec: string; f?: keyof Fields; value?: string; error?: string; changed?: boolean };
export function read(text: string): { fields: Fields; lines: Line[]; errors: number } {
  let sec = ''; const fields = { ...BLANK }, seen = new Set<string>(); const lines: Line[] = text.split('\n').map((t) => {
    const h = t.match(/^\s*\[([a-z]+)\]\s*$/); if (h) { sec = h[1]; return { text: t, sec, error: ['chain', 'coin', 'start', 'app', 'rules'].includes(sec) ? undefined : `There is no section called ${sec}.` }; } if (/^\s*(#.*)?$/.test(t)) return { text: t, sec: /^\s*#/.test(t) ? '' : sec };
    const m = t.match(/^\s*([a-z_]+)\s*=\s*(.*?)\s*$/); if (!m) return { text: t, sec, error: 'A line looks like this: key = value' }; if (sec === 'coin' && m[1] === 'launch_on') return { text: t, sec, error: m[2] === '"Raydium LaunchLab"' ? undefined : 'Every coin launches on Raydium LaunchLab.' };
    const s = SPEC.find((q) => q.sec === sec && q.key === m[1]); if (!s) return { text: t, sec, error: `There is no setting called ${m[1]} in ${sec || 'this place'}.` }; if (seen.has(s.f)) return { text: t, sec, error: 'This line is already in the file.' }; seen.add(s.f);
    const str = m[2].match(/^"([^"]*)"$/), v = s.num ? m[2] : str?.[1]; if (v === undefined) return { text: t, sec, f: s.f, error: 'Put the text in "quotes".' }; if (s.num && !/^(-|-?[\d_.]+)$/.test(v)) return { text: t, sec, f: s.f, error: 'This needs a number, without quotes.' }; return { text: t, sec, f: s.f, value: v };
  });
  for (const l of lines) if (l.f && l.value !== undefined) (fields as Record<string, string>)[l.f] = l.value; let errors = 0;
  for (const l of lines) { if (l.f && l.value !== undefined) { const s = SPEC.find((q) => q.f === l.f)!; l.error = s.check(l.value, fields) ?? undefined; if (l.error) (fields as Record<string, string>)[l.f] = l.value; else if (s.norm) (fields as Record<string, string>)[l.f] = s.norm(l.value); l.changed = fields[l.f] !== BLANK[l.f]; } if (l.error) errors++; }
  return { fields, lines, errors };
}
/** changes exactly one line and leaves everything else as the person wrote it */
export function write(text: string, f: keyof Fields, v: string): string {
  const s = SPEC.find((q) => q.f === f)!, l = text.split('\n'); let sec = '', at = -1, end = -1; for (let i = 0; i < l.length; i++) { const h = l[i].match(/^\s*\[([a-z]+)\]\s*$/); if (h) sec = h[1]; if (sec === s.sec) { if (l[i].trim() && !l[i].trim().startsWith('#')) end = i; if (new RegExp(`^\\s*${s.key}\\s*=`).test(l[i])) { at = i; break; } } }
  const out = `${s.key} = ${quote(s, v)}`; if (at >= 0) l[at] = out; else if (end >= 0) l.splice(end + 1, 0, out); else l.push('', `[${s.sec}]`, out); return l.join('\n');
}
/** the letters a chain can use, out of any name */
export const slugOf = (v: string) => v.normalize('NFD').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
/** one name for both: the coin keeps it as it was typed, the chain gets the letters it can use */
export function nameBoth(text: string, typed: string): string { const v = typed.replace(/^\s+/, '').slice(0, 32), f = read(text).fields, s = slugOf(v); let t = write(write(text, 'name', s), 'coin', v); if (!f.ticker || f.ticker === tickerOf(f.name)) t = write(t, 'ticker', tickerOf(s)); return t; }
/** a new name. The coin and its ticker follow it until somebody chooses their own */
export function rename(text: string, name: string): string { const f = read(text).fields; let t = write(text, 'name', name); if (!f.coin || f.coin === coinOf(f.name) || f.coin === f.name) t = write(t, 'coin', coinOf(name)); if (!f.ticker || f.ticker === tickerOf(f.name)) t = write(t, 'ticker', tickerOf(name)); return t; }
/** what a chain is, in a few words. own: this part is different from the standard */
export function gist(f: Fields): { t: string; own: boolean }[] {
  const s = Number(f.block_time), rules = (['free', 'others', 'publish', 'hold'] as const).some((k) => f[k].replace(/_/g, '') !== BLANK[k]), app = TEMPLATES.includes(f.template) ? templateInfo(f.template)[0] : f.template;
  return [...(f.parent ? [{ t: `fork of ${f.parent} at block ${Number(f.forked_at_block.replace(/_/g, '')).toLocaleString('en-US')}`, own: true }] : []), { t: `${s || f.block_time} second blocks`, own: s !== Number(BLANK.block_time) }, { t: app, own: f.template !== BLANK.template }, rules ? { t: 'your own rules', own: true } : { t: 'standard rules', own: false }];
}
