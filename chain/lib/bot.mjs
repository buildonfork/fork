// The bot on X: somebody writes "fork this" under a post, and it answers with the link of the chain. One answer for one tag, never two. See docs/FORK-THIS.md
import { mkdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
import { Later } from './store.mjs'; import { idAt, isId } from './x.mjs';
const EVERY = 10e3, START = 600e3, OLD = 36e5, AT_ONCE = 8, KEEP = 5000, DAY = 864e5, AGAIN = [1, 4, 12];
const TAG = /(?<![#\w])fork\s*this\b/gi, OFF = /^(please\s+)?(stop|unsubscribe)\b/i, OUT = /\b(remove|delete)\b/i;
const day = () => Math.floor(Date.now() / DAY);
/** what a person wrote, without the @names X puts in front */
const words = (t) => t.replace(/@\w+/g, ' ').replace(/\s+/g, ' ').trim();
/** "Fork This" is also our name, and X puts @names in front of every comment under a post that has them: "Fork This is huge" is talk about it, nobody asks for a chain there */
const TALK = /^\s+(?:is|isn['’]?t|was|will|would|can|could|might|has|just|really|looks?|sounds?|seems?|feels?|goes|went|works?|makes|does|do|means?|gonna|by|update|feature|bot|launch)\b/i;
const asks = (t) => [...t.matchAll(TAG)].some((m) => { const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length); return !TALK.test(after) && !(/["“”«]\s*$/.test(before) && /[\p{L}\p{N}]/u.test(before + after)); });
/** "fork", "fork it please": short, and nothing else */
const SHORT = /^(?:(?:please|pls|plz)\s+)?fork(?:\s+(?:it|that|one|now|please|pls|plz))*$/i;
/** many people write only our name. X puts @names in front of every comment under a post that has them, so our name has to be the last one, and there may be no other word, picture or emoji */
const only = (text, handle) => !words(text) && text.match(/@\w+/g)?.at(-1)?.toLowerCase() === `@${handle}`.toLowerCase();
const plain = (t) => t.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
/** X may refuse the same words twice, so a no has more than one way to say it */
const NOS = ["This post can't become a chain. Try another one.", "This one can't become a chain. Try another post.", "Sorry, this post can't become a chain.", "Sorry, no chain for this post. Try another one.", "This post can't be forked. Try another one.", "Sorry, this one can't be forked. Try another post."];
/** answers for one person a day, so nobody can use up the ones of everybody else */
const PERSON = 10;
/** state: since = the last tag we saw. tags = { id: [state, ms, tag while it waits] }, state: wait, answering, done, quiet (no answer), unsure (maybe answered, never again) */
export class Bot {
  #no = Math.floor(Math.random() * NOS.length); #timer = null; #per = { day: 0, n: new Map() }; #on = false; #busy = new Map(); #asking = null; #pause = 0; #hold = 0;
  constructor({ x, handle, dir, url, make, row, wipe, answered, most, every, log }) {
    Object.assign(this, { x, handle, dir, make, row, wipe, answered, url: String(url).replace(/\/+$/, ''), most: Number(most ?? 190), every: Number(every) || EVERY, log: log ?? (() => {}) }); mkdirSync(dir, { recursive: true }); this.file = new Later(join(dir, 'bot.json'));
    let s; try { s = JSON.parse(readFileSync(join(dir, 'bot.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Error('The file bot.json is damaged. Put back a copy of it.'); }
    this.s = { since: s?.since ?? '', tags: new Map(s?.tags ?? []), off: new Set(s?.off ?? []), day: s?.day ?? 0, sent: s?.sent ?? 0 };
    // we stopped in the middle of an answer: X may have it already
    for (const t of this.s.tags.values()) if (t[0] === 'answering') t[0] = 'unsure';
  }
  /** resolves when it is on the disk */
  #save() { return this.file.put(() => this.#all()); }
  #all() {
    const { since, tags, off, day: d, sent } = this.s; if (tags.size > KEEP) for (const [id, t] of tags) { if (tags.size <= KEEP) break; if (t[0] !== 'wait' && t[0] !== 'answering') tags.delete(id); }
    return JSON.stringify({ since, day: d, sent, off: [...off], tags: [...tags] });
  }
  #set(id, state, tag) { this.s.tags.set(id, tag ? [state, Date.now(), tag] : [state, Date.now()]); return this.#save(); }
  /** a second start does nothing */
  start() { if (this.#on) return; this.#on = true; const round = async () => { await this.#ask(); if (!this.#on) return; this.#work(); this.#timer = setTimeout(round, this.every); this.#timer.unref?.(); }; round(); }
  /** no new tags. Resolves when the ones in work are done */
  async stop() { this.#on = false; clearTimeout(this.#timer); const old = this.#hold; this.#hold = Infinity; await this.#asking; await Promise.all(this.#busy.values()); this.#hold = old; }
  /** one round, and waits for the answers */
  async tick() { await this.#ask(); this.#work(); while (this.#busy.size) await Promise.race(this.#busy.values()); }
  #left() { return this.x.spend ? this.x.spend.left() : Infinity; }

  #ask() { return this.#asking ??= this.#look().catch((e) => this.log('bot', 'tags:', e?.status ?? e?.code ?? e?.name)).finally(() => { this.#asking = null; }); }
  async #look() {
    const now = Date.now(); if (now < this.#pause || !this.x.ready()) return; if (this.#left() <= 0) { this.#pause = (day() + 1) * DAY; this.log('bot', 'the money of today is used up'); return; }
    let got; try { got = await this.x.mentions(this.s.since || idAt(now - START)); } catch (e) { if (e?.until) this.#pause = e.until; throw e; }
    for (const m of got.list) if (!this.s.tags.has(m.id)) this.s.tags.set(m.id, this.#wants(m) ? ['wait', now, { ...m, n: 0, next: 0 }] : ['quiet', now]);
    // the tags and the place we got to go to the disk together
    if (got.list.length || !this.s.since) { this.s.since = isId(got.newest) ? got.newest : this.s.since || idAt(now - START); await this.#save(); }
  }
  /** what somebody wants from us: 'out' = the author takes the post away, 'off' = no more answers, 'tag', or '' */
  #wants(m) {
    if (m.author === this.x.me) return ''; const t = words(m.text); if (OUT.test(t) && this.#theirs(m)) return 'out';
    if (asks(t) || SHORT.test(plain(t)) || only(m.text, this.handle)) return !m.parent || !m.parentAuthor || m.parentAuthor === this.x.me || this.s.off.has(m.author) || Date.now() - m.time > OLD ? '' : 'tag';
    return OFF.test(t) && t.split(' ').length <= 4 ? 'off' : '';
  }
  /** the chain of the post that this person wrote, if there is one in this conversation */
  #theirs(m) { for (const id of [m.parent, m.talk]) { const r = id && this.row(id); if (r && r.writer && r.writer === m.author) return r; } return null; }

  #work() {
    const now = Date.now(); if (now < this.#hold) return;
    for (const [id, t] of this.s.tags) {
      if (this.#busy.size >= AT_ONCE) return; if (t[0] !== 'wait' || this.#busy.has(id) || t[2].next > now) continue;
      this.#busy.set(id, this.#one(id, t[2]).catch((e) => { this.log('bot', id, e?.name); this.s.tags.set(id, ['unsure', Date.now()]); }).finally(() => { this.#busy.delete(id); this.#work(); }));
    }
  }
  async #one(id, m) {
    // it was young enough when it came
    const what = this.#wants({ ...m, time: Date.now() });
    if (what === 'off') { this.s.off.add(m.author); return this.#set(id, 'done'); }
    if (what === 'out') { const r = this.#theirs(m); try { if (!r.wiped) await this.wipe(r.id, 'the author asked'); } catch (e) { return this.#later(id, m, e); } return this.s.off.has(m.author) ? this.#set(id, 'done') : this.#answer(id, m, 'Removed.'); }
    if (what !== 'tag' || !this.#room() || !this.#turn(m)) return this.#set(id, 'quiet');
    let c; try { c = await this.make(m.parent, { via: 'bot', who: m.author, writer: m.parentAuthor }); }
    catch (e) { if (e?.code === 451) return this.#answer(id, m, NOS[this.#no++ % NOS.length]); return typeof e?.code !== 'number' || e.code >= 500 ? this.#later(id, m, e) : this.#set(id, 'quiet'); }
    // the same words twice could look like spam to X, so an old chain says where it is
    return this.#answer(id, m, c.fresh === false && c.height ? `${c.name} is already live, now at block ${c.height}: ${this.url}/c/${c.slug}` : `${c.name} is live: ${this.url}/c/${c.slug}`, true);
  }
  /** something is broken for a moment: three more tries, then we give up and say nothing */
  #later(id, m, e) { if (m.n >= AGAIN.length) { this.log('bot', id, 'given up', e?.code ?? e?.name); return this.#set(id, 'quiet'); } this.#set(id, 'wait', { ...m, n: m.n + 1, next: Math.max(Date.now() + this.every * AGAIN[m.n], e?.until ?? 0) }); }
  /** a tag that is tried again is still the same one */
  #turn(m) { if (this.#per.day !== day()) this.#per = { day: day(), n: new Map() }; const n = this.#per.n.get(m.author) ?? 0; if (m.n > 0) return true; if (n >= PERSON) return false; this.#per.n.set(m.author, n + 1); return true; }
  #room() { if (this.s.day !== day()) { this.s.day = day(); this.s.sent = 0; } return this.s.sent < this.most; }
  async #answer(id, m, text, link) {
    if (!this.#room()) return this.#set(id, 'quiet'); this.s.sent++; await this.#set(id, 'answering'); let own;
    try { own = await this.x.reply(m.id, text, [m.parentAuthor, ...(m.others ?? [])].filter((u) => u && u !== m.author && u !== this.x.me)); }
    catch (e) {
      // only when X surely did not take it. Everything else could become a second answer
      if (!e?.sure) { this.log('bot', id, 'maybe answered', e?.status ?? ''); return this.#set(id, 'unsure'); }
      this.s.sent = Math.max(0, this.s.sent - 1); if (e.until) this.#hold = Math.max(this.#hold, e.until); return this.#later(id, m, e);
    }
    await this.#set(id, 'done'); if (link && own) try { await this.answered?.(m.parent, own, m.talk); } catch (e) { this.log('bot', id, 'the answer is not written down', e?.name); }
  }
}
