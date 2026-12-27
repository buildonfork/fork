import * as THREE from 'three/webgpu';
import { rest, type Engine } from './engine'; import { partMaterial } from './shaders'; import { instances } from './geo';
/** Parts that were modeled in Blender. One file holds a few parts: points, directions, a place on the part, and what each face is made of */
type Head = Record<string, { n: number; i: number; s: number; at: number; w: 2 | 4 }>;
export const FILES = { core: '/engine/core-3.bin', crown: '/engine/crown-2.bin', chess: '/engine/chess-1.bin', island: '/engine/island-2.bin', console: '/engine/console-2.bin' } as const; export type PartFile = keyof typeof FILES;
/** a, b, c: up to three colors of the coin. mint: how much the light part shines in mint. name: the row of a name in wide letters */
export type Part = { p: [number, number, number]; yaw?: number; s?: number; sx?: number; sy?: number; tilt?: number; roll?: number; a?: readonly number[]; b?: readonly number[]; c?: readonly number[]; mint?: number; fog?: number; name?: number; em?: number; /** cut off left and right of here, on the part itself */ clip?: [number, number]; lens?: number; /** a soft light on the whole part, for what you point at */ lift?: number; /** what lies in front of what, for the plain drawing */ layer?: number };
const STRIDE = 24;
/** the files are zipped, the browser opens them itself */
const unpack = (b: ArrayBuffer) => (new DataView(b).getUint16(0) === 0x1f8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b);
export class Parts {
  private kinds = new Map<string, { data: Float32Array; buf: THREE.InstancedInterleavedBuffer; mesh: THREE.Mesh; far?: { data: Float32Array; buf: THREE.InstancedInterleavedBuffer; mesh: THREE.Mesh; n: number }; n: number; max: number; s: number }>(); private files = new Map<PartFile, Promise<void>>(); private mat?: THREE.Material; ok = new Set<PartFile>();
  constructor(private e: Engine) {}
  has(name: string) { return this.kinds.has(name); }
  /** loads one file and builds its shapes. most: how many of one part can stand in a picture */
  load(f: PartFile, most = 1) {
    let p = this.files.get(f); if (!p) this.files.set(f, (p = fetch(FILES[f]).then((r) => { if (!r.ok) throw new Error(FILES[f]); return r.arrayBuffer(); }).then(unpack).then(async (b) => {
      const hl = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))) as Head, o0 = 4 + hl;
      for (const [name, h] of Object.entries(head)) { let o = o0 + h.at; const take = <T,>(C: new (b: ArrayBuffer, o: number, n: number) => T, n: number, by: number) => { const a = new C(b, o, n); o += n * by; return a; };
        const pos = take(Int16Array, h.n * 4, 2), nor = take(Int8Array, h.n * 4, 1), uv = take(Uint16Array, h.n * 2, 2), mat = take(Uint8Array, h.n * 4, 1), idx = h.w === 2 ? take(Uint16Array, h.i, 2) : take(Uint32Array, h.i, 4);
        const geo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true)); g.setAttribute('mat', new THREE.BufferAttribute(mat, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; };
        const add = (sc: THREE.Scene, max: number) => { const g = geo(), a = instances(g, ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'], max), mesh = new THREE.Mesh(g, (this.mat ??= partMaterial(this.e.U, this.e.tex))); mesh.frustumCulled = false; mesh.visible = false; sc.add(mesh); return { ...a, mesh, n: 0 }; };
        const max = name === 'lid' ? 40 : most; this.kinds.set(name, { ...add(this.e.scene, max), max, s: h.s, far: f === 'core' ? add(this.e.farScene, 2) : undefined }); }
      this.ok.add(f); await rest();
    }))); return p;
  }
  /** everything that is loaded counts as seen, near and far, so its shaders are built with the others and not in the middle of a movement */
  seen() { for (const k of this.kinds.values()) for (const t of [k, k.far]) if (t) { t.mesh.visible = true; (t.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 1; } }
  clear() { for (const k of this.kinds.values()) { k.n = 0; if (k.far) k.far.n = 0; } }
  put(name: string, q: Part, far = false) {
    const k = this.kinds.get(name); if (!k) return false; const t = far ? k.far : k; if (!t || t.n >= (far ? 2 : k.max)) return true; const d = t.data, o = t.n++ * STRIDE, s = (q.s ?? 1) * k.s;
    d[o] = q.p[0]; d[o + 1] = q.p[1]; d[o + 2] = q.p[2]; d[o + 3] = q.yaw ?? 0; d[o + 4] = s * (q.sx ?? 1); d[o + 5] = s * (q.sy ?? 1); d[o + 6] = s; d[o + 7] = q.tilt ?? 0;
    const col = (i: number, c?: readonly number[]) => { d[o + i] = c ? c[0] : 0.54; d[o + i + 1] = c ? c[1] : 0.53; d[o + i + 2] = c ? c[2] : 0.5; }; col(8, q.a); d[o + 11] = q.roll ?? 0; col(12, q.b); d[o + 15] = q.mint ?? 0; col(16, q.c); d[o + 19] = q.name ?? -1;
    d[o + 20] = q.clip ? q.clip[0] / k.s : -9; d[o + 21] = q.clip ? q.clip[1] / k.s : 9; d[o + 22] = q.fog ?? 0; d[o + 23] = q.name !== undefined ? (q.em ?? 0.2) : (q.lift ?? 0); return true;
  }
  flush() { for (const k of this.kinds.values()) for (const t of [k, k.far]) { if (!t) continue; t.mesh.visible = t.n > 0; (t.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = t.n; if (t.n) t.buf.needsUpdate = true; } }
}
