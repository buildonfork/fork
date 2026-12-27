// $FORK holders make the blocks: who sits in the ring, whose turn it is, and what happens to a block that is handed in. See docs/HOLDERS.md.
import { b58, readHanded, sameHash } from './bytes.mjs';
import { Say } from './rules.mjs';

const E = process.env, TURN = Number(E.TURN_MS || 1500), /** out for this long after a wrong block */ OUT = Number(E.OUT_MS || 600000), RECHECK = Number(E.RECHECK_MS || 600000);
const /** no action for this long: slower */ QUIET = Number(E.QUIET_MS || 600000), SLOW = Number(E.SLOW_MS || 10000);
const TRIES = 3, LATES = 3, AHEAD = 2000, MAX_SEATS = 500, MAX_SEATS_IP = 3, KEEP = 20, /** actions in one turn, and bytes of them: a phone has to get and do them in time, and the server does them again */ MOST = 60, ROOM = 90000;

export class Turns {
  /** `chain` gives and takes the actions and saves the blocks, `holders` knows who holds enough */
  constructor(chain, holders) {
    this.chain = chain; this.holders = holders; /** the head of the ring is next */ this.ring = []; this.turn = null; /** wallet -> when it may come back */ this.banned = new Map();
    /** thrown turns, newest first. The ones in `open` wait for the block that somebody else makes */ this.thrown = []; this.open = []; /** wallets that had this block already */ this.tried = new Set();
    /** the last action, or when the first maker came */ this.acted = 0; this.over = false;
  }
  get size() { return this.ring.length; }
  /** how long from one block to the next, if not the usual time */
  get slow() { return this.size && Date.now() - this.acted > QUIET ? SLOW : 0; }
  name(key) { return this.chain.names.get(key) ?? ''; }
  now() { const t = this.turn; return t && { n: t.n, key: t.seat.key, name: this.name(t.seat.key), tries: this.tried.size }; }

