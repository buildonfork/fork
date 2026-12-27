// @ts-nocheck
// One shader language (TSL) that runs on WebGPU and falls back to WebGL 2.
// Everything is drawn in display colour, so the canvas matches the page colour exactly.
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, frontFacing, attribute, texture, textureLoad, uniform, varying, vec2, vec3, vec4, ivec2, float, int, mix, smoothstep, step, clamp, fract, floor, mod, abs, max, min, sin, cos, exp, exp2, log2, pow, dot, normalize, reflect, length, fwidth, select, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, positionGeometry, normalGeometry, screenCoordinate, screenSize, screenUV } from 'three/tsl';

import { COLOR } from './palette'; import { BLACK, C, COLS_N, TITAN, dull, engraved, room, shine, toLight, toScreen } from './studio';
export const PCOLS = 144, WCOLS = 128, DCOLS = 64, DROWS = 280;
const PAGE = C.page, INK = C.ink, MOON = C.moon, CUT = C.cut;
/** halftone: dots that grow with v, like in the shadow of the logo. p in dots, px: how many dots one pixel covers. Too small to draw: an even grey */
const dots = (p, v, px) => { const q = fract(p.add(vec2(0, floor(p.x).mod(2).mul(0.5)))).sub(0.5), r = v.sqrt().mul(0.62), w = px.mul(0.75).add(0.02); return mix(smoothstep(r.add(w), r.sub(w), length(q)), v, smoothstep(0.24, 0.44, px)); };

export function makeUniforms() {
  return {
    time: uniform(0), dpr: uniform(1), light: uniform(0), page: uniform(new THREE.Color(...COLOR.page)),
    lens: uniform(new THREE.Vector4(0, 0, 0, 0)), lensO: uniform(new THREE.Vector2()), maskX: uniform(new THREE.Vector4(-3, -2, 9, 10)), maskY: uniform(new THREE.Vector4(-3, -2, 9, 10)),
    focus: uniform(10), blur: uniform(0.0), fog: uniform(0.03), coreYaw: uniform(0), farBlur: uniform(0), farSize: uniform(new THREE.Vector2(1, 1)), cw: uniform(0.0319), night: uniform(1), glow: uniform(1), /** the light on the floor behind things: middle x, y, size, strength. In parts of the picture */ pool: uniform(new THREE.Vector4(0.7, 0.6, 0.5, 0)), /** the moon behind things: middle x, y (parts of the picture), radius (parts of its height), strength */ moon: uniform(new THREE.Vector4(0.8, 0.3, 0.17, 0)),
  };
}

/** distance value of a glyph; fx, fy are 0..1 inside one character cell */
const sdf = (atlas, g, fx, fy, lod) => texture(atlas, vec2(mod(g, 16).mul(64).add(32).add(fx.sub(0.5).mul(40)), floor(g.div(16)).mul(96).add(fy.mul(96))).div(vec2(1024, 672))).level(lod).r;
const glyph = (code) => max(floor(code.mul(255).add(0.5)).sub(32), 0);

