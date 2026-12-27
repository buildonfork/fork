// /x/check: tries the real X and the real Claude, for the owner, before anybody else can use Fork This. Never shows a key, only the names of the settings.
import { idAt } from './x.mjs';
/** a well-known public post with words and one picture. It is only read, nothing is made of it */
const POST = '266031293945503744', KEEP = 120e3, DAY = 864e5, MOST = 30;
const code = (e) => { const s = e?.status ?? e?.code; return Number.isInteger(s) ? ` (${s})` : ''; };
export class CheckUp {
  #last = null; #runs = [];
  /** set: { the name of a setting: is it there? } */
  constructor({ x, think, spend, set, on }) { Object.assign(this, { x, think, spend, set, on }); }
  /** the answer is kept for two minutes, so nobody can make it cost much */
  look() {
    const now = Date.now(); if (this.#last && now - this.#last.at < KEEP) return this.#last.text;
    this.#runs = this.#runs.filter((t) => now - t < DAY); if (this.#runs.length >= MOST) return Promise.resolve('This was checked very often today. Try again tomorrow.');
    this.#runs.push(now); const text = this.#all(); this.#last = { at: now, text }; return text;
  }
  async #all() {
    const l = [], add = (ok, yes, no) => { l.push(ok ? `OK   ${yes}` : `NO   ${no}`); return ok; }, { x, think } = this, was = this.spend.today().usd, missing = Object.keys(this.set).filter((k) => !this.set[k]);
    add(!missing.length, 'All settings are there.', `Not set yet: ${missing.join(', ')}.`);
    let post = null, why = ''; try { post = await x.post(POST); } catch (e) { why = code(e); }
    add(post?.text, 'X shows us public posts.', `X does not show us public posts${why}. Try again in a few minutes.`);
    if (add(x.ready(), `The bot is connected to X as @${x.handle}.`, 'The bot is not connected to X. Open /x/connect in the browser where you are signed in as the bot.')) {
      why = ''; const tags = await x.mentions(idAt(Date.now() - 60e3)).catch((e) => { why = code(e); return null; });
      add(tags, 'The bot can read who tags it.', `The bot can't read who tags it${why}. Look at the credits in console.x.com, and that the app has Read and write.`);
      add(post?.pics.length, 'The bot can read pictures and long posts.', "The bot can't read pictures and long posts. Look at the credits in console.x.com.");
    }
    if (think.ready()) {
      why = ''; const i = post?.text ? await think.look({ ...post, pics: [...post.pics] }).catch((e) => { why = code(e); return null; }) : null;
      add(i, i?.ok ? `Claude answers. It would call this post "${i.name}", with ${i.sides[0]} against ${i.sides[1]}.` : `Claude answers. It says no to this post: ${i?.why}.`, post?.text ? `Claude does not answer${why}. Look at the key and the credits in the Claude Console.` : 'Claude was not tried, because there was no post to show it.');
    }
    const bad = l.filter((t) => t.startsWith('NO')).length;
    l.push('', this.on ? 'Fork This is open for everybody.' : 'Fork This is still closed for everybody.', `This check cost $${(this.spend.today().usd - was).toFixed(4)}.`, 'Not tried here: writing an answer on X. Only a real tag shows that.', '', bad ? `${bad} ${bad > 1 ? 'things' : 'thing'} to fix.` : 'Everything that can be tried works.');
    return l.join('\n');
  }
}
