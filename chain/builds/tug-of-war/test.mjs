// The rules of this app, tried in the real engine: node chain/builds/tug-of-war/test.mjs   (needs chain/builds/out/tug-of-war, made by make.mjs)
import assert from 'node:assert/strict';
const DAY = 86400, D0 = 20900, T0 = D0 * DAY, SIZE = 50880, ROWS = 48 + 30 * 56, MOON = [1], NIGHT = [2];
const u = (s, at) => s.readUInt32LE(at);
export const today = (s) => ({ day: u(s, 0), closed: u(s, 4), people: [u(s, 8), u(s, 12)], pulls: [u(s, 16), u(s, 20)], cm: [u(s, 24), u(s, 28)], best: u(s, 32), turns: u(s, 36), ahead: u(s, 40) });
const row = (s, i) => { const p = ROWS + i * 48; return { key: s.subarray(p, p + 32).toString('hex'), cm: u(s, p + 32), pulls: u(s, p + 36), at: u(s, p + 40), strength: s.readUInt16LE(p + 44), team: s[p + 46] }; };
const old = (s, n) => { const p = 48 + (n % 30) * 56; return { day: u(s, p), people: [s.readUInt16LE(p + 4), s.readUInt16LE(p + 6)], pulls: u(s, p + 8), cm: [u(s, p + 12), u(s, p + 16)], best: u(s, p + 20), key: s.subarray(p + 24, p + 56).toString('hex') }; };
/** the same rules once more, written in another way */
class Plain {
  day = 0; days = []; all = new Map(); turns = 0; ahead = 0;
  sum(t, k) { let n = 0; for (const p of this.all.values()) if (p.team === t) n += k ? p[k] : 1; return n; }
  best() { let b = null; for (const p of this.all.values()) if (!b || p.cm > b.cm || (p.cm === b.cm && p.since < b.since)) b = p; return b; }
  act(key, team, time, n) {
    const day = Math.floor(time / DAY), sec = time % DAY; if (day !== this.day) { const at = [...this.all.values()]; const next = { day: this.day, people: [this.sum(0), this.sum(1)], pulls: this.sum(0, 'pulls') + this.sum(1, 'pulls'), cm: [this.sum(0, 'cm'), this.sum(1, 'cm')], best: this.best()?.cm, key: this.best()?.key }; this.old = { all: this.all, turns: this.turns, ahead: this.ahead, day: this.day, days: [...this.days] }; if (at.length) this.days.push(next); this.all = new Map(); this.turns = this.ahead = 0; this.day = day; } else this.old = null;
    const back = (k) => { if (this.old) Object.assign(this, this.old); return k; };
    let p = this.all.get(key); if (p && p.team !== team) return back(2);
    if (!p) { if (this.all.size >= 1024) return back(4); if (this.sum(team) - this.sum(1 - team) >= 3) return back(3); this.all.set(key, p = { key, team, cm: 0, pulls: 0, at: sec, strength: 43200, since: 0 }); }
    const now = Math.min(43200, p.strength + sec - p.at), cm = Math.max(1, Math.floor(now / 432)) * (sec >= 82800 ? 2 : 1); const had = this.best()?.cm ?? 0; p.cm += cm; p.pulls++; p.at = sec; p.strength = now - Math.floor(now / 4); if (p.cm > had) this.top = p.key; p.since = n;
    const lead = Math.sign(this.sum(0, 'cm') - this.sum(1, 'cm')); if (lead) { const a = lead > 0 ? 1 : 2; if (this.ahead && this.ahead !== a) this.turns++; this.ahead = a; } return 0;
  }
}
export function cases(open, people, test) {
  const [mia, tom, ann, bob, eve, joe] = people, hex = (p) => p.key.toString('hex');
  test('the first pull picks a team, and every pull in a row is a quarter weaker', () => {
    const a = open(SIZE, T0 + 100); const seen = []; let had = 0;
    for (let i = 0; i < 20; i++) { assert.equal(a.act(mia, MOON), 0); const cm = today(a.state).cm[0]; seen.push(cm - had); had = cm; }
    assert.deepEqual(seen, [100, 75, 56, 42, 31, 23, 17, 13, 10, 7, 5, 4, 3, 2, 1, 1, 1, 1, 1, 1]);
    assert.equal(a.act(mia, NIGHT), 2); const t = today(a.state); assert.deepEqual([t.day, t.closed, t.people, t.pulls, t.ahead, t.turns], [D0, 0, [1, 0], [20, 0], 1, 0]); assert.equal(row(a.state, 0).key, hex(mia));
  });
  test('rest brings the strength back, all of it in 12 hours and never more', () => {
    const a = open(SIZE, T0); for (let i = 0; i < 30; i++) a.act(mia, MOON); let had = today(a.state).cm[0]; const pull = () => { a.act(mia, MOON); const n = today(a.state).cm[0], d = n - had; had = n; return d; };
    a.time += 4320; assert(Math.abs(pull() - 10) <= 1); a.time = T0 + 17 * 3600; assert.equal(pull(), 100); assert.equal(pull(), 75);
  });
  test('the last hour counts double', () => { const a = open(SIZE, T0 + 23 * 3600 - 1); a.act(mia, MOON); a.act(tom, NIGHT); a.time++; a.act(mia, MOON); a.act(tom, NIGHT); assert.deepEqual(today(a.state).cm, [250, 250]); assert.equal(today(a.state).ahead, 1); });
  test('a team has at most 3 people more than the other', () => {
    const a = open(SIZE, T0); for (const p of [mia, tom, ann]) assert.equal(a.act(p, NIGHT), 0); const had = Buffer.from(a.state); assert.equal(a.act(bob, NIGHT), 3); assert(a.state.equals(had)); assert.equal(a.act(mia, NIGHT), 0);
    assert.equal(a.act(eve, MOON), 0); assert.equal(a.act(bob, NIGHT), 0); assert.equal(a.act(joe, NIGHT), 3); assert.deepEqual(today(a.state).people, [1, 4]);
  });
  test('the lead changes, the best one is found, and the first one stays the best when two are equal', () => {
    const a = open(SIZE, T0); a.act(mia, MOON); assert.equal(today(a.state).best, 0); a.act(tom, NIGHT); assert.deepEqual([today(a.state).ahead, today(a.state).best, today(a.state).turns], [1, 0, 0]);
    a.act(tom, NIGHT); assert.deepEqual([today(a.state).ahead, today(a.state).best, today(a.state).turns], [2, 1, 1]); a.act(mia, MOON); assert.equal(today(a.state).best, 1); a.act(mia, MOON); assert.deepEqual([today(a.state).ahead, today(a.state).best, today(a.state).turns], [1, 0, 2]);
  });
  test('midnight: the last second counts for the old day, the next one starts a new match', () => {
    const a = open(SIZE, T0 + DAY - 1); a.act(mia, MOON); a.act(tom, NIGHT); a.act(tom, NIGHT); a.time++; const before = Buffer.from(a.state); assert.equal(a.act(tom, [9]), 1); assert(a.state.equals(before));
    assert.equal(a.act(tom, MOON), 0); const t = today(a.state); assert.deepEqual([t.day, t.closed, t.people, t.pulls, t.cm, t.turns, t.ahead], [D0 + 1, 1, [1, 0], [1, 0], [100, 0], 0, 1]);
    assert.deepEqual(old(a.state, 0), { day: D0, people: [1, 1], pulls: 3, cm: [200, 350], best: 350, key: hex(tom) }); assert.equal(a.act(mia, NIGHT), 0);
  });
  test('30 played days stay, day 31 takes the place of the first, days without a pull are left out', () => {
    const a = open(SIZE, T0); for (let d = 0; d < 32; d++) { a.time = T0 + d * 2 * DAY + 5; assert.equal(a.act(d % 2 ? mia : tom, d % 2 ? MOON : NIGHT), 0); }
    assert.equal(today(a.state).closed, 31); assert.equal(old(a.state, 30).day, D0 + 60); assert.equal(old(a.state, 1).day, D0 + 2); assert.equal(old(a.state, 1).key, hex(mia)); assert.equal(today(a.state).day, D0 + 62);
  });
  test('wrong bytes change nothing', () => { const a = open(SIZE, T0); a.act(mia, MOON); const had = Buffer.from(a.state); for (const d of [[0], [3], [255], [1, 0], [2, 2], Buffer.alloc(127, 1)]) assert.equal(a.act(mia, d), 1); assert(a.state.equals(had)); });
  test('numbers stop at their end, they never start again at 0', () => {
    const a = open(SIZE, T0 + 5); a.act(mia, MOON); a.act(tom, NIGHT); if (!a.poke) return 'needs a state that was changed by hand, only in the harness'; const s = Buffer.from(a.state); for (const at of [16, 24, 36, ROWS + 32, ROWS + 36]) s.writeUInt32LE(0xffffffff, at); a.poke(s);
    assert.equal(a.act(mia, MOON), 0); assert.deepEqual([today(a.state).pulls[0], today(a.state).cm[0], row(a.state, 0).cm, row(a.state, 0).pulls], Array(4).fill(0xffffffff));
    a.time += DAY; assert.equal(a.act(tom, MOON), 0); assert.equal(old(a.state, 0).pulls, 0xffffffff); assert.equal(old(a.state, 0).best, 0xffffffff);
  });
  test('1024 people pull, number 1025 has to wait for tomorrow, and the last one still fits into the limit', () => {
    const a = open(SIZE, T0 + 9); for (let i = 0; i < 1024; i++) assert.equal(a.act(people[i], i % 2 ? MOON : NIGHT), 0, 'person ' + i);
    assert.equal(a.act(people[1024], MOON), 4); if (a.units) console.log('  compute units, the last one who found a place:', a.units); assert.equal(a.act(people[1023], MOON), 0); if (a.units) { console.log('  compute units, the last of 1024 once more:', a.units); assert(a.units < 40000); } assert.deepEqual(today(a.state).people, [512, 512]);
    a.time += DAY; assert.equal(a.act(people[1024], MOON), 0); if (a.units) console.log('  compute units, a new day after a full table:', a.units); assert.equal(today(a.state).people[0], 1); assert.deepEqual(old(a.state, 0).people, [512, 512]);
  }, true);
  test('4000 random pulls in 9 days, against the same rules written a second time', () => {
    const a = open(SIZE, T0), b = new Plain(); let seed = 7; const R = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; }; const codes = {};
    for (let i = 0; i < 4000; i++) {
      a.time += R(20) ? R(60) : R(8000); const p = people[R(R(3) ? 12 : 120)], team = R(2), code = a.act(p, [team + 1]); assert.equal(code, b.act(hex(p), team, a.time, i), 'pull ' + i); codes[code] = (codes[code] ?? 0) + 1;
      if (code === 0) { const t = today(a.state); assert.deepEqual([t.day, t.closed, t.people, t.pulls, t.cm, t.turns, t.ahead, row(a.state, t.best).cm], [b.day, b.days.length, [b.sum(0), b.sum(1)], [b.sum(0, 'pulls'), b.sum(1, 'pulls')], [b.sum(0, 'cm'), b.sum(1, 'cm')], b.turns, b.ahead, b.best().cm]); if (t.closed) { const { key, ...o } = old(a.state, t.closed - 1), { key: _, ...w } = b.days.at(-1); assert.deepEqual(o, w); } }
    }
    assert(codes[0] > 500 && codes[2] > 100 && codes[3] > 5, JSON.stringify(codes)); assert(b.days.length >= 3); return `${b.days.length} days, answers ${JSON.stringify(codes)}`;
  }, true);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { Stage } = await import('../../engine/tests/stage.mjs'), { person } = await import('../../engine/tests/kit.mjs'), people = Array.from({ length: 1025 }, person); let bad = 0, most = 0;
  /** the clock of the stage in seconds: a.time is the time of the next block. Blocks in the same second are one millisecond apart */
  const open = (size, time) => { const s = new Stage('tug-of-war'); assert.equal(s.state.length, size); return { time, get state() { return s.state; }, get units() { return s.units; }, act(who, data) { s.wait(Math.max(this.time * 1000, s.time + 1) - s.time - 1000); const why = s.act(who, data); most = Math.max(most, s.units); if (!why) return 0; const n = why.match(/^The app refused this action\. \((\d+)\)$/); assert(n, why); return +n[1]; } }; };
  cases(open, people, (name, f) => { const t = Date.now(); try { const more = f(); console.log('ok ', name, more ?? '', Date.now() - t, 'ms'); } catch (e) { bad++; console.log('BAD', name, e.stack.slice(0, 900)); } });
  console.log(`most compute units of one action: ${most}`); process.exit(bad ? 1 : 0);
}
