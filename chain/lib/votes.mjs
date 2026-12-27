import { readTx, sha } from './bytes.mjs'; import { Say } from './rules.mjs';
const MOST = 32, SLOTS = 8192, TRIES = 256, DAYS = 3;
export const FIRST = { question: 'Which app do we build next?', choices: ['The Island', 'The Arena', 'Chess', 'Trivia'] };
/** counts votes from the blocks, exactly like chain/apps/vote.rs: whatever that program refuses changes nothing here */
export class Votes {
  constructor() { this.admin = null; this.polls = []; this.rows = new Map(); }
  /** tx = the bytes of an action (or what readTx made of them), n and time (ms) of its block. true = it counted */
  note(tx, n, time) {
    const t = tx instanceof Uint8Array ? readTx(tx) : tx; if (t?.app !== 'vote') return false;
    const d = t.data, count = this.polls.length;
    if (d[0] === 4 && d[1] === 0) {
      const who = Buffer.from(t.signer).toString('hex'); if (count && who !== this.admin) return false;
      const rest = d.subarray(2); if (count === MOST || rest.length < 10 || rest.length > 121 || rest[8] < 2 || rest[8] > 8) return false;
      this.admin = who; this.polls.push({ opened: Number(n), ends: rest.readBigInt64LE(0), choices: rest[8], text: rest.toString('utf8', 9), counts: Array(rest[8]).fill(0) }); return true;
    }
    if (d[0] !== 5 || d.length !== 18 || !count) return false;
    const poll = this.polls[count - 1], choice = d[1], tag = d.toString('hex', 2); if (BigInt(Math.floor(time / 1000)) >= poll.ends || choice >= poll.choices) return false;
    // a row of an older vote is an empty row, like in the program
    for (let i = 0, at = d.readUInt16LE(2) % SLOTS; i < TRIES; i++, at = (at + 1) % SLOTS) {
      const row = this.rows.get(at);
      if (row?.vote !== count) { this.rows.set(at, { vote: count, choice, tag }); poll.counts[choice]++; return true; }
      if (row.tag === tag) { if (row.choice === choice) return false; poll.counts[row.choice]--; poll.counts[choice]++; row.choice = choice; return true; }
    }
    return false;
  }
  /** GET /votes, newest first. n counts from 1, text = question|choice 1|..., choices = how many */
  list() { return this.polls.map((p, i) => ({ n: i + 1, text: p.text, choices: p.choices, ends: Number(p.ends) * 1000, counts: [...p.counts], voters: p.counts.reduce((a, b) => a + b, 0), opened: p.opened })).reverse(); }
  due() { return !this.polls.length; }
}
/** the first vote, signed by the server. number makes the action unique */
export function openTx(chainId, h, number, now = Date.now()) {
  const text = Buffer.from([FIRST.question, ...FIRST.choices].join('|')), head = Buffer.alloc(11), stamp = Buffer.alloc(32);
  head[0] = 4; head.writeBigInt64LE(BigInt(Math.floor(now / 1000) + DAYS * 86400), 2); head[10] = FIRST.choices.length;
  Buffer.from(chainId).copy(stamp, 0, 0, 24); stamp.writeBigUInt64LE(BigInt(number), 24);
  const data = Buffer.concat([head, text]), message = Buffer.concat([Buffer.from([1, 0, 1, 3]), h.key, sha('fork state vote'), sha('fork app vote'), stamp, Buffer.from([1, 2, 2, 0, 1, data.length]), data]);
  return Buffer.concat([Buffer.from([1]), h.sign(message), message]);
}
/** may this vote action of a visitor go in? t from readTx, pass from holders.pass(key of the signer) */
export function checkVote(t, pass) {
  const d = t.data;
  if (d[0] === 4) throw new Say('Only Fork can open a vote.', 403);
  if (d[0] !== 5 || d.length !== 18) throw new Say('That is not a vote.');
  if (!pass) throw new Say('Sign in with a wallet that holds $FORK to vote.', 401);
  if (d.toString('hex', 2) !== pass.tag) throw new Say('This vote does not belong to your wallet. Sign in again.', 403);
}
