import { halved } from './beat'; import { COLOR } from './palette';
import * as THREE from 'three/webgpu';
import { DCOLS, DROWS, PCOLS, WCOLS, backMaterial, farMaterial, makeUniforms, shadowMaterial, slabMaterial, stripMaterial } from './shaders';
import { PIC } from './pic'; import { Parts, type Part } from './parts'; import { instances, plateBox, quadGeo } from './geo'; import { INK, WIDE, nameWidth } from './wide'; import { COLS_N, ROWS_N } from './studio';

export type Shot = { t: [number, number, number]; az: number; el: number; ppu: number; cx: number; cy: number };
export type Slab = { p: [number, number, number]; h: [number, number, number]; yaw?: number; bevel?: number; tilt?: number; roll?: number; mode?: number; relief?: number; row?: number; x0?: number; cw?: number; rows?: number; white?: number; mint?: number; fog?: number; lens?: number; label?: number; over?: number; gain?: number; s?: number;
  /** colored metal, 0 to 1 each. Only inside app windows */ tint?: readonly [number, number, number]; /** width at the top, 1 = straight, 0 = a point */ taper?: number; /** for mode 5 (front) and 6 (top): which part of the picture sheet, 0 to 1: left, top, width, height */ uv?: readonly [number, number, number, number]; /** radius of the upright corners */ r?: number; /** 0 black metal, 1 bare titanium, 2 polished black */ kind?: number; /** colored parts: 0 metal, 1 dull like clay */ dull?: number; /** a straight cut at one end: 1 right, -1 left */ flat?: number; /** only for the drawn version: higher is drawn later */ layer?: number };
const EXTRA: Record<string, number> = { '…': 127, '→': 128, '·': 129, '♚': 130, '♛': 131, '♜': 132, '♝': 133, '♞': 134, '♟': 135, '█': 136 };
const EMPTY = new THREE.Color(0, 0, 0), FOV = 26, TAN = Math.tan((FOV * Math.PI) / 360);
export interface Scene { update(e: Engine, t: number, dt: number): void; /** heavy things, done in small steps before the first picture */ prepare?(e: Engine): Promise<void>; /** a story: its clock waits until the screen keeps up */ steady?: boolean; /** the color behind everything, the page color if missing */ bg?: readonly [number, number, number] }
/** a flat thing seen from both sides is drawn once. The renderer would draw it twice, back and front, with two shaders */
const once = <M extends THREE.Material>(m: M) => { m.forceSinglePass = true; return m; };
export const PAGE_BG = COLOR.page; export { PIC };

/** lets the page breathe */ export const rest = () => new Promise<void>((f) => setTimeout(f));
let source: Promise<{ wall: string[]; packed: string[] }> | null = null;
const loadSource = () => (source ??= fetch('/engine/agave-f4e568a.txt').then((r) => r.text()).then((t) => {
  const [head, body] = [t.slice(0, t.indexOf('\n---\n')), t.slice(t.indexOf('\n---\n') + 5)]; void head;
  const wall = body.split('\n'), flat = wall.map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join(' '), packed: string[] = [];
  for (let i = 0; i + PCOLS <= flat.length; i += PCOLS) packed.push(flat.slice(i, i + PCOLS)); return { wall, packed };
}));

