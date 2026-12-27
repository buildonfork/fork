// @ts-nocheck
// The studio: the light every metal thing on the site stands in. One large soft window behind, one tall soft box at the front left, one thin strip at the right, a dark floor. All of it moonlight: cream, never blue.
// Light is added up as light (linear) and only turned into screen color at the very end, so highlights roll off like in a photo.
import { vec2, vec3, float, abs, clamp, cross, dot, exp, floor, fract, length, max, min, mix, normalize, pow, reflect, select, sin, smoothstep, step, texture, textureLoad, ivec2, int, mod } from 'three/tsl';
import { WIDE } from './wide'; import { COLOR } from './palette';
export const C = Object.fromEntries(Object.entries(COLOR).map(([k, c]) => [k, vec3(...c)]));
export const toLight = (c) => pow(max(c, vec3(0)), vec3(2.2));
/** soft shoulder, then screen color */
export const toScreen = (c) => { const x = max(c, vec3(0)); return pow(x.mul(x.mul(0.18).add(1)).div(x.mul(0.34).add(1)), vec3(1 / 2.2)); };
const fall = (h, s, x) => smoothstep(h.sub(s), h.add(s), x).oneMinus();
/** a rectangle of light, seen in a mirror at P looking along R. c: its middle, n: where it faces, u: its long side */
const box = (P, R, c, n, u, hu, hv, soft) => { const N = vec3(...n), U = vec3(...u), V = vec3(n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]), dn = dot(R, N), t = dot(c.sub(P), N).div(min(dn, -0.001)), q = P.add(R.mul(t)).sub(c), s = soft.mul(max(t, 0)).add(0.12); /* things that stand behind the lamp don’t see it */ return smoothstep(0.2, 3, t).mul(fall(float(hu), s, abs(dot(q, U))).mul(fall(float(hv), s.mul(0.8), abs(dot(q, V))))).mul(step(dn, -0.001)); };
/** what a mirror at P sees when it looks along R. sun: -1 to 1, the light walks slowly past. up: how much of the pale floor it sees */
export const room = (P, R, rough, sun, dark = float(0)) => {
  const s = rough.mul(0.9).add(0.03), w = sun.mul(2.6);
  const a = box(P, R, vec3(-3.4, 8.6, -12.5).add(vec3(1, 0, 0).mul(w)), [0.1961, -0.5883, 0.7845], [0.9701, 0, -0.2425], 5.2, 2.6, s);
  const b = box(P, R, vec3(-9.5, 4.6, 7.5).add(vec3(0.6, 0, 0.8).mul(w)), [0.7682, -0.2561, -0.5867], [0.607, 0, 0.7947], 2.1, 3.6, s);
  const c = box(P, R, vec3(9.5, 3.4, -1.5), [-0.9615, -0.1923, 0.1961], [0.2, 0, 0.98], 0.55, 4.2, s);
  const d = box(P, R, vec3(-1, 8.5, 4.2).sub(vec3(1, 0, 0).mul(w)), [0, -0.94, -0.3412], [1, 0, 0], 5.2, 1.0, s);
  const upk = smoothstep(rough.mul(-0.5).sub(0.02), rough.mul(0.5).add(0.02), R.y), t = P.y.max(0).add(0.02).div(max(R.y.negate(), 0.03)), F = P.add(R.mul(t));
  const pool = smoothstep(9, -7, F.x).mul(0.5).add(0.5).mul(smoothstep(0.02, 2.6, t).mul(0.82).add(0.18)).mul(exp(max(t.sub(6), 0).mul(-0.035)));
  // in the dark room a lamp from the left draws one bright field on the floor, with a soft edge. Metal needs light next to dark
  const spot = smoothstep(-6.5, -2.4, F.x).mul(smoothstep(0.35, -1.1, F.x)).mul(smoothstep(-1.5, 1.4, F.z)).mul(1.25).add(smoothstep(2.6, 3.4, F.x).mul(smoothstep(5.4, 4.2, F.x)).mul(smoothstep(-0.5, 2, F.z)).mul(0.5)).add(0.07);
  const ground = vec3(0.63, 0.61, 0.56).mul(pool).mul(mix(float(1), spot, dark)), air = mix(vec3(0.085, 0.082, 0.075), vec3(0.33, 0.32, 0.295), smoothstep(0.02, 0.9, R.y)).mul(dark.mul(-0.62).add(1));
  return mix(ground, air, upk).add(vec3(1.03, 1, 0.92).mul(a.mul(2.3))).add(vec3(1.02, 1, 0.93).mul(b.mul(2.1))).add(vec3(1, 0.96, 0.87).mul(c.mul(3.1))).add(vec3(1, 0.97, 0.9).mul(d.mul(1.25)));
};
/** how much soft light falls on a dull face */
export const dull = (N, sun, dark = float(0)) => { const a = clamp(dot(N, normalize(vec3(-0.22, 0.6, -0.77))), 0, 1), b = clamp(dot(N, normalize(vec3(-0.72, 0.42, 0.56)).add(vec3(0.1, 0, 0).mul(sun))), 0, 1); return a.mul(0.62).add(b.mul(0.78)).add(N.y.mul(0.09)).add(mix(float(0.24), float(0.13), dark)); };
/** the whole look of one point. F0: how it mirrors, alb: its dull color */
export const shine = (P, N, V, F0, alb, rough, ao, sun, dark = float(0)) => { const nv = clamp(dot(N, V), 0, 1), f = pow(nv.oneMinus(), 5).mul(rough.oneMinus()).mul(0.42), F = F0.add(max(vec3(0.9), F0).sub(F0).mul(f)); return room(P, reflect(V.negate(), N), rough, sun, dark).mul(F).mul(ao).add(alb.mul(dull(N, sun, dark)).mul(ao)); };
export const BLACK = { F0: vec3(0.0215, 0.021, 0.0195), alb: vec3(0.0125, 0.0122, 0.0113) }, TITAN = { F0: vec3(0.64, 0.625, 0.58), alb: vec3(0.02) };
export const COLS_N = 512, ROWS_N = 24;
/** a name cut into the metal. k: 0 to 1 across the plate, y: height from the middle of the line, wide: length of the plate, em: size of the letters.
 *  Gives [inside the letter, light inside, shade of the upper wall, bright lower lip, thin glow, far] */
