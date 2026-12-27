/** SHA-256, written out plainly so anyone can read it. Checked against Node's own version in the tests. */
const K = new Uint32Array(64), H0 = new Uint32Array(8);
{ let n = 2, i = 0; const f = (x: number) => ((x - Math.floor(x)) * 4294967296) | 0; while (i < 64) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { if (i < 8) H0[i] = f(Math.sqrt(n)); K[i++] = f(Math.cbrt(n)); } n++; } }
const enc = new TextEncoder(), W = new Int32Array(64), h = new Int32Array(8), KI = Int32Array.from(K), HI = Int32Array.from(H0), HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0')); let buf = new Uint8Array(4096);
export function sha256(text: string): string {
  if (text.length * 3 + 72 > buf.length) buf = new Uint8Array(text.length * 3 + 4096);
  return hex(run(enc.encodeInto(text, buf).written));
}
/** the same over bytes. Gives back 32 bytes */
export function sha256Bytes(...parts: Uint8Array[]): Uint8Array {
  let len = 0; for (const p of parts) len += p.length; if (len + 72 > buf.length) buf = new Uint8Array(len + 4096);
  let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } const h = run(len), out = new Uint8Array(32); for (let i = 0; i < 32; i++) out[i] = h[i >> 2] >>> (24 - (i & 3) * 8); return out;
}
const hex = (h: Int32Array) => { let o = ''; for (let i = 0; i < 8; i++) { const x = h[i]; o += HEX[x >>> 24] + HEX[(x >>> 16) & 255] + HEX[(x >>> 8) & 255] + HEX[x & 255]; } return o; };
/** hashes the first len bytes of buf */
function run(len: number): Int32Array {
  const end = ((len + 72) >> 6) << 6; buf.fill(0, len, end); buf[len] = 0x80;
  for (let i = 0, n = len * 8; i < 6; i++, n = Math.floor(n / 256)) buf[end - 1 - i] = n & 255;
  h.set(HI);
  for (let o = 0; o < end; o += 64) {
    for (let i = 0, q = o; i < 16; i++, q += 4) W[i] = (buf[q] << 24) | (buf[q + 1] << 16) | (buf[q + 2] << 8) | buf[q + 3];
    for (let i = 16; i < 64; i++) { const x = W[i - 15], y = W[i - 2]; W[i] = (W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0; }
    let a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], j = h[6], k = h[7];
    for (let i = 0; i < 64; i++) { const t = (k + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + ((f & g) ^ (~f & j)) + KI[i] + W[i]) | 0, u = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & c) ^ (a & d) ^ (c & d))) | 0; k = j; j = g; g = f; f = (e + t) | 0; e = d; d = c; c = a; a = (t + u) | 0; }
    h[0] += a; h[1] += c; h[2] += d; h[3] += e; h[4] += f; h[5] += g; h[6] += j; h[7] += k;
  }
  return h;
}
export const short = (h: string) => (h ? `${h.slice(0, 4)}…${h.slice(-4)}` : '');
