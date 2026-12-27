import { describe, expect, it } from 'vitest'; import { palOf } from '@/star/art';
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]), ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }, mix = (a: number[], b: number[], k: number) => a.map((v, i) => v * k + b[i] * (1 - k));
/** small text inside the games has to be readable in the colors of every coin */
describe('text in the colors of a coin', () => { for (const x of ['fork', 'moss', 'nightbus', 'lowtide', 'kettle', 'static'].map((slug) => ({ slug }))) { const p = palOf(x), on = rgb(p.on), on2 = rgb(p.on2), base = rgb(p.base);
  it(`${x.slug}: quiet text on a plain button`, () => { expect(ratio(on2, base)).toBeGreaterThanOrEqual(4.5); });
  it(`${x.slug}: text on a chosen button`, () => { expect(ratio(on, mix(on, base, 0.14))).toBeGreaterThanOrEqual(4.5); }); } });
