// Runs app.rs without the chain, for tests: the same source, compiled to WebAssembly, with a clock and SHA-256 given to it.
import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const HERE = new URL('.', import.meta.url).pathname;
export function compile() {
  const d = mkdtempSync(join(tmpdir(), 'fork-small-'));
  try {
    // in WebAssembly a jump to nowhere does not stop, so a panic stops it here
    writeFileSync(join(d, 'entry.rs'), readFileSync(join(HERE, '../kit/entry.rs'), 'utf8').replace(/loop \{\}/, 'core::arch::wasm32::unreachable()')); writeFileSync(join(d, 'app.rs'), readFileSync(join(HERE, 'app.rs')));
    execFileSync('rustc', ['--edition', '2021', '--crate-type', 'cdylib', '--target', 'wasm32-unknown-unknown', '-C', 'opt-level=2', '-C', 'panic=abort', '-C', 'link-arg=--allow-undefined', '-C', 'link-arg=--export=__heap_base', '-o', 'app.wasm', 'app.rs'], { cwd: d, stdio: 'inherit' });
    return readFileSync(join(d, 'app.wasm'));
  } finally { rmSync(d, { recursive: true }); }
}
/** a state, a clock, and act(who, data) -> the number the app ends with. A failed action changes nothing */
export async function small(wasm, size, now = Date.UTC(2027, 0, 4, 0, 0, 5)) {
  let mem; const bytes = (p, n) => new Uint8Array(mem.buffer, p, n);
  const x = { now, state: Buffer.alloc(size) };
  const { instance } = await WebAssembly.instantiate(wasm, { env: {
    sol_get_clock_sysvar: (p) => { new DataView(mem.buffer).setBigInt64(p + 32, BigInt(Math.floor(x.now / 1000)), true); return 0n; },
    sol_sha256: (parts, count, out) => { const v = new DataView(mem.buffer), h = createHash('sha256'); for (let i = 0; i < Number(count); i++) h.update(bytes(v.getUint32(parts + i * 8, true), v.getUint32(parts + i * 8 + 4, true))); bytes(out, 32).set(h.digest()); return 0n; },
  } });
  mem = instance.exports.memory; const at = (instance.exports.__heap_base.value + 15) & ~7, program = Buffer.alloc(32, 7), place = (n) => 88 + ((n + 10240 + 7) & ~7) + 8, need = at + 8 + place(0) + place(size) + 200;
  if (mem.buffer.byteLength < need) mem.grow(Math.ceil((need - mem.buffer.byteLength) / 65536));
  x.act = (who, data) => {
    const v = new DataView(mem.buffer), one = at + 8, two = one + place(0), end = two + place(size); bytes(at, need - at).fill(0);
    const put = (p, key, owner, len, signer) => { bytes(p, 3).set([255, signer, 1]); bytes(p + 8, 32).set(key); bytes(p + 40, 32).set(owner); v.setBigUint64(p + 80, BigInt(len), true); };
    v.setBigUint64(at, 2n, true); put(one, who, Buffer.alloc(32), 0, 1); put(two, Buffer.alloc(32, 9), program, size, 0); bytes(two + 88, size).set(x.state);
    v.setBigUint64(end, BigInt(data.length), true); bytes(end + 8, data.length).set(data); bytes(end + 8 + data.length, 32).set(program);
    const r = Number(instance.exports.entrypoint(at)); if (r === 0) x.state = Buffer.from(bytes(two + 88, size)); return r;
  };
  return x;
}
