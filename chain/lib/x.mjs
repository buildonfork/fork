// X: reads posts, finds the tags of our bot and answers them. Only X's own ways: oEmbed (free) and the API (every call is written down).
import { createHash, randomBytes } from 'node:crypto'; import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs'; import { join } from 'node:path';
import { Say } from './rules.mjs';
/** the post is not there (any more), or it is private */
export class Gone extends Error { constructor(text = 'This post is not there any more, or it is private.') { super(text); this.code = 404; } }
/** dollars, docs.x.com/x-api/getting-started/pricing */
export const PRICE = { tag: 0.001, post: 0.005, user: 0.01, reply: 0.01 };
const EPOCH = 1288834974657n, FIRST = 29700859247n, WAIT = 10e3, MOST = 4000, EARLY = 120e3, TEN = 600e3, SCOPE = 'tweet.read tweet.write users.read offline.access';
/** two old posts of public people. When X says that these are gone too, X has a problem and not the post */
const ALWAYS = ['20', '1585841080431321088'];
export const idTime = (id) => BigInt(id) >= FIRST ? Number((BigInt(id) >> 22n) + EPOCH) : 0;
export const idAt = (ms) => String((BigInt(Math.floor(ms)) - EPOCH) << 22n);
export const isId = (s) => typeof s === 'string' && /^\d{1,19}$/.test(s);
/** all of it or nothing, also when the power goes out in the middle, and nobody else can read it */
export function keepFile(dir, name, data) {
  const f = join(dir, name), t = f + '.new', d = openSync(t, 'w', 0o600); try { writeSync(d, data); fsyncSync(d); } finally { closeSync(d); } renameSync(t, f);
  const p = openSync(dir, 'r'); try { fsyncSync(p); } finally { closeSync(p); }
}
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c' };
/** once, in one go: "&amp;lt;" is the text "&lt;" */
const entities = (s) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, d, h, n) => { if (n) return NAMED[n.toLowerCase()] ?? all; const c = d ? Number(d) : parseInt(h, 16); return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : ''; });
/** no control letters and none that turn the direction of the words around. Line breaks stay */
const calm = (s) => s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
/** the short links X puts behind the words (its own picture, a quoted post) say nothing to a reader */
const tail = (s) => s.replace(/(?:\s*https?:\/\/t\.co\/\w+)+\s*$/, '').trim();
function short(text) { const all = [...text]; return all.length > MOST ? { text: all.slice(0, MOST).join('').trim(), cut: true } : { text, cut: false }; }
/** the answer of oEmbed as plain words. Never used as HTML */
export function readEmbed(html) {
  const p = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1]; if (p === undefined) return null; let media = false;
  const raw = p.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (_, t) => { if (/^\s*pic\.(twitter|x)\.com\//i.test(t)) { media = true; return ' '; } return t; }).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '');
  const words = calm(entities(raw)), day = /<a\b[^>]*>([A-Z][a-z]+ \d{1,2}, \d{4})<\/a>\s*<\/blockquote>/.exec(html)?.[1], time = day ? Date.parse(day + ' UTC') : NaN;
  return { text: tail(words), media, long: /\u2026$/.test(words), time: Number.isFinite(time) ? time : 0 };
}
const picture = (u) => { try { const l = new URL(u); return l.protocol === 'https:' && l.hostname === 'pbs.twimg.com' && !l.username && !l.port && u.length < 300 ? l.href : null; } catch { return null; } };
const later = (text, more) => Object.assign(new Say(text, 503), more);

export class X {
  /** X's guides say tweet.fields and referenced_tweets, its newest list of 2026 says post.fields and referenced_posts. true = the new names worked last */
  #post = false; #t = null; #line = null; #asked = new Map(); #canary = { at: 0, ok: false };
  constructor({ dir, handle, id, secret, back, api, site, embed, spend, log }) {
    this.handle = String(handle ?? '').replace(/^@/, ''); this.id = id; this.secret = secret; this.back = back; const base = (v, d) => String(v || d).replace(/\/+$/, '');
    this.api = base(api, 'https://api.x.com'); this.site = base(site, 'https://x.com'); this.embed = base(embed, 'https://publish.x.com').replace(/\/oembed$/, ''); this.spend = spend; this.log = log ?? (() => {});
    this.dir = dir; mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    try { const t = JSON.parse(readFileSync(join(this.dir, 'x.json'), 'utf8')); if (isId(t.me) && typeof t.access === 'string' && typeof t.refresh === 'string' && String(t.handle).toLowerCase() === this.handle.toLowerCase()) this.#t = t; } catch (e) { if (e.code !== 'ENOENT') this.log('x', 'the file x.json can not be read, connect the bot again'); }
  }
  /** the number of the bot's account on X, '' before it is connected */
  get me() { return this.#t?.me ?? ''; }
  ready() { return !!(this.id && this.secret && this.handle && this.#t && !this.#t.lost); }
  /** the memory first: when the disk is full, the only good token must not be lost */
  #keep(t) { this.#t = t; keepFile(this.dir, 'x.json', JSON.stringify(t)); }

  connect() {
    if (!this.id || !this.secret || !this.handle) throw new Say('The bot is not set up yet.', 503);
    const now = Date.now(), state = randomBytes(24).toString('base64url'), proof = randomBytes(48).toString('base64url'); for (const [k, v] of this.#asked) if (now > v.until || this.#asked.size >= 500) this.#asked.delete(k);
    this.#asked.set(state, { proof, until: now + TEN });
    return `${this.site}/i/oauth2/authorize?` + new URLSearchParams({ response_type: 'code', client_id: this.id, redirect_uri: this.back, scope: SCOPE, state, code_challenge: createHash('sha256').update(proof).digest('base64url'), code_challenge_method: 'S256' }).toString().replace(/\+/g, '%20');
  }
  async connected({ code, state } = {}) {
    const a = typeof state === 'string' ? this.#asked.get(state) : null; if (a) this.#asked.delete(state); if (!a || Date.now() > a.until) throw new Say('This took too long. Open the connect page again.');
    if (typeof code !== 'string' || !code || code.length > 2000) throw new Say('X did not say yes. Open the connect page again and press Authorize.');
    const t = await this.#tokens({ grant_type: 'authorization_code', code, redirect_uri: this.back, code_verifier: a.proof }); if (!t.refresh) throw new Say('X did not give a lasting permission. Try again.', 502);
    const j = await this.#call('/2/users/me', { token: t.access }), who = j?.data; this.spend?.pay('reads', PRICE.user);
    if (!isId(who?.id) || typeof who.username !== 'string' || who.username.toLowerCase() !== this.handle.toLowerCase()) throw new Say(`This is not the account of the bot. Sign in on X as @${this.handle} and open the connect page again.`, 403);
    this.#keep({ me: who.id, handle: who.username, ...t }); this.log('x', 'connected'); return { handle: who.username };
  }
  /** Say with .no = X does not take this permission any more */
  async #tokens(form) {
    let res, j; try { res = await fetch(this.api + '/2/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${encodeURIComponent(this.id)}:${encodeURIComponent(this.secret)}`).toString('base64') }, body: new URLSearchParams(form).toString(), redirect: 'error', signal: AbortSignal.timeout(WAIT) }); j = await res.json().catch(() => null); }
    catch { throw later('X does not answer right now. Try again in a minute.'); }
    if (!res.ok) { this.log('x', 'permission', res.status); throw later(res.status < 500 && res.status !== 429 ? 'X does not take the permission. Connect the bot again.' : 'X does not answer right now. Try again in a minute.', { no: res.status === 400 || res.status === 401 }); }
    if (typeof j?.access_token !== 'string' || !j.access_token) throw later('X gave an answer we can not read. Try again in a minute.');
    return { access: j.access_token, refresh: typeof j.refresh_token === 'string' ? j.refresh_token : '', until: Date.now() + (Number(j.expires_in) || 7200) * 1000 };
  }
  /** a token that works. Everybody waits for the same renewal: the old one is worth nothing after it */
  async #token(bad) {
    if (!this.ready()) throw later('The bot is not connected to X.'); if (this.#line) return this.#line; const t = this.#t; if (t.access !== bad && Date.now() < t.until - EARLY) return t.access;
    this.#line = this.#tokens({ grant_type: 'refresh_token', refresh_token: t.refresh }).then((n) => { this.#keep({ ...t, ...n, refresh: n.refresh || t.refresh }); return n.access; }, (e) => { if (e.no) { this.#keep({ ...t, lost: true }); this.log('x', 'the permission is over, open the connect page again'); } throw e; }).finally(() => { this.#line = null; });
    return this.#line;
  }
  /** one call. Errors are Say 503 with: status, until (wait so long), sure (it did not happen, so it may be tried again) */
  async #call(path, { body, token, again } = {}) {
    let use; try { use = token ?? await this.#token(again); } catch (e) { e.sure = true; throw e; } let res, j;
    try { res = await fetch(this.api + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + use, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(WAIT) }); j = await res.json(); }
    catch (e) { if (!res || res.ok) { this.log('x', path.split('?')[0].replace(/\d{5,}/g, 'n'), e?.name === 'TimeoutError' ? 'too slow' : res ? 'answer not right' : 'no answer'); throw later('X does not answer right now. Try again in a minute.', { sure: ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e?.cause?.code) }); } }
    if (res.ok) return j; if (res.status === 401 && !token && !again) return this.#call(path, { body, again: use });
    const more = { status: res.status, sure: [401, 402, 429, 503].includes(res.status) }, now = Date.now();
    if (res.status === 429) { const s = Number(res.headers.get('retry-after') ?? j?.retry_after), r = Number(res.headers.get('x-rate-limit-reset') ?? j?.reset) * 1000; more.until = s > 0 ? now + s * 1000 : r > now ? r : now + 60e3; more.until = Math.min(more.until, now + 864e5); }
    // no credits, or not allowed: asking every ten seconds does not help
    else if (res.status === 402 || res.status === 403) more.until = now + 5 * 60e3;
    this.log('x', path.split('?')[0].replace(/\d{5,}/g, 'n'), res.status); throw later('X does not answer right now. Try again in a minute.', more);
  }

  /** asks with the names that worked last. When X does not take them, or answers without the fields, once more with the other ones. fits(answer): are the fields there? */
  async #fields(path, more, old, now, fits) {
    for (let n = 0, post = this.#post; ; n++, post = !post) {
      let j; try { j = await this.#call(`${path}?` + new URLSearchParams({ ...(post ? now : old), ...more })); } catch (e) { if (n || e.status !== 400) throw e; continue; }
      if (fits(j)) { if (post !== this.#post) this.log('x', 'answers to the', post ? 'new' : 'old', 'names'); this.#post = post; return j; } if (n) { this.log('x', path.replace(/\d+/g, 'n'), 'answers without the fields we need'); return j; }
    }
  }
  /** 200 = { the answer }, gone = true, everything else = null */
  async #oembed(id) {
    let res; try { res = await fetch(`${this.embed}/oembed?omit_script=1&dnt=1&url=${encodeURIComponent(`https://x.com/i/status/${id}`)}`, { signal: AbortSignal.timeout(WAIT) }); if (res.status === 404 || res.status === 403) { await res.body?.cancel(); return { gone: true }; } if (!res.ok) { await res.body?.cancel(); this.log('x', 'oembed', res.status); return null; } const j = await res.json(); return typeof j?.html === 'string' ? j : null; } catch { return null; }
  }
  async post(id) {
    if (!isId(id)) throw new Say('This is not a post on X.'); const e = await this.#oembed(id); if (!e) throw later('X does not answer right now. Try again in a minute.'); if (e.gone) throw new Gone();
    const handle = /^https:\/\/(?:x|twitter)\.com\/(\w{1,20})\/?$/.exec(e.author_url ?? '')?.[1], r = readEmbed(e.html), time = idTime(id) || r?.time; if (!handle || !r || !time) throw later('X gave an answer we can not read. Try again in a minute.', { code: 502 });
    let { text } = r, cut = r.long, pics = [];
    if ((r.media || r.long) && this.ready()) {
      const more = await this.#more(id); if (more) { if (more.hot) throw new Say("This post can't become a chain.", 451); pics = more.pics; if (more.text) { text = more.text; cut = false; } }
    }
    const s = short(text); if (!s.text && !pics.length) throw new Say('There are no words in this post that we can read.', 451);
    const name = [...calm(entities(String(e.author_name ?? ''))).replace(/\n/g, ' ')].slice(0, 50).join('') || handle;
    /* unseen: there is a picture or a video that nobody looked at. Only for the one who judges, never for the card */ return { id, url: `https://x.com/${handle}/status/${id}`, author: name, handle, time, text: s.text, cut: cut || s.cut, pics, ...(r.media && !pics.length ? { unseen: true } : {}) };
  }
  /** pictures and all the words. null = X did not say, then the free part has to be enough */
  async #more(id) {
    try {
      const j = await this.#fields(`/2/tweets/${id}`, { expansions: 'attachments.media_keys', 'media.fields': 'type,url,preview_image_url' }, { 'tweet.fields': 'note_tweet,attachments,possibly_sensitive' }, { 'post.fields': 'note_post,attachments,possibly_sensitive' }, (a) => { const d = a?.data; if (!d) return true; this.spend?.pay('reads', PRICE.post); return typeof d.possibly_sensitive === 'boolean' || !!(d.attachments ?? d.note_tweet ?? d.note_post); }); if (!j?.data) return null;
      const all = new Map((j.includes?.media ?? []).map((m) => [m.media_key, m])), pics = (j.data.attachments?.media_keys ?? []).map((k) => all.get(k)).map((m) => picture(m?.type === 'photo' ? m.url : m?.preview_image_url)).filter(Boolean).slice(0, 2), note = (j.data.note_tweet ?? j.data.note_post)?.text;
      return { hot: j.data.possibly_sensitive === true, pics, text: typeof note === 'string' ? tail(calm(entities(note))) : '' };
    } catch (e) { if (!(e instanceof Say)) throw e; return null; }
  }
  /** free. Before we believe that a post is gone, X has to show that it still knows an old one: a wrong yes would wipe every post */
  async there(id) {
    if (!isId(id)) return false; const e = await this.#oembed(id); if (!e) return null; if (!e.gone) return true;
    if (Date.now() - this.#canary.at > 5 * 60e3) { let ok = false; for (const a of ALWAYS) { const c = await this.#oembed(a); if (c && !c.gone) { ok = true; break; } } this.#canary = { at: Date.now(), ok }; }
    return this.#canary.ok ? false : null;
  }
  async mentions(since) {
    const list = new Map(); let page = ''; for (let n = 0; n < 8; n++) {
      const j = await this.#fields(`/2/users/${this.me}/mentions`, { max_results: '100', ...(since ? { since_id: since } : {}), ...(page ? { pagination_token: page } : {}) }, { 'tweet.fields': 'author_id,created_at,conversation_id,in_reply_to_user_id,referenced_tweets,note_tweet,entities' }, { 'post.fields': 'created_at,conversation_id,note_post,entities', expansions: 'author_id,in_reply_to_user_id,referenced_posts' }, (a) => { if (!a?.data?.length) return true; this.spend?.pay('tags', PRICE.tag * a.data.length); const re = a.data.filter((t) => t?.in_reply_to_user_id); return a.data.some((t) => isId(t?.author_id)) && (!re.length || re.some((t) => t.referenced_tweets ?? t.referenced_posts)); });
      const got = Array.isArray(j?.data) ? j.data.filter((t) => isId(t?.id) && isId(t.author_id)) : [];
      for (const t of got) { const parent = (t.referenced_tweets ?? t.referenced_posts)?.find((r) => r.type === 'replied_to')?.id; list.set(t.id, { id: t.id, text: entities(String((t.note_tweet ?? t.note_post)?.text ?? t.text ?? '')).slice(0, 5000), author: t.author_id, time: Date.parse(t.created_at) || idTime(t.id), parent: isId(parent) ? parent : '', parentAuthor: parent && isId(t.in_reply_to_user_id) ? t.in_reply_to_user_id : '', talk: isId(t.conversation_id) ? t.conversation_id : '', others: [...new Set((t.entities?.mentions ?? []).map((m) => m.id).filter(isId))] }); }
      page = j?.meta?.next_token; if (!page) break;
    }
    const all = [...list.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)), last = all.at(-1)?.id; return { list: all, newest: last && (!since || BigInt(last) > BigInt(since)) ? last : since ?? '' };
  }
  async reply(to, text, leaveOut = []) {
    const out = [...new Set(leaveOut)].filter((i) => isId(i) && i !== this.me); const j = await this.#call('/2/tweets', { body: { text, reply: { in_reply_to_tweet_id: to, ...(out.length ? { exclude_reply_user_ids: out } : {}) } } });
    this.spend?.pay('replies', PRICE.reply); return isId(j?.data?.id) ? j.data.id : '';
  }
}