export class Engine {
  U = makeUniforms(); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  canvas!: HTMLCanvasElement; r!: THREE.WebGPURenderer; w = 1; h = 1; dpr = 1; backend = '';
  dyn = new Uint8Array(DCOLS * DROWS * 4); dynTex!: THREE.DataTexture; dynDirty = true;
  names = new Uint8Array(COLS_N * ROWS_N * 4); nameTex!: THREE.DataTexture; nameDirty = true;
  slab!: ReturnType<typeof instances>; shad!: ReturnType<typeof instances>; nS = 0; nH = 0;
  farScene = new THREE.Scene(); farRT!: THREE.RenderTarget; farQuad!: THREE.Mesh; backQuad!: THREE.Mesh; far!: { slab: ReturnType<typeof instances>; shad: ReturnType<typeof instances>; sm: THREE.Mesh; hm: THREE.Mesh; nS: number; nH: number }; useFar = false; private toFar = false;
  slabMesh!: THREE.Mesh; shadMesh!: THREE.Mesh; stripMesh?: THREE.Mesh; tex!: Record<string, THREE.Texture>;
  current: Scene | null = null; private raf = 0; private last = 0; clock = 0; frozen: number | null = null; visible = true; packedRows = 1; wallRows = 1; wallLen!: Uint8Array;
  pic!: HTMLCanvasElement; private picTex!: THREE.CanvasTexture; private bgNow: readonly number[] = PAGE_BG;
  frameMs = 8; maxDpr = 2; weak = false; private slowFor = 0; onFirstFrame?: () => void;

  /** things modeled in Blender */ parts = new Parts(this);
  /** draws one part from Blender. False while its file isn’t here yet */
  part(name: string, q: Part) { return this.parts.put(name, q, this.toFar); }

