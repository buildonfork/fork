/** Reads the first bytes of a file: is it really a picture, and how big is it? The name of a file proves nothing. */
export type Seen = { type: 'png' | 'jpeg' | 'webp' | 'gif'; w: number; h: number };
export const MAX_BYTES = 10e6, MAX_PIXELS = 60e6, KINDS = 'PNG, JPG, WebP or GIF';
const is = (b: Uint8Array, at: number, s: string) => { for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false; return true; };
export function sniff(b: Uint8Array): Seen | null {
  const be = (i: number) => (b[i] << 8) | b[i + 1], le = (i: number) => b[i] | (b[i + 1] << 8);
  if (b.length < 26) return null;
  if (b[0] === 0x89 && is(b, 1, 'PNG\r\n\x1a\n') && is(b, 12, 'IHDR')) return { type: 'png', w: be(16) * 65536 + be(18), h: be(20) * 65536 + be(22) };
  if (is(b, 0, 'GIF87a') || is(b, 0, 'GIF89a')) return { type: 'gif', w: le(6), h: le(8) };
  if (is(b, 0, 'RIFF') && is(b, 8, 'WEBP')) {
    if (is(b, 12, 'VP8X') && b.length > 29) return { type: 'webp', w: 1 + le(24) + (b[26] << 16), h: 1 + le(27) + (b[29] << 16) };
    if (is(b, 12, 'VP8L')) return { type: 'webp', w: 1 + (((b[22] & 63) << 8) | b[21]), h: 1 + (((b[24] & 15) << 10) | (b[23] << 2) | (b[22] >> 6)) };
    if (is(b, 12, 'VP8 ') && b.length > 29) return { type: 'webp', w: le(26) & 16383, h: le(28) & 16383 }; return null;
  }
  // a JPEG is a row of parts. The size is in the part that starts the picture
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 8 < b.length; ) { if (b[i] !== 0xff) return null; const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'jpeg', w: be(i + 7), h: be(i + 5) }; if (m === 0xda || m === 0xd9) return null; i += 2 + be(i + 2); }
  return null;
}
/** why we can’t take this file, or null if it looks fine */
export function refuse(name: string, size: number, s: Seen | null): string | null {
  if (!size) return `${name} is empty.`; if (size > MAX_BYTES) return `That file has ${Math.ceil(size / 1e6)} MB. Use a picture with at most ${MAX_BYTES / 1e6} MB.`;
  if (!s) return /\.(hei[cf]|svg|avif|bmp|tiff?|ico)$/i.test(name) ? `This kind of picture doesn’t work here. Use a ${KINDS}.` : `${name} is not a picture we can read. Use a ${KINDS}.`;
  return !s.w || !s.h ? 'This picture can’t be opened. The file is damaged.' : s.w * s.h > MAX_PIXELS ? 'That picture is too big to open here. Use one with at most 60 megapixels.' : null;
}