export const engraved = (tex, k, y, row, wide, em, px, light = vec2(-0.03, 0.036)) => {
  const col = clamp(k, 0, 0.99999).mul(COLS_N), at = textureLoad(tex.names, ivec2(int(floor(col)), int(row.add(0.5)))).toVar(), g = floor(at.r.mul(255).add(0.5)).toVar(), cell = em.mul(WIDE.cell / WIDE.em).toVar();
  const fx = floor(at.a.mul(255).add(0.5)).add(fract(col)).mul(wide.div(COLS_N)).div(cell).toVar(), fy = float(0.5).sub(y.div(cell)).toVar(), on = step(0.5, g).mul(step(0, fy)).mul(step(fy, 1)).mul(step(fx, 1)).toVar();
  const take = (dx, dy) => texture(tex.wide, vec2(mod(g.sub(1), WIDE.cols).add(clamp(fx.add(dx), 0.004, 0.996)), floor(g.sub(1).div(WIDE.cols)).add(clamp(fy.add(dy), 0.004, 0.996))).div(vec2(WIDE.cols, WIDE.rows))).level(0).r;
  const d = take(0, 0).toVar(), aa = clamp(px.div(cell).mul(WIDE.cell).div(WIDE.spread * 2).mul(0.75), 0.012, 0.5), th = mix(float(0.8), float(0.5), at.g).toVar(), inside = smoothstep(th.sub(aa), th.add(aa), d).mul(on).mul(step(0.004, at.g));
  const floorD = take(light.x, light.y.negate()), wall = smoothstep(th.sub(0.05), th.add(0.09), floorD).oneMinus(), lip = smoothstep(th.sub(0.02), th.add(0.1), take(light.x.mul(0.7), light.y.mul(-0.7))).mul(inside.oneMinus()).mul(on).mul(at.g), glow = smoothstep(0.02, 0.5, d).mul(on).mul(at.g);
  return { inside, wall, lip, glow, lit: at.b, cut: at.g };
};