  // ---- seats
  /** may this one sit down? Throws for a full house, answers ms for somebody who is out */
  mayI(wallet, who) {
    const until = this.banned.get(wallet) ?? 0, left = until - Date.now(); if (left > 0) return left; this.banned.delete(wallet);
    const others = this.ring.filter((s) => s.wallet !== wallet);
    if (others.length >= MAX_SEATS) throw new Say('All seats are taken right now. Try again soon.', 503);
    if (others.filter((s) => s.who === who).length >= MAX_SEATS_IP) throw new Say(`At most ${MAX_SEATS_IP} browsers from one place can make blocks. Close one.`, 429);
    return 0;
  }
  sit({ wallet, key, who, res }) {
    const old = this.ring.find((s) => s.wallet === wallet), seat = { wallet, key, who, res, since: old?.key === key ? old.since : Date.now(), late: 0, checked: 0 };
    if (!this.size) this.acted = Math.max(this.acted, Date.now());
    this.ring.push(seat); if (old) this.leave(old, 'This wallet took a seat in another window.', old.key === key ? 0 : OUT);
    res.on('close', () => this.leave(seat, 'The browser went away.')); this.count(); this.look(seat);
    return seat;
  }
  /** off the ring. If it was their turn, the next one gets it at once */
  leave(seat, why, wait = -1) {
    const i = this.ring.indexOf(seat); if (i < 0) return; this.ring.splice(i, 1);
    if (wait >= 0) { this.say(seat, 'out', { why, wait }); seat.res.end(); }
    if (!this.size) this.chain.left = Date.now();
    this.count(); if (this.turn?.seat === seat) this.throwOut(why);
  }
  count() { for (const s of this.ring) this.say(s, 'seat', { key: s.key, online: this.size }); }
  say(seat, event, data) { this.write(seat, `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
  write(seat, line) { if (seat.res.destroyed || seat.res.writableEnded) return; if (seat.res.writableLength > 1 << 20) seat.res.destroy(); else seat.res.write(line); }
  /** reads the balance again when it is time */
  async look(seat) {
    if (Date.now() - seat.checked < RECHECK) return; seat.checked = Date.now(); let ok = true;
    if (!this.holders.pass(seat.key)) return this.leave(seat, 'Your sign in is over. Sign in again.', 0);
    try { ok = await this.holders.recheck(seat.key); } catch { /* Solana is not there: nobody loses a seat for that */ }
    if (!ok) this.leave(seat, 'This wallet does not hold enough $FORK any more.', 0);
  }
  lookAll() { for (const s of [...this.ring]) { if (!this.holders.pass(s.key)) this.leave(s, 'Your sign in is over. Sign in again.', 0); else void this.look(s); } for (const [w, until] of this.banned) if (until < Date.now()) this.banned.delete(w); }

  // ---- turns
  /** a new block is due. false = nobody is here, the server makes it */
  start() { this.tried.clear(); return this.next(); }
  next() {
    /* a block that adds or pauses an app is only made by Fork's server */ const seat = this.tried.size < TRIES && !this.chain.needsKey && !this.chain.queue.some((q) => q.alone) ? this.ring.find((s) => !this.tried.has(s.wallet)) : null; if (!seat) return false;
    this.ring.splice(this.ring.indexOf(seat), 1); this.ring.push(seat); this.tried.add(seat.wallet);
    const c = this.chain, txs = c.takeActions(MOST, ROOM).map((q) => q.tx), n = c.height + 1;
    this.turn = { n, seat, txs, timer: setTimeout(() => this.late(seat), TURN) };
    this.say(seat, 'turn', { n, parent: c.hash, after: c.lastTime, now: Date.now(), ms: TURN, actions: txs.map((t) => t.toString('base64')) });
    c.tell('turn', { n, key: seat.key, name: this.name(seat.key) }); return true;
  }
  late(seat, why = 'The block came too late.') { seat.late++; if (seat.late >= LATES) this.leave(seat, `Your browser missed its turn ${LATES} times in a row. ${why}`, 0); else this.throwOut(why); }
  /** this turn is over without a block. Its actions go into the next one, before everything newer */
  throwOut(why) {
    const t = this.turn, c = this.chain, key = t.seat.key, entry = { n: t.n, key, name: this.name(key), why, time: Date.now() };
    this.end(); c.giveBack(); if (this.over) return; this.open.unshift(entry); c.tell('thrown', entry); if (!this.next()) c.makeAlone();
  }
  end() { clearTimeout(this.turn?.timer); this.turn = null; }
  /** a block is in the file. The thrown turns for it now know who made it instead */
  done(b) { if (this.open.length) { this.thrown = [...this.open.splice(0).map((e) => ({ ...e, by: b.maker })), ...this.thrown].slice(0, KEEP); } }
  /** the chain changed over: a browser with the old page can only make old signatures */
  clear(why) { for (const s of [...this.ring]) this.leave(s, why, 0); }
  /** the server stops or starts again */
  stop() { this.over = true; this.end(); for (const s of this.ring.splice(0)) s.res.end(); }

  /** a browser hands in a block. Answers its number, or throws the reason */
  hand(raw, who) {
    const c = this.chain, b = readHanded(raw, !!this.chain.q), t = this.turn; if (!b) throw new Say('This is not a block that a browser can hand in.');
    if (b.n <= c.height) throw new Say('This turn is over. That block is already made.', 409);
    if (!t || t.seat.key !== b58(b.maker)) throw new Say('It is not your turn.', 409);
    // keys are public, so a block without a right signature could come from anybody. Nobody loses their turn because of a stranger
    const proven = sameHash(b, raw) && c.provenBy(b); if (!proven && who !== t.seat.who) throw new Say('The signature of the maker is wrong.');
    const { why, clock, results } = this.judge(b, raw, t, proven);
    // a clock that is a little off is no lie: the turn is gone, the seat is not
    if (clock) { this.late(t.seat, why); throw new Say(why); }
    if (why) { this.banned.set(t.seat.wallet, Date.now() + OUT); this.leave(t.seat, why, OUT); throw new Say(why); }
    this.end(); t.seat.late = 0; this.say(t.seat, 'ok', { n: b.n }); c.keep(raw, results); c.after(); return b.n;
  }
  judge(b, raw, t, proven) {
    const c = this.chain, no = (why) => ({ why });
    if (!sameHash(b, raw)) return no('The hash does not fit what is in the block.'); if (!proven) return no('The signature of the maker is wrong.');
    if (b.n !== t.n) return no('The block does not have the next number.'); if (b.parent.toString('hex') !== c.hash) return no('The block does not follow the one before it.');
    if (b.time <= c.lastTime) return { clock: true, why: 'The time of the block is not after the block before it.' }; if (b.time > Date.now() + AHEAD) return { clock: true, why: 'The time of the block is in the future.' };
    let i = 0; for (const x of b.txs) { while (i < t.txs.length && !t.txs[i].equals(x)) i++; if (i++ >= t.txs.length) return no('There is an action in the block that was not given to this browser, or the order is wrong.'); }
    let results = []; if (t.txs.length) {
      const mine = c.tryOut(b.time, b.maker, t.txs); results = mine.results;
      if (mine.block.readUInt32LE(144) > b.txs.length) return no('An action that works was left out of the block.');
      if (!mine.block.subarray(112, 144).equals(raw.subarray(112, 144))) return no('The actions did something else than the block says.');
    }
    return { why: c.checkIn(raw), results };
  }
}
