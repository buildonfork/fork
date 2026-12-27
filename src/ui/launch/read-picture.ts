import { SIDE, fromPicture, type Art } from '@/star/art'; import { MAX_BYTES, refuse, sniff } from './sniff';
/** a picture that was opened on this device. The file is never sent anywhere */
export type Source = HTMLCanvasElement;
/** the square that is used, in pixels of the source */
export type Cut = { x: number; y: number; size: number };
const MOST = 1600;
export async function openPicture(f: File): Promise<{ src: Source } | { no: string }> {
  const name = f.name || 'That file'; if (f.size > MAX_BYTES || !f.size) return { no: refuse(name, f.size, null)! };
  try {
    const bytes = new Uint8Array(await f.arrayBuffer()), seen = sniff(bytes), no = refuse(name, f.size, seen); if (no || !seen) return { no: no ?? `${name} is not a picture.` };
    const b = await createImageBitmap(new Blob([bytes], { type: 'image/' + seen.type })), k = Math.min(1, MOST / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close(); return { src: c };
  } catch { return { no: 'This picture can’t be opened. The file is damaged.' }; }
}
/** the biggest square, in the middle */
export const middle = (s: Source): Cut => { const size = Math.min(s.width, s.height); return { x: (s.width - size) / 2, y: (s.height - size) / 2, size }; };
/** how far somebody can zoom in: never below the 64 tiles of the wall, and never more than 8 times */
export const least = (s: Source) => { const whole = Math.min(s.width, s.height); return Math.min(whole, Math.max(whole / 8, Math.min(SIDE, whole))); };
/** keeps the square inside the picture */
export function inside(s: Source, c: Cut): Cut { const size = Math.max(least(s), Math.min(Math.min(s.width, s.height), c.size)); return { size, x: Math.max(0, Math.min(s.width - size, c.x)), y: Math.max(0, Math.min(s.height - size, c.y)) }; }
/** turns the square into 4,096 tiles. Made smaller in steps of two, so no detail flickers away */
export function cutPicture(s: Source, c: Cut): Art {
  let size = Math.max(SIDE, Math.min(1024, Math.round(c.size))), a = sheet(size); a.g.drawImage(s, c.x, c.y, c.size, c.size, 0, 0, size, size);
  while (size > SIDE) { const n = Math.max(SIDE, Math.ceil(size / 2)), d = sheet(n); d.g.drawImage(a.c, 0, 0, size, size, 0, 0, n, n); a = d; size = n; }
  return fromPicture(a.g.getImageData(0, 0, SIDE, SIDE).data);
}
/** the square as a real photo, for Raydium: a JPEG of 512 by 512, 200 KB at most, as a data link. A see-through picture stands on the dark of the page */
export function photoOf(s: Source, c: Cut): string {
  const { c: o, g } = sheet(512); g.fillStyle = '#1C1C1B'; g.fillRect(0, 0, 512, 512); g.drawImage(s, c.x, c.y, c.size, c.size, 0, 0, 512, 512);
  let q = 0.86, t = o.toDataURL('image/jpeg', q); while (atob(t.split(',')[1]).length > 200_000 && q > 0.1) t = o.toDataURL('image/jpeg', (q -= 0.08)); return t;
}
function sheet(n: number) { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: n === SIDE })!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; return { c, g }; }
