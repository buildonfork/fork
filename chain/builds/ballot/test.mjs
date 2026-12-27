// The rules of this app, tried in the real engine: node chain/builds/ballot/test.mjs   (needs chain/builds/out/ballot, made by make.mjs)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const T0 = 1_800_000_100, HOUR = 3600, SIZE = 86056, ROWS = 40 + 64 * 64;
const sha = (t) => createHash('sha256').update(t).digest(), u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, i64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };
const app = (n) => sha('app ' + n), START = Buffer.concat([Buffer.from([1]), Buffer.alloc(40)]);
const poll = (ends, n = 1) => Buffer.concat([Buffer.from([1]), app(n), i64(ends)]), vote = (n, choice, tag) => Buffer.concat([Buffer.from([2]), u32(n), Buffer.from([choice]), tag]);
/** a tag whose rows start at `home` */
const tag = (n, home) => { const t = Buffer.from(sha('tag ' + n).subarray(0, 16)); if (home !== undefined) t.writeUInt16LE(home); return t; };
const read = (s, n) => { const p = 40 + ((n - 1) % 64) * 64; return { app: s.subarray(p, p + 32), block: Number(s.readBigUInt64LE(p + 32)), ends: Number(s.readBigInt64LE(p + 40)), yes: s.readUInt32LE(p + 48), no: s.readUInt32LE(p + 52), number: s.readUInt32LE(p + 56) }; };
export function cases(open, people, test) {
  const [fork, mia, tom] = people;
  const start = () => { const a = open(SIZE, T0); assert.equal(a.act(fork, START), 0); return a; };
  test('nobody can open before there is a keeper, and only the keeper after', () => {
    const a = open(SIZE, T0);
    assert.equal(a.act(mia, poll(T0 + HOUR)), 2); assert.equal(a.act(mia, vote(1, 1, tag(1))), 3); assert.equal(a.act(mia, vote(0, 1, tag(1))), 3); assert(a.state.equals(Buffer.alloc(SIZE)));
    assert.equal(a.act(fork, START), 0); assert(a.state.subarray(0, 32).equals(fork.key)); assert(a.state.subarray(32).equals(Buffer.alloc(SIZE - 32)));
    assert.equal(a.act(mia, START), 2); assert.equal(a.act(fork, START), 1); assert.equal(a.act(mia, poll(T0 + HOUR)), 2); assert.equal(a.act(mia, vote(1, 1, tag(1))), 3);
    assert.equal(a.act(fork, poll(T0 + HOUR, 5)), 0); const p = read(a.state, 1); assert(p.app.equals(app(5))); assert.equal(p.ends, T0 + HOUR); assert.equal(p.number, 1); assert(p.block > 0); assert.equal(a.state.readUInt32LE(32), 1);
  });
  test('one vote for one tag, and it can be moved until the end', () => {
    const a = start(); a.act(fork, poll(T0 + HOUR));
    assert.equal(a.act(mia, vote(1, 1, tag(1))), 0); assert.equal(a.act(mia, vote(1, 1, tag(1))), 5); assert.equal(a.act(tom, vote(1, 0, tag(2))), 0); assert.deepEqual([read(a.state, 1).yes, read(a.state, 1).no], [1, 1]);
    assert.equal(a.act(mia, vote(1, 0, tag(1))), 0); assert.deepEqual([read(a.state, 1).yes, read(a.state, 1).no], [0, 2]);
    a.time = T0 + HOUR - 1; assert.equal(a.act(mia, vote(1, 1, tag(1))), 0); a.time = T0 + HOUR; assert.equal(a.act(mia, vote(1, 0, tag(1))), 4); assert.deepEqual([read(a.state, 1).yes, read(a.state, 1).no], [1, 1]);
    assert.equal(a.act(mia, vote(2, 1, tag(1))), 3); assert.equal(a.act(mia, vote(0xffffffff, 1, tag(1))), 3);
  });
  test('wrong bytes change nothing', () => {
    const a = start(); a.act(fork, poll(T0 + HOUR)); const before = Buffer.from(a.state);
    for (const d of [[0], [1], [2], [3, 1], [255], [...START, 0], START.subarray(0, 40), vote(1, 2, tag(1)), vote(1, 255, tag(1)), vote(1, 1, tag(1)).subarray(0, 21), [...vote(1, 1, tag(1)), 0], poll(T0), poll(-1), Buffer.alloc(127, 1)]) assert.equal(a.act(fork, d), 1);
    assert(a.state.equals(before));
  });
  test('two votes at once do not mix', () => {
    const a = start(); a.act(fork, poll(T0 + HOUR, 1)); a.act(fork, poll(T0 + 2 * HOUR, 2));
    assert.equal(a.act(mia, vote(1, 1, tag(1))), 0); assert.equal(a.act(mia, vote(2, 0, tag(1))), 0); a.time = T0 + HOUR; assert.equal(a.act(mia, vote(1, 0, tag(1))), 4); assert.equal(a.act(mia, vote(2, 1, tag(1))), 0);
    assert.deepEqual([read(a.state, 1).yes, read(a.state, 1).no, read(a.state, 2).yes, read(a.state, 2).no], [1, 0, 1, 0]);
  });
  test('32 people with the same home are the most, a vote that is over makes room, and its result stays', () => {
    const a = start(); a.act(fork, poll(T0 + HOUR, 1)); a.act(fork, poll(T0 + 3 * HOUR, 2));
    for (let i = 0; i < 32; i++) assert.equal(a.act(mia, vote(1, 1, tag(i, 4090))), 0); // goes around the end of the table
    assert.equal(a.act(mia, vote(1, 1, tag(99, 4090))), 6); assert.equal(a.act(mia, vote(2, 1, tag(99, 4090))), 6); assert.equal(a.act(mia, vote(1, 0, tag(31, 4090))), 0);
    a.time = T0 + HOUR; for (let i = 0; i < 32; i++) assert.equal(a.act(mia, vote(2, 0, tag(i, 4090))), 0);
    assert.equal(a.act(mia, vote(2, 0, tag(99, 4090))), 6); assert.deepEqual([read(a.state, 1).yes, read(a.state, 1).no, read(a.state, 2).yes, read(a.state, 2).no], [31, 1, 0, 32]);
    if (a.units) console.log('  compute units, 32 full rows:', a.units);
  });
  test('nobody votes twice after a row before theirs became free', () => {
    const a = start(); a.act(fork, poll(T0 + HOUR, 1)); a.act(mia, vote(1, 1, tag(1, 50))); a.time = T0 + HOUR;
    a.act(fork, poll(T0 + 100 * HOUR, 2)); a.act(mia, vote(2, 1, tag(2, 50))); assert.equal(a.state.readUInt16LE(ROWS + 51 * 20), 2);
    for (let n = 3; n <= 65; n++) assert.equal(a.act(fork, poll(a.time + 1 + (n === 65 ? 99 * HOUR : 0), n)) || (a.time++, 0), 0, 'poll ' + n); // vote 1 is gone, its row is empty
    assert.equal(a.act(mia, vote(1, 1, tag(9))), 3); assert.equal(a.act(mia, vote(2, 1, tag(2, 50))), 5); assert.equal(a.act(mia, vote(2, 0, tag(2, 50))), 0); assert.deepEqual([read(a.state, 2).yes, read(a.state, 2).no], [0, 1]);
    assert.equal(a.act(fork, poll(a.time + HOUR, 66)), 7); assert.equal(a.state.readUInt32LE(32), 65); // vote 2 still stands there
    assert.equal(read(a.state, 65).number, 65); assert.equal(read(a.state, 65).yes, 0);
  });
  test('520 holders in 10 votes, more rows than the table has, against a plain count', () => {
    const a = start(); let left = 0;
    for (let n = 1; n <= 10; n++) {
      assert.equal(a.act(fork, poll(a.time + 1000, n)), 0); const own = new Map();
      for (let i = 0; i < 520; i++) { const c = (i * 7 + n) % 3 ? 1 : 0; if (a.act(mia, vote(n, c, tag(i))) === 0) own.set(i, c); else left++; if (i % 9 === 0 && own.has(i)) { assert.equal(a.act(mia, vote(n, 1 - c, tag(i))), 0); own.set(i, 1 - c); } }
      const p = read(a.state, n), yes = [...own.values()].filter(Boolean).length; assert.deepEqual([p.yes, p.no], [yes, own.size - yes]); a.time += 1000;
    }
    assert.equal(left, 0);
  }, true);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { Stage } = await import('../../engine/tests/stage.mjs'), { person } = await import('../../engine/tests/kit.mjs'), people = Array.from({ length: 1025 }, person); let bad = 0, most = 0;
  /** the clock of the stage in seconds: a.time is the time of the next block. Blocks in the same second are one millisecond apart */
  const open = (size, time) => { const s = new Stage('ballot'); assert.equal(s.state.length, size); return { time, get state() { return s.state; }, get units() { return s.units; }, act(who, data) { s.wait(Math.max(this.time * 1000, s.time + 1) - s.time - 1000); const why = s.act(who, data); most = Math.max(most, s.units); if (!why) return 0; const n = why.match(/^The app refused this action\. \((\d+)\)$/); assert(n, why); return +n[1]; } }; };
  cases(open, people, (name, f) => { const t = Date.now(); try { const more = f(); console.log('ok ', name, more ?? '', Date.now() - t, 'ms'); } catch (e) { bad++; console.log('BAD', name, e.stack.slice(0, 900)); } });
  console.log(`most compute units of one action: ${most}`); process.exit(bad ? 1 : 0);
}