export function stripMaterial(U, tex) {
  const m = new THREE.NodeMaterial();
  const s0 = attribute('s0', 'vec4'), s1 = attribute('s1', 'vec4'), s2 = attribute('s2', 'vec4'), s3 = attribute('s3', 'vec4');
  const q = positionGeometry.xy;
  const raw = clamp(U.time.sub(s3.x).div(s3.y), 0, 1);
  const a = smoothstep(0, 0.62, raw), b = smoothstep(0.42, 1, raw);           // straighten, then press
  const ch = 0.0768, cwc = ch / 2.4;
  const w = mix(s2.z.mul(cwc), U.cw.mul(PCOLS), a), h = mix(float(ch), U.cw.mul(2.4), a);
  const xC = vec3(cos(s0.w), 0, sin(s0.w).negate()), yC = vec3(0, 1, 0);
  const xK = vec3(cos(U.coreYaw), 0, sin(U.coreYaw).negate()), zK = vec3(sin(U.coreYaw), 0, cos(U.coreYaw));
  const yK = mix(zK.negate(), vec3(0, 1, 0), s1.w);
  const X = normalize(mix(xC, xK, a)), Y = normalize(mix(yC, yK, a).add(vec3(0, 0.0001, 0)));
  const loose = vec3(s1.x.add(s3.z.sub(0.5).mul(5)), s1.y.mul(2.6).add(0.4), s1.z.add(s3.z.sub(0.5).mul(2.4)));
  const P0 = mix(s0.xyz, loose, a), P1 = mix(P0, s1.xyz, b);
  const drift = vec3(0, 0, 0);
  const pos = P1.add(drift).add(X.mul(q.x.sub(mix(float(0), float(0.5), a)).mul(w))).add(Y.mul(q.y.sub(0.5).mul(h)));
  const alive = step(raw, 0.999).mul(max(step(raw, 0.42), s3.w));
  const view = cameraViewMatrix.mul(vec4(pos, 1));
  m.vertexNode = select(alive.greaterThan(0.5), cameraProjectionMatrix.mul(view), vec4(2, 2, 2, 1));
  const vq = varying(q), vD = varying(view.z.negate()), vR = varying(vec4(s2.x, s2.y, s2.z, a)), vB = varying(b);
  m.fragmentNode = Fn(() => {
    const ry = vq.y.oneMinus();
    const cxW = vq.x.mul(vR.z), cxP = vq.x.mul(PCOLS);
    const cx = select(vR.w.lessThan(0.5), cxW, cxP).toVar();
    const code = select(vR.w.lessThan(0.5), textureLoad(tex.wall, ivec2(int(min(floor(cxW), WCOLS - 1)), int(vR.x.add(0.5)))).r, textureLoad(tex.packed, ivec2(int(min(floor(cxP), PCOLS - 1)), int(vR.y.add(0.5)))).r);
    const g = glyph(code);
    const tpp = max(fwidth(ry).mul(96), 0.01).toVar();
    const coc = abs(vD.sub(U.focus)).div(vD).mul(U.blur).mul(U.dpr).toVar();   // blur in pixels, from distance
    const spread = clamp(tpp.mul(coc.add(0.72)).div(16), 0.02, 0.44);
    const lod = clamp(log2(tpp.mul(coc.mul(0.5).add(1))), 0, 3);
    const d = sdf(tex.atlas, g, fract(cx), ry, lod);
    const press = smoothstep(0.55, 1, vB).toVar();
    const sharp = smoothstep(float(0.5).sub(spread).sub(press.mul(0.45)), float(0.5).add(spread).sub(press.mul(0.3)), d);
    const line = smoothstep(0.12, 0.3, ry).mul(smoothstep(0.86, 0.68, ry)).mul(step(0.5, g)).mul(mix(float(0.5), float(0.8), vR.w));
    const cov = max(mix(sharp, line, smoothstep(13, 25, tpp)), press.mul(press)).toVar();
    const near = smoothstep(0.5, 1.4, vD);
    const fog = exp(vD.mul(U.fog).negate());
    const sx = screenCoordinate.x.div(U.dpr), sy = screenCoordinate.y.div(U.dpr);
    const mask = smoothstep(U.maskX.x, U.maskX.y, sx).mul(smoothstep(U.maskY.x, U.maskY.y, sy));
    const al = cov.mul(mix(fog, 1, vR.w)).mul(near).mul(mask);
    return vec4(mix(PAGE, mix(C.cream, C.paper, press), al), 1);
  })();
  Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

/** a photo studio is never one flat color: a lighter floor in front, a quiet shade behind. It ends before the edges, so the page goes on without a line */
const studioBack = (U) => { const p = screenUV, e = smoothstep(0, 0.2, p.x).mul(smoothstep(1.0, 0.9, p.x)).mul(smoothstep(0, 0.16, p.y)).mul(smoothstep(1, 0.86, p.y)), d = p.sub(U.pool.xy).div(U.pool.z), lit = exp(dot(d.mul(vec2(1, 2.1)).sub(vec2(-0.5, 0.55)), d.mul(vec2(1, 2.1)).sub(vec2(-0.5, 0.55))).mul(-1.7)), shade = exp(dot(d.mul(vec2(0.8, 1.5)).sub(vec2(0.25, -0.62)), d.mul(vec2(0.8, 1.5)).sub(vec2(0.25, -0.62))).mul(-1.5)); const n = fract(sin(dot(floor(screenCoordinate.xy), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(0.012); return vec3(0.115, 0.112, 0.103).mul(lit).sub(vec3(0.03, 0.03, 0.029).mul(shade)).add(n).mul(e).mul(U.pool.w); };
/** one quiet paper moon. Its lower part sinks into the haze */
const moonAt = (U) => { const asp = screenSize.x.div(screenSize.y), d = screenUV.sub(U.moon.xy).mul(vec2(asp, 1)).div(U.moon.z), r = length(d), n = fract(sin(dot(floor(screenCoordinate.xy.div(U.dpr)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5), w = fwidth(d.y), disc = smoothstep(float(1).add(w), float(1).sub(w), r), haze = exp(max(r.sub(1), 0).mul(-2.6)).mul(0.05).mul(smoothstep(2.6, 1, r)); return MOON.sub(PAGE).mul(disc.mul(n.mul(0.05).add(0.93)).mul(smoothstep(1.15, -0.35, d.y).mul(0.75).add(0.25)).add(haze.mul(disc.oneMinus()))).mul(U.moon.w); };
export function backMaterial(U) { const m = new THREE.NodeMaterial(); m.vertexNode = vec4(positionGeometry.xy.mul(2), 0.5, 1); m.fragmentNode = Fn(() => vec4(U.page.add(studioBack(U)).add(moonAt(U)), 1))(); Object.assign(m, { depthTest: false, depthWrite: false }); return m; }
export function farMaterial(U, map) {
  const m = new THREE.NodeMaterial(); m.vertexNode = vec4(positionGeometry.xy.mul(2), 0.5, 1);
  m.fragmentNode = Fn(() => { const o = vec4(0).toVar(), r = U.farBlur, px = vec2(1).div(U.farSize); const h = fract(sin(dot(floor(screenCoordinate.xy), vec2(12.9898, 78.233))).mul(43758.5453)).mul(6.2832), hc = cos(h).toVar(), hs = sin(h).toVar(); let sum = 0; for (let i = 0; i < 36; i++) { const a = i * 2.39996, q = Math.sqrt((i + 0.5) / 36), w = Math.exp(-2.4 * q * q), /* strong in the middle, weak outside: like a good lens, without a hard outline */ x = Math.cos(a) * q, y = Math.sin(a) * q; o.addAssign(texture(map, screenUV.add(vec2(hc.mul(x).sub(hs.mul(y)), hs.mul(x).add(hc.mul(y))).mul(px).mul(r))).mul(w)); sum += w; } const q = o.div(sum), gone = q.a.oneMinus(); return vec4(q.rgb.add(U.page.mul(gone)).add(studioBack(U).mul(gone.mul(0.8).add(0.2))).add(moonAt(U).mul(gone)), 1); })();
  Object.assign(m, { depthTest: false, depthWrite: false }); return m;
}

export function shadowMaterial(U) {
  const m = new THREE.NodeMaterial();
  const a = attribute('h0', 'vec4'), b = attribute('h1', 'vec4');
  const e = b.y.add(0.02), l = positionGeometry.xy.mul(vec2(a.z.add(e), a.w.add(e))).mul(2);
  const p = vec3(a.x.add(l.x.mul(cos(b.x))).add(l.y.mul(sin(b.x))), b.w, a.y.sub(l.x.mul(sin(b.x))).add(l.y.mul(cos(b.x))));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1));
  const vl = varying(l), va = varying(a), vb = varying(b);
  m.fragmentNode = Fn(() => {
    const s = (x, h) => smoothstep(vb.y.negate(), vb.y, h.sub(x)).mul(smoothstep(vb.y.negate(), vb.y, h.add(x)));
    const k = s(vl.x, va.z).mul(s(vl.y, va.w)).mul(vb.z);
    return vec4(mix(vec3(1), vec3(0.12, 0.12, 0.115), k), 1);
  })();
  Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

export function slabMaterial(U, tex, packedRows, wallRows) {
  const m = new THREE.NodeMaterial();
  const i = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => attribute('i' + n, 'vec4')), dir = attribute('dir', 'vec2');
  const rot = (v, yaw, tilt, roll) => {
    const cz = cos(roll), sz = sin(roll), cx = cos(tilt), sx = sin(tilt), cy = cos(yaw), sy = sin(yaw);
    const a = vec3(v.x.mul(cz).sub(v.y.mul(sz)), v.x.mul(sz).add(v.y.mul(cz)), v.z);
    const b = vec3(a.x, a.y.mul(cx).sub(a.z.mul(sx)), a.y.mul(sx).add(a.z.mul(cx)));
    return vec3(b.x.mul(cy).add(b.z.mul(sy)), b.y, b.z.mul(cy).sub(b.x.mul(sy)));
  };
  const bv = i[1].w, rc = mix(max(i[7].x, bv), bv, clamp(i[7].w.mul(positionGeometry.x), 0, 1)), cap = abs(normalGeometry.y), sq = i[1].xz.sub(rc).mul(positionGeometry.xz).add(dir.mul(rc.sub(cap.mul(bv)))), lp0 = vec3(sq.x, positionGeometry.y.mul(i[1].y.sub(cap.oneMinus().mul(bv))), sq.y), tp = mix(float(1), i[6].w, clamp(lp0.y.div(i[1].y).mul(0.5).add(0.5), 0, 1));   // taper: narrower at the top
  const lp = vec3(lp0.x.mul(tp), lp0.y, lp0.z.mul(tp));
  const wp = i[0].xyz.add(rot(lp, i[0].w, i[2].x, i[2].y));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1));
  const vP = varying(wp), vL = varying(lp), vN = varying(normalGeometry), v0 = varying(i[0]), v1 = varying(i[1]), v2 = varying(i[2]), v3 = varying(i[3]), v4 = varying(i[4]), v5 = varying(i[5]), v6 = varying(i[6]), v7 = varying(i[7]);
  m.fragmentNode = Fn(() => {
    const ln = normalize(vN).toVar(), S = v5.w.toVar(), mode = v2.z.toVar(), relief = v2.w.toVar();
    const isF = step(0.995, ln.z).toVar(), isT = step(0.995, ln.y).toVar(), isS = step(0.995, abs(ln.x)).toVar();
    const CW = U.cw.mul(S).mul(select(isT.greaterThan(0.5), float(1), float(0.72))).toVar(), PI_ = CW.mul(2.4);
    // --- machined code on the core layers (mode 1)
    const isCore = step(0.5, mode).mul(step(mode, 1.5)).toVar();
    const label = step(-0.5, v5.x).mul(isT).mul(step(v1.z.sub(S.mul(0.46)), vL.z)).mul(isCore).toVar();
    const over = step(-0.5, v5.y).mul(isF).mul(isCore).toVar();
    const cxC = select(isS.greaterThan(0.5), vL.z.add(v1.z).div(CW), vL.x.sub(v3.y).div(CW));
    const ryC = select(isT.greaterThan(0.5), vL.z.add(v1.z).div(PI_).add(0.0), float(0.445).sub(vL.y.div(PI_)));
    const rowC = select(isT.greaterThan(0.5), v3.x.add(floor(ryC)), v3.x.add(isS.mul(7)));
    // --- text blocks written by us or the visitor (mode 2 = front, 3 = top)
    const isDF = step(1.5, mode).mul(step(mode, 2.5)).mul(isF).toVar(), isDT = step(2.5, mode).mul(step(mode, 3.5)).mul(isT).toVar();
    const lcw = select(over.greaterThan(0.5), CW, v3.z).toVar();
    const cxD = select(over.greaterThan(0.5), vL.x.sub(v3.y), vL.x.add(v1.x).sub(v3.y)).div(lcw);
    const ryD = select(over.greaterThan(0.5), float(0.445).sub(vL.y.div(PI_)), select(isDT.greaterThan(0.5), select(v3.w.lessThan(1.5), float(0.48).add(vL.z.div(lcw.mul(2.4))), vL.z.add(v1.z).sub(v3.y).div(lcw.mul(2.4))), select(v3.w.lessThan(1.5), float(0.445).sub(vL.y.div(lcw.mul(2.4))), v1.y.sub(vL.y).sub(v3.y).div(lcw.mul(2.4)))));
    const rowD = select(over.greaterThan(0.5), v5.y, v3.x.add(floor(ryD)));
    const useD = max(max(isDF, isDT), over).toVar();
    const nR = select(over.greaterThan(0.5), 1, v3.w);
    const inD = step(0, cxD).mul(step(cxD, DCOLS - 0.01)).mul(step(0, ryD)).mul(step(ryD, nR.sub(0.001))).toVar();
    const inC = isCore.mul(max(max(isF, isT), isS)).mul(step(0, cxC)).toVar();
    const dyn = textureLoad(tex.dyn, ivec2(int(clamp(cxD, 0, DCOLS - 1)), int(clamp(rowD.add(0.5), 0, DROWS - 1)))).toVar();
    const pk = textureLoad(tex.packed, ivec2(int(mod(cxC, PCOLS)), int(mod(rowC.add(0.5).add(floor(cxC.div(PCOLS)).mul(311)), packedRows)))).r;
    const cx = select(useD.greaterThan(0.5), cxD, cxC), ry = select(useD.greaterThan(0.5), ryD, ryC);
    const g = glyph(select(useD.greaterThan(0.5), dyn.r, pk)).toVar();
    const tpp = clamp(max(fwidth(ry).mul(96), fwidth(cx).mul(40)), 0.01, 400).toVar();
    const lod = clamp(log2(tpp), 0, 3), fx = fract(cx), fy = fract(ry), e = clamp(tpp.div(96), 0.012, 0.06).toVar();
    const d0 = sdf(tex.atlas, g, fx, fy, lod).toVar(), dx = sdf(tex.atlas, g, fx.add(e.mul(2.4)), fy, lod), dy = sdf(tex.atlas, g, fx, fy.add(e), lod);
    const on = mix(inC, inD, useD).toVar();
    const cut = select(useD.greaterThan(0.5), dyn.g, float(1)).toVar();             // 0 closed, 1 fully cut
    const th = mix(float(0.86), float(0.5), cut), ww = clamp(tpp.div(16).mul(0.72), 0.025, 0.5);
    const crisp = smoothstep(th.sub(ww), th.add(ww), d0).mul(step(0.001, cut));
    const flat = step(0.5, g).mul(smoothstep(0.14, 0.3, fy)).mul(smoothstep(0.84, 0.7, fy)).mul(mix(float(0.03).mul(isT), float(0.4), useD)).mul(cut);
    const far = smoothstep(9, 20, tpp).toVar();
    const cov = mix(crisp, flat, far).mul(on).mul(relief).toVar();
    // --- groove walls
    const edge = smoothstep(0.0, 0.16, float(0.16).sub(abs(d0.sub(th.add(0.02))))).mul(on).mul(far.oneMinus()).mul(cut).mul(relief).mul(smoothstep(5, 1.2, tpp));
    const gr = vec2(dx.sub(d0), dy.sub(d0)).div(e).mul(edge).mul(0.3);
    const Ty = select(isT.greaterThan(0.5), vec3(0, 0, 1), vec3(0, -1, 0)), Tx = select(isS.greaterThan(0.5), vec3(0, 0, 1), vec3(1, 0, 0));
    const nl = normalize(ln.add(Tx.mul(gr.x)).add(Ty.mul(gr.y)));
    const lean = v1.x.mul(abs(nl.x)).add(v1.z.mul(abs(nl.z))).mul(v6.w.oneMinus()).div(v1.y.mul(2));
    const N = normalize(rot(vec3(nl.x, nl.y.add(lean), nl.z), v0.w, v2.x, v2.y)).toVar(), V = normalize(cameraPosition.sub(vP)).toVar();
    // --- the studio light, see studio.ts
    const la = U.light, isB = max(abs(ln.y), length(ln.xz)).oneMinus().mul(4).clamp(0, 1).toVar(), night = U.night;
    const thin = smoothstep(0.03, 0.012, v1.y), rimY = v1.y.sub(abs(vL.y)), ao = mix(float(1), smoothstep(-0.004, 0.012, rimY).mul(0.62).add(0.38), thin.mul(isT.oneMinus())).mul(smoothstep(-0.02, 0.55, vP.y).mul(0.42).add(0.58)).toVar();
    const hs = fract(sin(dot(floor(vP.mul(vec3(230, 620, 620))), vec3(12.99, 78.23, 37.7))).mul(43758.5)), near = smoothstep(16, 5, length(cameraPosition.sub(vP)));
    const satin = hs.sub(0.5).mul(0.07).mul(near), isGl = v7.y.sub(1).clamp(0, 1).toVar(), isTi = max(v7.y.clamp(0, 1).mul(isGl.oneMinus()), isGl.mul(smoothstep(0.35, 0.8, isB))).toVar(), rough = mix(mix(float(0.33), float(0.27), isTi), float(0.17), isGl).add(isB.mul(-0.08)).toVar();
    const bare = shine(vP, N, V, mix(BLACK.F0.mul(isB.mul(2.2).add(1)), TITAN.F0, isTi), mix(BLACK.alb, TITAN.alb, isTi), rough, ao, la, night).mul(satin.add(1)).toVar();
    // a wide bright deck in the middle of the lamp: hold the light back, so it stays metal and never turns into white paper
    const metal = toScreen(bare.div(bare.mul(isTi.mul(isT).mul(smoothstep(0.35, 0.8, v1.z)).mul(0.6)).add(1))).toVar();
    // the layers of the Core: cream light along their upper edges, dotted shadow on their sides
    const coreK = max(isCore, step(6.5, mode)).toVar(), hp = vec2(select(isS.greaterThan(0.5), vL.z, vL.x), vL.y).div(S.mul(0.019)), sideV = clamp(dull(N, la, night).mul(0.34).mul(smoothstep(-0.1, 1.7, vP.y.div(S)).mul(0.75).add(0.25)).mul(smoothstep(-1, 0.6, vL.y.div(v1.y)).mul(0.6).add(0.4)), 0, 0.5);
    metal.addAssign(C.cream.mul(dots(hp, sideV, fwidth(hp.x).max(fwidth(hp.y)))).mul(isCore.mul(-0.2).add(0.42)).mul(ln.y.abs().oneMinus()).mul(isB.oneMinus()).mul(coreK).mul(cov.oneMinus()));
    metal.addAssign(C.cream.mul(smoothstep(0.2, 0.8, ln.y)).mul(isB).mul(dull(N, la, night)).mul(0.62).mul(coreK).mul(ao));
    const nl2 = dull(N, la, night), envc = room(vP, reflect(V.negate(), N), float(0.3), la, night), fr = pow(clamp(dot(N, V), 0, 1).oneMinus(), 4), F = mix(float(0.105), float(0.5), fr);
    // --- colored metal and pictures, only used inside app windows
    const isTint = step(0, v6.x).toVar(), tc = max(v6.xyz, vec3(0)).toVar(), isPic = step(4.5, mode).toVar();
    // v7.z: 0 painted metal, 1 dull like clay or paint
    const tl = toLight(tc), isMat = v7.z.clamp(0, 1), /* above 1: still water, it hardly mirrors the lamps */ keep = v7.z.sub(1).clamp(0, 1).oneMinus(), tinted = mix(shine(vP, N, V, tl.mul(0.86).add(0.035), tl.mul(0.2), float(0.26), ao, la, night), shine(vP, N, V, keep.mul(0.03), tl.mul(1.08), mix(float(0.85), float(0.5), keep), ao, la, night.mul(0.3)), isMat);
    metal.assign(mix(metal, toScreen(tinted.mul(satin.add(1))), isTint));
    const onPic = isPic.mul(select(mode.greaterThan(5.5), isT, isF)), puv = vec2(vL.x.div(v1.x), select(mode.greaterThan(5.5), vL.z.div(v1.z), vL.y.div(v1.y).negate())).mul(0.5).add(0.5);
    const pic = texture(tex.pic, vec2(v3.x, v3.y).add(clamp(puv, 0.002, 0.998).mul(v3.zw))).rgb;
    metal.assign(mix(metal, toScreen(toLight(pic).mul(nl2.mul(0.62).add(0.42)).add(envc.mul(F).mul(0.16))), onPic));
    const etched = mix(C.cream.mul(nl2.mul(0.58).add(0.14)), tc.mul(0.3), isTint);
    const lit = select(useD.greaterThan(0.5), dyn.b, float(0)).toVar();              // .5 bare metal light, 1 mint
    const isM = smoothstep(0.55, 0.95, lit), isW = smoothstep(0.2, 0.5, lit).mul(isM.oneMinus());
    const inn = sdf(tex.atlas, g, fx.sub(0.05), fy.sub(0.022), lod);                                                      // the same letter, seen past its upper left rim
    const floorV = smoothstep(th.sub(0.06), th.add(0.2), inn).toVar(), deep = smoothstep(th, th.add(0.4), d0);
    const big = smoothstep(6, 1.5, tpp).toVar();
    const mintFlat = MOON, mintCut = mix(CUT, mix(MOON.mul(0.96), vec3(1, 0.995, 0.96), deep), floorV);
    const mint = mix(mintFlat, mintCut, big).mul(v5.z), white = mix(C.quiet, mix(CUT.mul(0.6), C.quiet, floorV), big);
    const letter = mix(mix(etched, white, isW), mint, isM);
    const grooveDark = edge.mul(useD).mul(0.25);
    const c = mix(metal.mul(grooveDark.oneMinus()), letter, cov).toVar();
    c.addAssign(MOON.mul(isM).mul(smoothstep(0.12, 0.5, d0)).mul(cov.oneMinus()).mul(on).mul(cut).mul(0.055).mul(relief).mul(far.oneMinus()));
    // a name in wide letters, cut deep, with light inside (mode 7)
    If(max(step(6.5, mode).mul(isF), label).greaterThan(0.5), () => {
      const e7 = engraved(tex, select(label.greaterThan(0.5), vL.x.div(v1.x).mul(0.5).add(0.5), vL.x.sub(v3.y).div(v3.w)), select(label.greaterThan(0.5), v1.z.sub(S.mul(0.225)).sub(vL.z), vL.y), select(label.greaterThan(0.5), v5.x, v3.x), select(label.greaterThan(0.5), v1.x.mul(2), v3.w), select(label.greaterThan(0.5), S.mul(0.19), v3.z), fwidth(vL.x));
      const mine = smoothstep(0.55, 0.95, e7.lit), bare = toScreen(shine(vP, N, V, TITAN.F0, TITAN.alb, float(0.3), float(0.92), la, night)).toVar();
      const ink7 = mix(mix(bare, CUT.mul(0.5), e7.wall.mul(0.8)), mix(MOON.mul(v5.z.mul(0.06).add(0.94)), CUT, e7.wall), mine);
      bare.assign(max(bare, C.quiet)); c.addAssign(vec3(0.46, 0.45, 0.41).mul(e7.lip).mul(0.42)); c.addAssign(MOON.mul(mine).mul(e7.glow.mul(e7.glow)).mul(0.035).mul(v5.z)); c.assign(mix(c, ink7, e7.inside));
    });
    // struck-through lines
    const strike = step(0.5, dyn.a).mul(useD).mul(on).mul(smoothstep(0.03, 0.015, abs(fy.sub(0.5))));
    c.assign(mix(c, C.quiet, strike.mul(0.9)));
    // plain light strips
    const shade = clamp(N.y.mul(0.16).add(0.84).add(N.z.mul(0.04)), 0, 1.05);
    c.assign(mix(c, mix(C.cream.mul(shade), INK, cov.mul(step(1.5, mode))), v4.x)); c.assign(mix(c, mix(MOON, INK, cov.mul(step(1.5, mode))), v4.y));
    c.assign(mix(C.paper.mul(isT.mul(0.1).add(0.9)), c, max(relief, max(v4.x, v4.y))));
    const face = PAGE.add(vec3(0.05, 0.049, 0.045).mul(isT)).add(vec3(0.01).mul(isF)).sub(vec3(0.03, 0.03, 0.029).mul(isS));
    const sxm = smoothstep(U.maskX.x, U.maskX.y, screenCoordinate.x.div(U.dpr)).mul(smoothstep(U.maskY.x, U.maskY.y, screenCoordinate.y.div(U.dpr)));
    c.assign(mix(c, mix(PAGE, face, exp(length(cameraPosition.sub(vP)).mul(U.fog).negate()).mul(sxm)), step(3.5, mode).mul(step(mode, 4.5))));
    // --- the lens: inside the metal, the real source
    const sp = vec2(screenCoordinate.x, screenCoordinate.y).div(U.dpr), dl = length(sp.sub(U.lens.xy)).toVar();
    If(v4.w.mul(U.lens.w).greaterThan(0.001).and(dl.lessThan(U.lens.z.add(2))), () => {
      const q1 = sp.sub(U.lensO).add(sp.sub(U.lens.xy).mul(dl.div(U.lens.z).pow(3).mul(-0.1))), lc = q1.x.add(300).div(7.6), lr = q1.y.add(420).div(18.2);
      const cd = textureLoad(tex.wall, ivec2(int(clamp(lc, 0, WCOLS - 1)), int(mod(floor(lr).add(330), wallRows)))).r;
      const s1 = sdf(tex.atlas, glyph(cd), fract(lc), fract(lr), clamp(log2(float(96 / 18.2).div(U.dpr)), 0, 3));
      const wl = float(96 / 18.2).div(U.dpr).div(16).mul(0.75);
      const t1 = smoothstep(float(0.49).sub(wl), float(0.49).add(wl), s1).mul(step(0, lc)).mul(step(lc, WCOLS));
      const q2 = sp.sub(U.lensO).mul(1.7).add(vec2(900, 700)), lc2 = q2.x.div(7.6), lr2 = q2.y.div(18.2);
      const cd2 = textureLoad(tex.wall, ivec2(int(clamp(lc2, 0, WCOLS - 1)), int(mod(floor(lr2).add(1500), wallRows)))).r;
      const t2 = smoothstep(0.3, 0.75, sdf(tex.atlas, glyph(cd2), fract(lc2), fract(lr2), 2.6)).mul(step(lc2, WCOLS)).mul(0.12);
      const inside = vec3(0.05, 0.05, 0.048).add(C.quiet.mul(t2)).add(C.cream.mul(t1).mul(smoothstep(1.0, 0.55, dl.div(U.lens.z)).mul(0.75).add(0.25)));
      const k = smoothstep(U.lens.z, U.lens.z.sub(1.2), dl).mul(U.lens.w).mul(v4.w);
      const ring = smoothstep(1.6, 0.4, abs(dl.sub(U.lens.z.sub(1)))).mul(U.lens.w).mul(v4.w);
      c.assign(mix(c, inside, k)); c.assign(mix(c, C.quiet, ring.mul(0.8)));
    });
    return vec4(mix(c, U.page, v4.z), 1);
  })();
  return m;
}

/** Parts from Blender. The last bits of a face say what it is: slot 0 black, 1 titanium, 2 to 4 the colors a, b, c; kind 0 metal, 1 dull, 2 cut stone, 3 a light inlay, 4 metal with a name, 5 polished */
export function partMaterial(U, tex) {
  const m = new THREE.NodeMaterial(), p = [0, 1, 2, 3, 4, 5].map((n) => attribute('p' + n, 'vec4')), mt = attribute('mat', 'vec4');
  const rot = (v, yaw, tilt, roll) => { const cz = cos(roll), sz = sin(roll), cx = cos(tilt), sx = sin(tilt), cy = cos(yaw), sy = sin(yaw), a = vec3(v.x.mul(cz).sub(v.y.mul(sz)), v.x.mul(sz).add(v.y.mul(cz)), v.z), b = vec3(a.x, a.y.mul(cx).sub(a.z.mul(sx)), a.y.mul(sx).add(a.z.mul(cx))); return vec3(b.x.mul(cy).add(b.z.mul(sy)), b.y, b.z.mul(cy).sub(b.x.mul(sy))); };
  const wp = p[0].xyz.add(rot(positionGeometry.xyz.mul(p[1].xyz), p[0].w, p[1].w, p[2].w)); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1));
  m.side = THREE.DoubleSide;
  const vP = varying(wp), vN = varying(rot(normalGeometry.xyz.div(p[1].xyz.div(p[1].z)), p[0].w, p[1].w, p[2].w)), vX = varying(positionGeometry.x), vF = varying(positionGeometry.xz.mul(p[1].z)), vU = varying(attribute('uv', 'vec2')), vM = varying(mt), a = varying(vec4(p[2].xyz, p[4].w)), b = varying(p[3]), c = varying(vec4(p[4].xyz, p[1].x)), q = varying(p[5]), vYaw = varying(p[0].w);
  m.fragmentNode = Fn(() => {
    If(vX.lessThan(q.x).or(vX.greaterThan(q.y)), () => { Discard(); });
    const N = normalize(vN).toVar(), V = normalize(cameraPosition.sub(vP)).toVar(), id = floor(vM.x.mul(255).add(0.5)).toVar(), kind = floor(id.div(8)).toVar(), slot = id.sub(kind.mul(8)).toVar(), is = (v, k) => step(abs(v.sub(k)), 0.5);
    const tint = toLight(a.xyz.mul(is(slot, 2)).add(b.xyz.mul(is(slot, 3))).add(c.xyz.mul(is(slot, 4)))).toVar(), isInk = is(slot, 0), isTi = is(slot, 1), col = max(isInk, isTi).oneMinus(), dl = is(kind, 1), gem = is(kind, 2), pol = is(kind, 5), light = is(kind, 3), nm = is(kind, 4), pearl = is(kind, 6), velvet = is(kind, 7);
    const ao = mix(float(1), vM.y, 0.92).mul(vM.y).toVar(), F0 = BLACK.F0.mul(isInk).add(TITAN.F0.mul(isTi)).add(pow(tint, vec3(1.15)).mul(1.02).add(0.02).mul(col)), alb = BLACK.alb.mul(isInk).add(TITAN.alb.mul(isTi)).add(tint.mul(0.07).mul(col)), night = mix(U.night, float(0.5), col).toVar();
    const rough = mix(mix(mix(float(0.24), float(0.31), isInk), float(0.13), col), float(0.09), pol).toVar(), hs = fract(sin(dot(floor(vP.mul(vec3(230, 620, 230))), vec3(12.99, 78.23, 37.7))).mul(43758.5)).sub(0.5).mul(smoothstep(14, 4, length(cameraPosition.sub(vP)))).mul(pol.oneMinus()).mul(0.06);
    const metal = shine(vP, N, V, F0, alb, rough, ao, U.light, night).mul(hs.add(1)).mul(mix(vec3(1), vec3(2.0, 1.96, 1.9), col)).toVar(); metal.addAssign(F0.mul(F0).mul(dull(N, U.light, U.night)).mul(ao).mul(col).mul(0.27)); metal.addAssign(F0.mul(mix(vec3(1), F0, 0.5)).mul(ao).mul(col).mul(nm).mul(pow(clamp(dot(N, V), 0, 1), 1.6)).mul(0.16));
    const lac = pol.mul(col); // lacquer: the color, and a clear skin over it that mirrors the room
    metal.assign(mix(metal, shine(vP, N, V, vec3(0.028), tint.mul(1.12), float(0.46), ao, U.light, U.night.mul(0.3)), dl)); metal.assign(mix(metal, tint.mul(dull(N, U.light, U.night)).mul(ao).mul(1.05).add(room(vP, reflect(V.negate(), N), float(0.1), U.light, U.night).mul(ao).mul(pow(clamp(dot(N, V), 0, 1).oneMinus(), 5).mul(0.9).add(0.075))), lac));
    // a cut stone: a clear skin, and light that comes back from inside
    const nv = clamp(dot(N, V), 0, 1), into = normalize(V.negate().add(N.mul(-0.55))), back = room(vP, reflect(into, N.mul(-1)), float(0.05), U.light, float(0)), body = tint.mul(back.mul(1.5).add(vec3(0.1))).mul(nv.mul(0.75).add(0.35)).add(tint.mul(pow(nv.oneMinus(), 3)).mul(0.6));
    metal.assign(mix(metal, body.add(room(vP, reflect(V.negate(), N), float(0.03), U.light, U.night).mul(pow(nv.oneMinus(), 4).mul(0.7).add(0.075))), gem));
    // a pearl: a pale body, one small sharp light, a little of the room at its edge
    metal.assign(mix(metal, mix(vec3(1.16, 1.08, 1.0), vec3(0.86, 0.82, 0.95), pow(nv.oneMinus(), 1.4)).mul(dull(N, U.light, U.night).mul(0.98).add(0.03)).mul(ao).add(room(vP, reflect(V.negate(), N), float(0.05), U.light, U.night).mul(pow(nv.oneMinus(), 3).mul(0.42).add(0.085))), pearl));
    // velvet: deep in the middle of a fold, soft light where you look along it
    metal.assign(mix(metal, tint.mul(dull(N, U.light, U.night)).mul(ao).mul(0.62).add(tint.mul(1.1).add(0.03).mul(pow(nv.oneMinus(), 2.2)).mul(dull(N, U.light, U.night).mul(0.8).add(0.15)).mul(ao)), velvet));
    metal.addAssign(vec3(1, 0.96, 0.87).mul(pow(nv.oneMinus(), 2.6)).mul(dl.max(lac)).mul(smoothstep(0.012, 0.09, dot(tint, vec3(0.33))).oneMinus()).mul(ao).mul(0.2)); // dark men get a thin light edge
    const o = toScreen(metal).toVar();
    // the lid of the Core: fine engraved lines that run with the road and part where it parts
    const w1 = smoothstep(-0.75, 0.25, vF.x), fl = vF.y.add(w1.mul(float(0.72).sub(vF.y).mul(0.72).clamp(0, 0.6))).add(sin(vF.x.mul(1.7).add(vF.y.mul(1.3))).mul(0.045)).div(0.062), fw = fwidth(fl).max(0.001), ld = abs(fract(fl).sub(0.5)), thin = smoothstep(float(0.13).add(fw), float(0.13).sub(fw).max(0), ld);
    o.addAssign(C.cream.mul(mix(thin, float(0.26), smoothstep(0.28, 0.6, fw))).mul(smoothstep(0.9, 0.99, N.y)).mul(step(5, q.w)).mul(isInk).mul(dull(N, U.light, U.night).mul(0.74)));
    o.addAssign(C.cream.mul(smoothstep(0.25, 0.6, N.y)).mul(smoothstep(0.97, 0.8, N.y)).mul(step(5, q.w)).mul(isInk).mul(0.42));
    // the line that is yours
    const bare = toScreen(shine(vP, N, V, TITAN.F0, TITAN.alb, float(0.25), ao, U.light, U.night)), up = clamp(N.y, 0, 1); o.assign(mix(o, mix(bare, MOON.mul(up.mul(0.28).add(0.72)).mul(U.glow), b.w), light));
    // the name around a band
    If(nm.mul(step(-0.5, a.w)).greaterThan(0.5), () => { const wide = float(1), e7 = engraved(tex, vU.x, vU.y.sub(0.5), a.w, wide, q.w, fwidth(vU.x).min(0.02), vec2(-0.022, 0.03)), mine = smoothstep(0.55, 0.95, e7.lit), deep = toScreen(metal.mul(0.16)), white = mix(mix(C.cream, CUT.mul(0.5), e7.wall.mul(0.85)), toScreen(F0.mul(F0).mul(e7.wall.oneMinus().mul(0.07).add(0.004))), col); o.addAssign(mix(vec3(0.3), vec3(0.34, 0.31, 0.2), col).mul(e7.lip)); o.assign(mix(o, mix(mix(deep, white, smoothstep(0.2, 0.5, e7.lit)), mix(MOON, CUT, e7.wall), mine), e7.inside)); });
    // where a part is cut in two you see its solid inside, not a hollow shell
    const capN = normalize(vec3(cos(vYaw), 0, sin(vYaw).negate())).mul(step(q.y, 8).mul(2).sub(1)); o.assign(select(frontFacing, o, toScreen(shine(vP, capN, V, BLACK.F0, BLACK.alb, float(0.3), float(0.9), U.light, U.night))));
    const PG = U.page; return vec4(mix(o, PG, q.z), 1);
  })();
  return m;
}
