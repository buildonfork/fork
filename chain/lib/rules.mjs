import { signed, unb58 } from './bytes.mjs';
/** a plain sentence for the person, with the right number for the machine */
export class Say extends Error { constructor(text, code = 400) { super(text); this.code = code; } }
/** the site and the server use these words themselves */
export const RESERVED = new Set('this flywheel discover vote make fuel owner api admin app apps launch lab terms status docs inside rankings me chains chain check c new health live blocks actions act engine www static public null undefined server official solana raydium settings about login privacy support build builds file files idea ideas report'.split(' '));
const ANYWHERE = ['nigger', 'nigga', 'faggot', 'heilhitler', 'siegheil', 'gaskill', 'gasthejews', 'killalljews', 'whitepower', 'childporn'], ALONE = ['fag', 'fags', 'kike', 'kikes', 'spic', 'spics', 'chink', 'chinks', 'tranny', 'trannies', 'coon', 'coons', 'wetback', 'gook', 'gooks', 'paki', 'pakis', 'hitler', 'nazi', 'nazis', 'kkk', 'cp'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
/** letters of other alphabets that look like ours */
const TWIN = Object.fromEntries([...'аaеeоoрpсcуyхxіiјjѕsԁdкkмmтtнhвbгrпnӏlοoαaνvρpτtιiκkυuηnϲcıiɩiɑaɡgℓløołlđd'.matchAll(/(.)(.)/gu)].map((m) => [m[1], m[2]]));
export const fold = (text) => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/./gu, (c) => LEET[c] ?? TWIN[c] ?? c);
/** names that make people think of somebody else */
export function posing(text) { const t = fold(text).replace(/[^a-z]/g, ''); return /official|solana|raydium/.test(t.replace(/l/g, 'i').replace(/soiana/g, 'solana').replace(/officiai/g, 'official')) || t === 'fork' || t === 'admin'; }
export function rude(text) { const t = fold(text), all = t.replace(/[^a-z]/g, ''); return ANYWHERE.some((w) => all.includes(w)) || t.split(/[^a-z]+/).some((w) => ALONE.includes(w)); }
const clean = (v) => v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Cn}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/gu, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
export function plainText(o, key, label, max, need) { const v = o[key] ?? ''; if (typeof v !== 'string') throw new Say(`${label} has to be text.`); const t = clean(v.slice(0, 2000)); if (need && !t) throw new Say(`${label} is missing.`); if ([...t].length > max) throw new Say(`${label} can have at most ${max} characters.`); if (rude(t)) throw new Say(`${label} has a word we do not allow. Pick another one.`); return t; }
const LINKS = {
  website: [/^https:\/\/[^\s"'<>\\@]+\.[^\s"'<>\\]+$/, 'The website has to start with https://'], x: [/^(@?\w{1,15}|https:\/\/(x|twitter)\.com\/[\w/]{1,60})$/, 'For X, use the handle, like @name, or a link to x.com.'],
  telegram: [/^(@\w{4,32}|https:\/\/t\.me\/\+?[\w-]{3,40})$/, 'For Telegram, use the name, like @name, or a link to t.me.'], discord: [/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]{2,40}$/, 'For Discord, use an invite link, like https://discord.gg/name.'],
};
/** a real host, and nothing in front of it that looks like another one */
const site = (v) => { try { const u = new URL(v); return !u.username && !u.password && !v.slice(8).split(/[/?#]/)[0].includes('@') && /\.[a-z][a-z0-9-]+$/.test(u.hostname); } catch { return false; } };
const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
/** what a chain and a coin have in common: address, name, ticker, sentence and links */
export function face(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Say('That is not a chain.');
  const slug = o.slug; if (typeof slug !== 'string' || !/^[a-z0-9-]{2,20}$/.test(slug) || !/[a-z0-9]/.test(slug)) throw new Say('The chain name needs 2 to 20 lowercase letters, digits or dashes.');
  if (RESERVED.has(slug)) throw new Say(`The name ${slug} is taken by the site itself. Pick another one.`); if (rude(slug)) throw new Say('The chain name has a word we do not allow. Pick another one.');
  const named = plainText(o, 'name', 'The name', 32), name = named || slug, ticker = plainText(o, 'ticker', 'The ticker', 10).toUpperCase(); if (!/^[A-Z0-9]{0,10}$/.test(ticker)) throw new Say('The ticker can have up to 10 letters or digits.');
  for (const [v, label] of [[slug, 'The chain name'], [name, 'The name'], [ticker, 'The ticker']]) if (posing(v)) throw new Say(`${label} sounds like somebody else. Pick another one.`);
  const about = plainText(o, 'about', 'The sentence', 140);
  const links = {}; if (o.links != null) { if (typeof o.links !== 'object' || Array.isArray(o.links)) throw new Say('The links are not in the right shape.'); for (const [k, [re, say]] of Object.entries(LINKS)) { const v = o.links[k]; if (v == null || v === '') continue; if (typeof v !== 'string' || v.length > 200 || !re.test(v) || (k === 'website' && !site(v))) throw new Say(say); if (rude(v)) throw new Say('A link has a word we do not allow.'); links[k] = v; } }
  return { slug, name, named, ticker, about, links };
}
/** how fast a chain is, how much is free on it, and its picture */
export function pace(o) {
  const blockTime = o.blockTime ?? 1; if (![1, 2, 5].includes(blockTime)) throw new Say('A block can take 1, 2 or 5 seconds.');
  const free = o.free ?? 40; if (!whole(free, 1, 500)) throw new Say('Free actions a day have to be a whole number from 1 to 500.');
  const pic = o.pic ?? ''; if (typeof pic !== 'string' || (pic && !/^(#[0-9a-f]{6}){1,16}:[0-9a-f]{4096}$/i.test(pic))) throw new Say('The picture is not in the right shape.');
  return { blockTime, free, pic };
}
/** everything a person sends for a new chain, checked and cleaned */
export function newChain(o) {
  const { slug, name, ticker, about, links } = face(o), message = plainText(o, 'message', 'The first message', 80);
  const { blockTime, free, pic } = pace(o);
  if (typeof o.by !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(o.by) || unb58(o.by)?.length !== 32) throw new Say('The address of the starter is not right.');
  // the starter signs the words that make the chain, so nobody can start one in somebody else's name
  if (typeof o.sig !== 'string' || o.sig.length > 100 || !signed({ message: startWords(slug, o.name ?? '', o.message ?? '', o.by), signer: unb58(o.by), sig: Buffer.from(o.sig, 'base64') })) throw new Say('The signature of the starter does not fit. Load the page again and try once more.');
  let parent = null; if (o.parent != null) { const p = o.parent; if (typeof p !== 'object' || typeof p.slug !== 'string' || (p.block != null && !whole(p.block, 1, 2 ** 40))) throw new Say('Say which chain to fork, and at which block.'); parent = { slug: p.slug, block: p.block ?? null }; }
  return { slug, name, ticker, message, about, blockTime, free, pic, links, by: o.by, parent };
}
export const startWords = (...words) => Buffer.from('fork: start a chain ' + JSON.stringify(words));
/** so many per time and visitor */
export class Limit {
  constructor(max, ms) { this.max = max; this.ms = ms; this.m = new Map(); }
  full(who) { const e = this.m.get(who); return !!e && Date.now() < e.until && e.n >= this.max; }
  add(who, by = 1) { const now = Date.now(); let e = this.m.get(who); if (!e || now >= e.until) { if (this.m.size > 50000) this.sweep(true); e = { n: 0, until: now + this.ms }; this.m.set(who, e); } e.n += by; }
  hit(who) { if (this.full(who)) return false; this.add(who); return true; }
  sweep(hard) { const now = Date.now(); for (const [k, e] of this.m) if (now >= e.until) this.m.delete(k); if (hard && this.m.size > 50000) this.m.clear(); }
}