  static async create(canvas: HTMLCanvasElement, opt: { webgl?: boolean; weak?: boolean; /** don’t wait for the shaders, see ready */ soon?: boolean } = {}) {
    const e = new Engine(); e.canvas = canvas; e.weak = !!opt.weak; e.maxDpr = opt.weak ? 1.5 : 2;
    THREE.ColorManagement.enabled = false;
    e.r = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: false, forceWebGL: !!opt.webgl, powerPreference: 'high-performance' });
    e.r.outputColorSpace = THREE.LinearSRGBColorSpace; e.r.toneMapping = THREE.NoToneMapping; e.r.setClearColor(new THREE.Color(...PAGE_BG), 1);
    // the files and the graphics card start at the same time
    const sheet = (u: string) => fetch(u).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    const [src, img, wideImg] = await Promise.all([loadSource(), sheet('/engine/glyphs.png'), sheet('/engine/wide-3.png'), e.r.init()]), lid = e.parts; await rest(); e.backend = (e.r.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    const bytes = (rows: string[], cols: number) => { const d = new Uint8Array(cols * rows.length).fill(32); rows.forEach((l, y) => { for (let x = 0; x < Math.min(cols, l.length); x++) d[y * cols + x] = l.charCodeAt(x); }); const t = new THREE.DataTexture(d, cols, rows.length, THREE.RedFormat, THREE.UnsignedByteType); t.needsUpdate = true; return t; };
    e.packedRows = src.packed.length; e.wallRows = src.wall.length; e.wallLen = new Uint8Array(src.wall.map((l) => l.length));
    const atlas = new THREE.Texture(img as unknown as HTMLImageElement); Object.assign(atlas, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    e.dynTex = new THREE.DataTexture(e.dyn, DCOLS, DROWS, THREE.RGBAFormat, THREE.UnsignedByteType); e.dynTex.needsUpdate = true;
    const wide = new THREE.Texture(wideImg as unknown as HTMLImageElement); Object.assign(wide, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true }); e.nameTex = new THREE.DataTexture(e.names, COLS_N, ROWS_N, THREE.RGBAFormat, THREE.UnsignedByteType); e.nameTex.needsUpdate = true; e.fixed();
    // one sheet for pictures. It only gets its real size when something draws on it. Without a context the browser has nothing to upload and warns
    e.pic = document.createElement('canvas'); e.pic.width = e.pic.height = 4; e.pic.getContext('2d'); e.picTex = new THREE.CanvasTexture(e.pic); Object.assign(e.picTex, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); e.picTex.colorSpace = THREE.NoColorSpace;
    e.tex = { pic: e.picTex, atlas, wide, names: e.nameTex, wall: bytes(src.wall, WCOLS), packed: bytes(src.packed, PCOLS), dyn: e.dynTex };
    await lid.load('core').catch((x) => console.warn(x));
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number, sc = e.scene) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = order; sc.add(x); return x; };
    const sg = plateBox(opt.weak ? 3 : 5); e.slab = instances(sg, ['i0', 'i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7'], 1400); e.slabMesh = mesh(sg, slabMaterial(e.U, e.tex, e.packedRows, e.wallRows), 0);
    const hg = quadGeo(true); e.shad = instances(hg, ['h0', 'h1'], 260); e.shadMesh = mesh(hg, once(shadowMaterial(e.U)), 1);
    const fg = plateBox(opt.weak ? 3 : 5), fh = quadGeo(true), fs = instances(fg, ['i0', 'i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7'], 60), fd = instances(fh, ['h0', 'h1'], 8);
    e.far = { slab: fs, shad: fd, sm: mesh(fg, e.slabMesh.material as THREE.Material, 0, e.farScene), hm: mesh(fh, e.shadMesh.material as THREE.Material, 1, e.farScene), nS: 0, nH: 0 };
    e.farRT = new THREE.RenderTarget(4, 4, { depthBuffer: true, samples: 4 }); e.farRT.texture.colorSpace = THREE.NoColorSpace; const qg = quadGeo(true); qg.instanceCount = 1; qg.scale(1, 1, 1); e.farQuad = mesh(qg, farMaterial(e.U, e.farRT.texture), -1); e.farQuad.visible = false; const bg = quadGeo(true); bg.instanceCount = 1; e.backQuad = mesh(bg, backMaterial(e.U), -2); e.backQuad.visible = false;
    await rest(); e.ready = e.compile().catch(() => {}); if (!opt.soon) await e.ready; return e;
  }
  /** resolves when every shader is built */ ready!: Promise<void>;
  /** builds the shaders in the background, so the first picture holds up nothing. The far ones wait for the near ones: the same big shader twice at once takes longer */
  private async compile() {
    this.farQuad.visible = this.backQuad.visible = true; this.parts.seen(); await this.r.compileAsync(this.scene, this.cam); await rest(); this.r.setRenderTarget(this.farRT); const far = this.r.compileAsync(this.farScene, this.cam); this.r.setRenderTarget(null); await far;
  }
  /** one picture with a bit of everything, before the canvas is on the page: the graphics card touches every shader, texture and buffer now, not in the middle of a movement */
  async warm() {
    const bit = () => { this.push({ p: [0, 0, 0], h: [1, 1, 1], mode: 1 }); this.shadow(0, 0, 1, 1, 0, 0.3, 1); this.part('lid', { p: [0, 1, 0] }); }; this.clear(); this.shot({ t: [0, 0, 0], az: 0.4, el: 0.4, ppu: 90, cx: 0.5, cy: 0.5 }); bit(); this.distant(4, bit); if (this.stripMesh) this.stripMesh.visible = true; this.render(); this.warmed = true;
    const { device, gl } = this.r.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }, late = new Promise<void>((f) => setTimeout(f, 1500)); if (device) await Promise.race([device.queue.onSubmittedWorkDone(), late]); else if (gl) { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; s && i < 150 && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await new Promise((f) => setTimeout(f, 8)); }
  }
  warmed = false;
  /** things pushed inside fn stand far back and are drawn softly out of focus */
  distant(blur: number, fn: () => void) { this.useFar = blur > 0.05; this.U.farBlur.value = blur; this.toFar = this.useFar; fn(); this.toFar = false; }

  // ---- drawing helpers used by the scenes
  push(s: Slab) {
    const F = this.toFar; if (F ? this.far.nS >= 60 : this.nS >= 1400) return; const d = F ? this.far.slab.data : this.slab.data, o = (F ? this.far.nS++ : this.nS++) * 32;
    d[o] = s.p[0]; d[o + 1] = s.p[1]; d[o + 2] = s.p[2]; d[o + 3] = s.yaw ?? 0; d[o + 4] = s.h[0]; d[o + 5] = s.h[1]; d[o + 6] = s.h[2]; d[o + 7] = Math.min(s.bevel ?? 0.008, s.h[0], s.h[1], s.h[2]);
    d[o + 8] = s.tilt ?? 0; d[o + 9] = s.roll ?? 0; d[o + 10] = s.mode ?? 0; d[o + 11] = s.relief ?? 1; d[o + 12] = s.row ?? 0; d[o + 13] = s.x0 ?? 0; d[o + 14] = s.cw ?? 0.05; d[o + 15] = s.rows ?? 1;
    d[o + 16] = s.white ?? 0; d[o + 17] = s.mint ?? 0; d[o + 18] = s.fog ?? 0; d[o + 19] = s.lens ?? 0; d[o + 20] = s.label ?? -1; d[o + 21] = s.over ?? -1; d[o + 22] = s.gain ?? 1; d[o + 23] = s.s ?? 1;
    const c = s.tint; d[o + 24] = c ? c[0] : -1; d[o + 25] = c ? c[1] : 0; d[o + 26] = c ? c[2] : 0; d[o + 27] = s.taper ?? 1; d[o + 28] = s.r ?? 0; d[o + 29] = s.kind ?? 0; d[o + 30] = s.dull ?? 0; d[o + 31] = s.flat ?? 0; if (s.uv) { d[o + 12] = s.uv[0]; d[o + 13] = s.uv[1]; d[o + 14] = s.uv[2]; d[o + 15] = s.uv[3]; }
  }
  /** draw on the picture sheet (PIC by PIC). Slabs with mode 5 or 6 show a part of it. Call it only when the picture really changed */
  picture(fn: (g: CanvasRenderingContext2D) => void) { if (this.pic.width !== PIC) { this.pic.width = this.pic.height = PIC; this.picTex.dispose(); } fn(this.pic.getContext('2d')!); this.picTex.needsUpdate = true; }
  private paper(c: readonly number[]) { if (c === this.bgNow) return; this.bgNow = c; this.r.setClearColor(new THREE.Color(c[0], c[1], c[2]), 1); (this.U.page.value as THREE.Color).setRGB(c[0], c[1], c[2]); /* app windows are a dark room with lamps */ this.U.night.value = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1 < 0.3 ? 1 : 0; }
  shadow(x: number, z: number, hx: number, hz: number, yaw: number, blur: number, k: number, y = 0.002) {
    const F = this.toFar; if ((F ? this.far.nH >= 8 : this.nH >= 260) || k <= 0.003) return; const d = F ? this.far.shad.data : this.shad.data, o = (F ? this.far.nH++ : this.nH++) * 8; d[o] = x; d[o + 1] = z; d[o + 2] = hx; d[o + 3] = hz; d[o + 4] = yaw; d[o + 5] = blur; d[o + 6] = k; d[o + 7] = y;
  }
  /** writes one line into the live text sheet. cut: how deep each letter is engraved, light: 0 metal, .5 white, 1 mint */
  text(row: number, str: string, light = 0, cut: number | ((i: number) => number) = 1, strike = false) {
    const o = row * DCOLS * 4, chars = [...str], d = this.dyn;
    for (let i = 0; i < DCOLS; i++) { const c = chars[i], p = o + i * 4, a = c ? (EXTRA[c] ?? (c === '’' ? 39 : c.charCodeAt(0) < 127 ? c.charCodeAt(0) : 63)) : 32, g = c ? Math.round((typeof cut === 'number' ? cut : cut(i)) * 255) : 0, b = Math.round(light * 255), s = strike && i < chars.length ? 255 : 0;
      if (d[p] !== a || d[p + 1] !== g || d[p + 2] !== b || d[p + 3] !== s) { d[p] = a; d[p + 1] = g; d[p + 2] = b; d[p + 3] = s; this.dynDirty = true; } }
  }
  /** a name in wide letters for a plate of mode 7. wide: length of the plate, em: size of the letters, x0: where the first one starts. A trailing █ is the cursor */
  name(row: number, str: string, light: number, cut: number | ((i: number) => number), o: { wide: number; em: number; x0?: number; center?: boolean; track?: number; /** write it more than once, each time with its middle here. For a band that goes around */ at?: number[]; /** where the middle of every single letter stands. For the edge of a board */ each?: number[] }) {
    if (o.each) { this.many(row, str, light, cut, o, [...str].map((c, i) => o.each![i] - (Engine.nameWidth(c, 0) * o.em) / 2), 1); return; }
    if (o.at) { const n = o.at.length, w = Engine.nameWidth(str, o.track) * o.em, rows = o.at.map((c) => c - w / 2), L = [...str].length; this.many(row, str.repeat(n), light, typeof cut === 'number' ? cut : (i) => cut(i % L), o, rows, L); return; }
    this.many(row, str, light, cut, o, [o.center ? (o.wide - Engine.nameWidth(str, o.track) * o.em) / 2 : o.x0 ?? 0], [...str].length || 1);
  }
  private many(row: number, str: string, light: number, cut: number | ((i: number) => number), o: { wide: number; em: number; track?: number }, starts: number[], per1: number) {
    this.said[row] = str.replace('█', '').trim(); const d = this.names, base = row * COLS_N * 4, line = new Uint8Array(COLS_N * 4), L = [...str], cell = (o.em * WIDE.cell) / WIDE.em, per = o.wide / COLS_N, tr = o.track ?? 0.012, at: [number, number, number, number, number][] = []; let x = starts[0];
    L.forEach((ch, i) => { if (i % per1 === 0) x = starts[i / per1]; const g = ch === '█' ? WIDE.chars.length : WIDE.chars.indexOf(ch.toLowerCase()), k = INK[g < 0 ? 0 : g], adv = k[0] * o.em; if (g >= 0 && ch !== ' ') at.push([x + k[1] * o.em, x + k[2] * o.em, Math.round((x + adv / 2 - cell / 2) / per) * per, g + 1, i]); x += adv + tr * o.em; });
    at.forEach(([a, b, from, g, i], q) => { const l = q ? (at[q - 1][1] + a) / 2 : a - o.em * 0.12, r = q < at.length - 1 ? (b + at[q + 1][0]) / 2 : b + o.em * 0.12, v = Math.round((typeof cut === 'number' ? cut : cut(i)) * 255); for (let c = Math.max(0, Math.round(l / per)), e = Math.min(COLS_N, Math.round(r / per)); c < e; c++) { const off = c - Math.round(from / per); if (off < 0 || off > 255) continue; const p = c * 4; line[p] = g; line[p + 1] = v; line[p + 2] = Math.round(light * 255); line[p + 3] = Math.floor(off); } });
    for (let i = 0; i < line.length; i++) if (d[base + i] !== line[i]) { d.set(line, base); this.nameDirty = true; break; }
  }
  /** words that never change: the names of the five parts, on the edge of a plate that slides out */ private fixed() { ['proof', 'apps', 'rules', 'runtime', 'ledger'].forEach((g, i) => this.name(10 + i, g, 0.5, 1, { wide: 4.6, em: 0.19, x0: 0.26 })); }
  private said: string[] = []; /** is there a name in this row, or only the cursor */ named(row: number) { return !!this.said[row]; }
  /** how long a name is, in sizes of its letters */ static nameWidth = nameWidth;
  light(row: number, i: number, v: number) { const p = (row * DCOLS + i) * 4 + 2, b = Math.round(v * 255); if (this.dyn[p] !== b) { this.dyn[p] = b; this.dynDirty = true; } }

  shot(s: Shot) {
    const dist = this.h / (2 * TAN * s.ppu), [x, y, z] = s.t, ce = Math.cos(s.el);
    this.cam.position.set(x + Math.sin(s.az) * ce * dist, y + Math.sin(s.el) * dist, z + Math.cos(s.az) * ce * dist); this.cam.lookAt(x, y, z);
    this.cam.aspect = this.w / this.h; this.cam.near = Math.max(0.05, dist * 0.02); this.cam.far = dist * 8 + 120; this.cam.setViewOffset(this.w, this.h, (0.5 - s.cx) * this.w, (0.5 - s.cy) * this.h, this.w, this.h); this.cam.updateMatrixWorld(); this.U.focus.value = dist;
  }
  private v = new THREE.Vector3();
  project(x: number, y: number, z: number): [number, number, number] { this.v.set(x, y, z).project(this.cam); return [(this.v.x * 0.5 + 0.5) * this.w, (0.5 - this.v.y * 0.5) * this.h, this.v.z]; }

  // ---- running
  setScene(s: Scene | null) { this.wanted = s; if (s?.steady) this.current = null; /* the last picture stands until the story is ready */ if (s?.prepare) void s.prepare(this).then(() => { if (this.wanted === s) this.show(s); }); else this.show(s); }
  private wanted: Scene | null = null;
  /** the scene has everything it needs: from now on it is drawn */
  show(s: Scene | null, least = 0) { this.wanted = this.current = s; this.last = 0; this.hold = s?.steady ? { least, sum: 0, good: 0, bad: 0, was: 0 } : null; if (s) this.start(); }
  /** a story stands still at its first picture until two frames in a row came on time */
  private hold: { least: number; sum: number; good: number; bad: number; was: number } | null = null;
  private holding(ms: number) {
    const q = this.hold; if (!q) return false; if (ms) { q.sum += ms; const ok = ms < 25 || Math.abs(ms - q.was) < 3; q.good = ok ? q.good + 1 : 0; if (ms > (halved() ? 45 : 25) && ++q.bad > 3 && this.dpr > 1) { q.bad = 0; this.lower(); } q.was = ms; }
    if ((q.good < 2 || q.sum < q.least) && q.sum < 500) return true; this.hold = null; return false;
  }
  resize(w: number, h: number) {
    w = Math.min(w, 4096); h = Math.min(h, 2600); // a graphics card has a largest picture size
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); /* on an ordinary screen a thin edge is smaller than a pixel and breaks into dashes: draw finer, the browser scales it down */ const d = Math.min(this.maxDpr, Math.max(2, window.devicePixelRatio || 1), Math.sqrt(5.6e6 / (w * h)));
    if (w === this.w && h === this.h && Math.abs(d - this.dpr) < 0.01) return; this.w = w; this.h = h; this.dpr = d; this.U.dpr.value = d; this.r.setPixelRatio(d); this.r.setSize(w, h, false); this.farRT.setSize(Math.ceil((w * d) / 2), Math.ceil((h * d) / 2)); this.U.farSize.value.set(w, h);
  }
  start() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick); if (!this.visible || document.hidden || !this.current || this.frozen !== null) { this.last = 0; return; }
    if (this.current.steady) (window as { __opening?: number }).__opening = now + 300; // until then a story is playing: clocks and counters on the page can wait
    const ms = this.last ? now - this.last : 0; this.last = now; if (this.holding(ms)) { this.draw(0); return; }
    // after a hiccup the movement goes on from where it was, it never jumps
    const dt = Math.min(ms, Math.max(34, this.frameMs * 1.6), 100) / 1000; if (ms) { this.frameMs += (Math.min(100, ms) - this.frameMs) * 0.05; this.adapt(dt); } this.clock += dt; this.draw(dt);
  };
  private lower() { this.maxDpr = Math.max(1, Math.min(this.maxDpr, this.dpr) - 0.25); const { w, h } = this; this.w = 0; this.resize(w, h); }
  private adapt(dt: number) { if (this.frameMs > (halved() ? 42 : 21)) this.slowFor += dt; else this.slowFor = Math.max(0, this.slowFor - dt * 2); if (this.slowFor > 0.8 && this.maxDpr > 1) { this.slowFor = 0; this.lower(); } }
  draw(dt: number) {
    if (!this.current) return; this.clear(); this.U.time.value = this.clock; this.paper(this.current.bg ?? PAGE_BG); this.current.update(this, this.clock, dt); this.render(); if (this.onFirstFrame) { const f = this.onFirstFrame; this.onFirstFrame = undefined; f(); }
  }
  private clear() { this.nS = this.nH = this.far.nS = this.far.nH = 0; this.parts.clear(); this.useFar = false; (this.U.pool.value as THREE.Vector4).w = (this.U.moon.value as THREE.Vector4).w = 0; if (this.stripMesh) this.stripMesh.visible = false; }
  private render() {
    (this.slabMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.nS; (this.shadMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.nH; this.slabMesh.visible = this.nS > 0; this.shadMesh.visible = this.nH > 0; this.slab.buf.needsUpdate = true; this.shad.buf.needsUpdate = true;
    if (this.nameDirty) { this.nameTex.needsUpdate = true; this.nameDirty = false; }
    if (this.dynDirty) { this.dynTex.needsUpdate = true; this.dynDirty = false; }
    this.farQuad.visible = this.useFar; this.backQuad.visible = !this.useFar && (this.U.pool.value as THREE.Vector4).w > 0.002; this.parts.flush();
    if (this.useFar) { const f = this.far; (f.sm.geometry as THREE.InstancedBufferGeometry).instanceCount = f.nS; (f.hm.geometry as THREE.InstancedBufferGeometry).instanceCount = f.nH; f.slab.buf.needsUpdate = f.shad.buf.needsUpdate = true; const dp = this.U.dpr.value; this.U.dpr.value = dp / 2; this.r.setRenderTarget(this.farRT); /* empty places stay see-through, so the moon can stand behind */ this.r.setClearColor(EMPTY, 0); this.r.render(this.farScene, this.cam); this.r.setClearColor(new THREE.Color(this.bgNow[0], this.bgNow[1], this.bgNow[2]), 1); this.r.setRenderTarget(null); this.U.dpr.value = dp; }
    this.r.render(this.scene, this.cam);
  }
  /** draws one exact moment, for stills and recordings */
  seek(t: number) { this.frozen = t; const from = this.clock > t ? 0 : this.clock; this.clock = from; if (t - from > 1 / 30) for (let x = from; x < t; x += 1 / 30) { this.clock = x; this.clear(); this.current?.update(this, x, 1 / 30); } this.clock = t; this.draw(1 / 60); }
  setStrips(m: THREE.Mesh | undefined) { if (this.stripMesh) { this.scene.remove(this.stripMesh); this.stripMesh.geometry.dispose(); } this.stripMesh = m; if (m) this.scene.add(m); }
  /** room for strips of code, 16 numbers each. Write them, then call filled(). They show in every picture where the scene makes stripMesh visible */
  strips(count: number) {
    const g = quadGeo(false), a = instances(g, ['s0', 's1', 's2', 's3'], count, false);
    const m = new THREE.Mesh(g, (this.stripMat ??= once(stripMaterial(this.U, this.tex)))); m.frustumCulled = false; m.renderOrder = 2; this.setStrips(m); return a.data;
  }
  filled(m: THREE.Mesh, count: number) { const g = m.geometry as THREE.InstancedBufferGeometry; g.instanceCount = count; (g.getAttribute('s0') as THREE.InterleavedBufferAttribute).data.needsUpdate = true; }
  private stripMat?: THREE.Material;
  /** builds the shader of the strips */ async stripsReady() { if (!this.stripMesh) return; this.stripMesh.visible = true; await this.r.compileAsync(this.stripMesh, this.cam, this.scene).catch(() => {}); }
}
