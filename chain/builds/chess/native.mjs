// The program of the chess app outside of a chain: compiled to wasm with the Rust of this computer, with a clock we can set. Only for tests.
import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const HERE = new URL('.', import.meta.url).pathname;
export const SIZE = 61456, BOARD = 640, TOP = 16, LADDER = TOP + 64 * BOARD, DAY = 86400;
export function build() {
  const w = mkdtempSync(join(tmpdir(), 'fork-chess-'));
  try {
    copyFileSync(join(HERE, 'app.rs'), join(w, 'app.rs')); writeFileSync(join(w, 'entry.rs'), readFileSync(join(HERE, '../kit/entry.rs'), 'utf8').replace(/unsafe \{ ptr::read_volatile[^\n]*\n\s*loop \{\}/, 'core::arch::wasm32::unreachable()'));
    execFileSync('rustc', ['--edition', '2021', '--crate-type', 'cdylib', '--target', 'wasm32-unknown-unknown', '-C', 'opt-level=2', '-C', 'panic=abort', '-C', 'strip=symbols', '-C', 'link-arg=--allow-undefined', '-o', 'app.wasm', 'app.rs'], { cwd: w, stdio: 'inherit' });
    return readFileSync(join(w, 'app.wasm'));
  } finally { rmSync(w, { recursive: true }); }
}
export const player = (n) => createHash('sha256').update('player ' + n).digest();
export class App {
  now = 1_800_000_000;
  constructor(wasm) {
    this.x = new WebAssembly.Instance(new WebAssembly.Module(wasm), { env: { sol_get_clock_sysvar: (p) => { const v = new DataView(this.x.memory.buffer); for (let i = 0; i < 5; i++) v.setBigUint64(p + i * 8, i === 4 ? BigInt(this.now) : 7n, true); return 0n; }, sol_sha256: () => 0n } }).exports;
    const pages = 4, base = this.x.memory.grow(pages) * 65536; this.p = base; this.m = new Uint8Array(this.x.memory.buffer); this.v = new DataView(this.x.memory.buffer);
    const v = this.v, m = this.m, one = (at, len) => { m[at] = 255; m[at + 1] = 1; m[at + 2] = 1; v.setBigUint64(at + 80, BigInt(len), true); return at + 88 + ((len + 10240 + 7) & ~7) + 8; };
    v.setBigUint64(base, 2n, true); this.who = base + 16; const s = one(base + 8, 0); m.set(player('program'), s + 40); this.s = s; this.end = one(s, SIZE); this.state = m.subarray(s + 88, s + 88 + SIZE);
  }
  /** 0 or the number it fails with. A failed action changes nothing, like in the engine */
  act(who, data) { const { m, v } = this; m.set(who, this.who); v.setBigUint64(this.end, BigInt(data.length), true); m.set(data, this.end + 8); m.set(player('program'), this.end + 8 + data.length); const before = this.keep ? this.state.slice() : null, r = Number(this.x.entrypoint(this.p)); if (r && before) { this.state.set(before); } return r; }
  at(i) { return TOP + i * BOARD; }
  u16(a) { return this.v.getUint16(this.s + 88 + a, true); } u32(a) { return this.v.getUint32(this.s + 88 + a, true); }
  game(i) { return this.u32(this.at(i) + 12); }
  move(who, i, f, t, p = 0) { const g = this.game(i); return this.act(who, [2, i, g & 255, (g >> 8) & 255, (g >> 16) & 255, g >>> 24, f, t, p]); }
  say(who, what, i, g = this.game(i)) { return this.act(who, [what, i, g & 255, (g >> 8) & 255, (g >> 16) & 255, g >>> 24]); }
  row(who) { for (let i = 0; i < 512; i++) { const a = LADDER + i * 40; if (Buffer.compare(Buffer.from(this.state.subarray(a, a + 32)), who) === 0) return [this.u16(a + 32), this.u16(a + 34), this.u16(a + 36)]; } return null; }
}
