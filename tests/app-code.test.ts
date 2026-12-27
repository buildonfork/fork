import { describe, expect, it } from 'vitest'; import { match } from '../src/lib/app-code'; import { TEMPLATES, templateInfo } from '../src/lib/chains';
const of = (w: string) => { const m = match(w); return 'no' in m ? 'no' : m.exact ? m.template : 'none'; };
describe('a wish finds its app', () => {
  it('the name of every app leads to that app', () => { for (const t of TEMPLATES) expect(of(templateInfo(t)[0])).toBe(t); });
  it('the suggestions lead to the four big apps first', () => { expect(['a crown that anyone can take', 'a wall everyone can paint', 'an island we build together', 'chess with a ladder'].map(of)).toEqual(['crown', 'wall', 'island', 'arena']); expect(['tea or coffee, one vote each', 'a quiz about space', 'a guestbook'].map(of)).toEqual(['polls', 'trivia', 'guestbook']); });
  it('only whole words count', () => { expect(of('a ranking of dogs')).toBe('leaderboard'); expect(of('a quiz about cooking')).toBe('trivia'); expect(of('build a poll')).toBe('polls'); expect(of('something for the tournament')).toBe('none'); });
  it('gambling, money and logins are refused', () => { for (const w of ['a casino', 'bet on chess', 'a shop where I sell things', 'a login page']) expect(of(w)).toBe('no'); });
});
