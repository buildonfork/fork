import { clamp, rng, ss } from '@/gl/ease';
/** The shape of an island. It comes only from the hash of the chain’s first own block: same hash, same land, forever. */
export type Side = 0 | 1 | 2 | 3; /** right, front, left, back */
export const DIR: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** where two fields touch */
export type Edge = { id: number; side: Side; /** the middle of the shared edge */ x: number; z: number };
export type Field = { id: number; /** the middle */ x: number; z: number; /** size in steps, 1 to 3 */ w: number; d: number; /** how high it lies, 0 to 4 */ lift: number; /** which rise of land it belongs to, 0 is the first */ ring: number; near: Edge[] };
export type Land = { hash: string; /** fields[0] is field 1 */ fields: Field[]; /** which field covers a step of the grid */ at: (x: number, z: number) => number };
/** how many fields there are after each rise */
export const RINGS = [34, 48, 62, 77, 93, 110, 128] as const;
const memo = new Map<string, Land>();
export function landOf(hash: string): Land {
  let l = memo.get(hash); if (l) return l; const R = rng(parseInt(hash.slice(0, 8), 16)), b = (i: number) => parseInt(hash.slice(8 + i * 2, 10 + i * 2), 16) / 255, TAU = Math.PI * 2;
  // the coast: a circle, pushed in and out by the bytes of the hash, with one bay
  const wave = [0, 1, 2, 3].map((k) => ({ a: [0.12, 0.27, 0.15, 0.09][k] * (0.45 + 0.55 * b(k)), p: b(4 + k) * TAU })), bay = b(8) * TAU, wide = 0.26 + b(9) * 0.3, deep = 2.2 + b(10) * 2.6;
  const turn = (a: number) => Math.abs(((a + Math.PI * 3) % TAU) - Math.PI), rough = new Map<string, number>(), far = (x: number, z: number) => { const k = x + ',' + z, r = Math.hypot(x, z), a = Math.atan2(z, x); let q = rough.get(k); if (q === undefined) rough.set(k, (q = R() * 0.8)); return r / wave.reduce((s, w, i) => s + w.a * Math.cos((i + 1) * a - w.p), 1) + q + deep * Math.exp(-((turn(a - bay) / wide) ** 2)) * ss(1.2, 3.4, r); };
  // two hills, one high and one low
  const h1 = [Math.cos(b(11) * TAU) * 1.9, Math.sin(b(11) * TAU) * 1.9], ha = b(11) * TAU + 1.9 + b(12) * 2.4, h2 = [Math.cos(ha) * 4.4, Math.sin(ha) * 4.4], g = (x: number, z: number, h: number[], w: number) => Math.exp(-((x - h[0]) ** 2 + (z - h[1]) ** 2) / (2 * w * w));
  const lift = (x: number, z: number) => clamp(Math.round(4.3 * g(x, z, h1, 2.1 + b(13) * 0.7) + 2.3 * g(x, z, h2, 1.5) + R() * 0.7 - 0.2), 0, 4);
  // land grows cell by cell from the middle, always the nearest one first, so it is one piece at every size
  const owner = new Map<string, number>(), edge = new Map<string, [number, number, number]>([['0,0', [0, 0, 0]]]), fields: Field[] = [], cells: [number, number][][] = [], free = (x: number, z: number) => !owner.has(x + ',' + z), N = RINGS[RINGS.length - 1];
  while (fields.length < N) {
    let best: [number, number, number] | null = null; for (const e of edge.values()) if (!best || e[2] < best[2]) best = e; const [x, z, d0] = best!, v = R(), sizes = v < 0.46 ? [[1, 1]] : v < 0.9 ? (R() < 0.5 ? [[2, 1], [1, 2]] : [[1, 2], [2, 1]]) : v < 0.96 ? [[2, 2], [2, 1], [1, 2]] : [[3, 1], [1, 3], [2, 1]]; let box = [x, z, x, z];
    if (sizes[0][0] * sizes[0][1] > 1) look: for (const [w, d] of sizes) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) { const x0 = x - i, z0 = z - j; let ok = true; for (let p = x0; p < x0 + w && ok; p++) for (let q = z0; q < z0 + d && ok; q++) ok = free(p, q) && far(p, q) < d0 + 1.7; if (ok) { box = [x0, z0, x0 + w - 1, z0 + d - 1]; break look; } }
    const id = fields.length + 1, mine: [number, number][] = []; for (let p = box[0]; p <= box[2]; p++) for (let q = box[1]; q <= box[3]; q++) { mine.push([p, q]); owner.set(p + ',' + q, id); edge.delete(p + ',' + q); }
    for (const [p, q] of mine) for (const [i, j] of DIR) if (free(p + i, q + j)) edge.set(p + i + ',' + (q + j), [p + i, q + j, far(p + i, q + j)]);
    const cx = (box[0] + box[2]) / 2, cz = (box[1] + box[3]) / 2; cells.push(mine); fields.push({ id, x: cx, z: cz, w: box[2] - box[0] + 1, d: box[3] - box[1] + 1, lift: lift(cx, cz), ring: RINGS.findIndex((n) => id <= n), near: [] });
  }
  // who touches whom, and where
  fields.forEach((f, i) => { const m = new Map<number, { side: Side; x: number; z: number; n: number }>(); for (const [p, q] of cells[i]) DIR.forEach(([a, c], s) => { const o = owner.get(p + a + ',' + (q + c)); if (!o || o === f.id) return; const e = m.get(o) ?? { side: s as Side, x: 0, z: 0, n: 0 }; e.x += p + a / 2; e.z += q + c / 2; e.n++; m.set(o, e); }); f.near = [...m].map(([id, e]) => ({ id, side: e.side, x: e.x / e.n, z: e.z / e.n })).sort((p, q) => p.id - q.id); });
  l = { hash, fields, at: (x, z) => owner.get(x + ',' + z) ?? 0 }; if (memo.size > 40) memo.clear(); memo.set(hash, l); return l;
}
