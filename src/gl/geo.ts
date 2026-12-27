import * as THREE from 'three/webgpu';
/** A box with one exact bevel. position = corner sign, normal = face normal; size and bevel are applied per instance. */
export function beveledBox() {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], id = new Map<string, number>();
  const v = (s: number[], n: number[]) => { const k = s.join() + '|' + n.join(); let i = id.get(k); if (i === undefined) { i = pos.length / 3; id.set(k, i); pos.push(...s); nor.push(...n); } return i; };
  const tri = (a: number[][], b: number[][], c: number[][]) => {
    const p = [a, b, c].map(([s, n]) => s.map((x, i) => x + n[i] * 0.3)), u = p[1].map((x, i) => x - p[0][i]), w = p[2].map((x, i) => x - p[0][i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], out = a[1].map((x, i) => x + b[1][i] + c[1][i]);
    const t = [v(a[0], a[1]), v(b[0], b[1]), v(c[0], c[1])]; if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) t.reverse(); idx.push(...t);
  };
  const quad = (a: number[][], b: number[][], c: number[][], d: number[][]) => { tri(a, b, c); tri(a, c, d); };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const n = [0, 0, 0]; n[ax] = s; const [u, w] = [(ax + 1) % 3, (ax + 2) % 3];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const p = [0, 0, 0]; p[ax] = s; p[u] = i; p[w] = j; return [p, n]; });
    quad(c[0], c[1], c[2], c[3]);
  }
  for (let ax = 0; ax < 3; ax++) { const [u, w] = [(ax + 1) % 3, (ax + 2) % 3]; for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const nu = [0, 0, 0], nw = [0, 0, 0]; nu[u] = i; nw[w] = j; const p = (s: number) => { const q = [0, 0, 0]; q[ax] = s; q[u] = i; q[w] = j; return q; };
    quad([p(-1), nu], [p(1), nu], [p(1), nw], [p(-1), nw]);
  } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri([[x, y, z], [x, 0, 0]], [[x, y, z], [0, y, 0]], [[x, y, z], [0, 0, z]]);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
/** The plate everything is made of: straight edges with one exact chamfer, and corners as round as the instance asks for.
 *  position = which corner, normal = where the face looks, dir = direction inside the round corner. Radius, chamfer and size come per instance. */
export function plateBox(seg = 5) {
  const pos: number[] = [], nor: number[] = [], dir: number[] = [], idx: number[] = [], q: [number, number, number, number][] = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= seg; i++) { const a = ((a0 + (90 * i) / seg) * Math.PI) / 180, c = i === 0 && a0 % 180 === 90 ? 0 : i === seg && a0 % 180 === 0 ? 0 : Math.cos(a), s = i === 0 && a0 % 180 === 0 ? 0 : i === seg && a0 % 180 === 90 ? 0 : Math.sin(a); q.push([sx, sz, c, s]); }
  const n = q.length, ring = (y: number, cap: boolean) => { const o = pos.length / 3; for (const [sx, sz, c, s] of q) { pos.push(sx, y, sz); if (cap) nor.push(0, y, 0); else nor.push(c, 0, s); dir.push(c, s); } return o; };
  const t0 = ring(1, true), t1 = ring(1, false), b1 = ring(-1, false), b0 = ring(-1, true), band = (a: number, b: number) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(a + i, a + j, b + j, a + i, b + j, b + i); } };
  band(t0, t1); band(t1, b1); band(b1, b0); for (let i = 1; i < n - 1; i++) { idx.push(t0, t0 + i + 1, t0 + i); idx.push(b0, b0 + i, b0 + i + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 2)); g.setIndex(idx); return g;
}
export function quadGeo(centered: boolean) {
  const g = new THREE.InstancedBufferGeometry(), o = centered ? -0.5 : 0, e = o + 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute([o, o, 0, e, o, 0, e, e, 0, o, e, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
export function instances(g: THREE.InstancedBufferGeometry, names: string[], count: number, dynamic = true) {
  const n = names.length, data = new Float32Array(count * n * 4), buf = new THREE.InstancedInterleavedBuffer(data, n * 4, 1);
  if (dynamic) buf.setUsage(THREE.DynamicDrawUsage);
  names.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  g.instanceCount = 0; return { data, buf, stride: n * 4 };
}
