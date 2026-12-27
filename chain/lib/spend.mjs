// What Fork This costs today, in dollars, so that it can stop in time. One small file, a new count every UTC day.
import { readFileSync } from 'node:fs'; import { Later } from './store.mjs';
export class Spend {
  constructor({ file, most, log = () => {}, now = Date.now }) { Object.assign(this, { file: new Later(file), most, log, now }); this.d = { day: this.day(), usd: 0, what: {} }; try { const d = JSON.parse(readFileSync(file, 'utf8')); if (d.day === this.d.day && d.usd >= 0 && d.what) this.d = d; } catch { /* the first day */ } }
  day() { return new Date(this.now()).toISOString().slice(0, 10); }
  roll() { if (this.d.day !== this.day()) this.d = { day: this.day(), usd: 0, what: {} }; return this.d; }
  /** writes a cost down. It is counted even when the file cannot be written */
  pay(what, usd) { const d = this.roll(); d.usd += usd; d.what[what] = (d.what[what] ?? 0) + usd; this.file.put(() => JSON.stringify(this.d)).catch((e) => this.log('the costs could not be saved', e.message)); }
  left() { return Math.max(0, this.most - this.roll().usd); }
  today() { const { day, usd, what } = this.roll(); return { day, usd, what: { ...what }, most: this.most }; }
}
