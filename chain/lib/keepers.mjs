// Jobs of Fork's key in Fork's own apps. The server asks due() every few seconds and puts what it gets into the chain, one action at a time.
// A job reads everything from the state of its app, so it can be stopped and started at any time. A refused action is asked for again.
import { createHash, randomBytes } from 'node:crypto'; import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeSync } from 'node:fs'; import { join } from 'node:path';
const QUIZ = new URL('./quiz.json', import.meta.url), HOUR = 3600, OPEN = 1;
/** The answers stay with the server until the day is over. Every chain needs a folder of its own. */
class Quiz {
  constructor({ dir, log = () => {}, questions }) { this.dir = dir; this.log = log; this.questions = questions; this.said = ''; mkdirSync(dir, { recursive: true, mode: 0o700 }); }
  /** the same thing is said once, not every two seconds */
  say(t) { if (this.said !== t) this.log(`quiz: ${this.said = t}`); return null; }
  due({ state, now }) {
    const s = Math.floor(now / 1000), number = state.readUInt16LE(32), slot = state.subarray(456, 968), ends = Number(slot.readBigInt64LE(0));
    if (number > 0) {
      if (s < ends + 2) return null; // the clock of the block can be a little behind
      if (slot[10] === OPEN) {
        const print = slot.subarray(32, 64), k = this.find(number, (k) => fingerprint(k).equals(print));
        if (k) return Buffer.from([3, k.answer, ...Buffer.from(k.bytes, 'hex')]);
        // the file is gone. One hour to bring it back, then nobody loses anything
        if (s < ends + HOUR) return this.say(`the answer of day ${number} is missing in ${this.dir}. One hour after the end the day is taken back`);
        this.say(`day ${number} is taken back, its answer is lost`); return Buffer.from([4, number & 255, number >> 8]);
      }
    }
    const next = number + 1, all = this.questions ?? JSON.parse(readFileSync(QUIZ, 'utf8')), q = all[number];
    if (!q) return this.say(`no question left for day ${next}. Add new ones at the end of chain/lib/quiz.json`);
    if (all.length - number <= 7) this.say(`only ${all.length - number} questions left`);
    const text = Buffer.from([q.q, ...q.a].join('\n')); if (text.length > 414 || q.a.length !== 4 || !(q.right >= 0 && q.right < 4) || text.filter((b) => b === 10).length !== 4) return this.say(`question ${next} in quiz.json is not right`);
    const len = state.readUInt16LE(40), there = state.subarray(42, 42 + len);
    if (!there.equals(text)) { const at = len < text.length && there.equals(text.subarray(0, len)) ? len : 0; return Buffer.concat([Buffer.from([1, at & 255, at >> 8]), text.subarray(at, at + 124)]); }
    return Buffer.concat([Buffer.from([2]), fingerprint(this.find(next, (k) => k.answer === q.right && k.text === text.toString()) ?? this.fresh(next, q.right, text.toString()))]);
  }
  /** a file is never written over: its question may be in a block already */
  find(number, fits) {
    for (const f of readdirSync(this.dir)) if (f.startsWith(`quiz-${number}-`) && f.endsWith('.json')) { let k; try { k = JSON.parse(readFileSync(join(this.dir, f), 'utf8')); } catch (e) { if (e instanceof SyntaxError) continue; throw e; } if (k.number === number && /^[0-9a-f]{64}$/.test(k.bytes) && fits(k)) return k; }
    return null;
  }
  /** on the disk, really, before the question goes out */
  fresh(number, answer, text) {
    const k = { number, answer, bytes: randomBytes(32).toString('hex'), text }, to = join(this.dir, `quiz-${number}-${fingerprint(k).toString('hex').slice(0, 16)}.json`), fd = openSync(`${to}.new`, 'w', 0o600);
    try { writeSync(fd, JSON.stringify(k)); fsyncSync(fd); } finally { closeSync(fd); } renameSync(`${to}.new`, to); const d = openSync(this.dir, 'r'); try { fsyncSync(d); } finally { closeSync(d); } return k;
  }
}
/** sha256(answer | 32 random bytes | number of the day u32), as in chain/builds/daily-quiz/app.rs */
const fingerprint = (k) => { const n = Buffer.alloc(4); n.writeUInt32LE(k.number); return createHash('sha256').update(Buffer.from([k.answer])).update(Buffer.from(k.bytes, 'hex')).update(n).digest(); };
export const KEEPERS = { quiz: Quiz };
