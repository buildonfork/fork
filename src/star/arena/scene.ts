import type { Engine, Scene } from '@/gl/engine'; import { rgb, type Pal } from '../art'; import { arenaColors } from './model'; import { LOOK, drawBoard, rows, shotOf, type Look } from './board'; import type { Men } from './men';
/** the 3D board. It draws what the men do, nothing else moves, so every square stays where your finger expects it */
export class ArenaScene implements Scene {
  bg: readonly [number, number, number]; look: Look = LOOK; layout: 'wide' | 'two' | 'tall' = 'wide'; calm = false; private c;
  constructor(pal: Pal, private men: Men, private tick: (dt: number) => void) { this.bg = rgb(pal.deep); this.c = arenaColors(pal); }
  prepare(e: Engine) { return e.parts.load('chess', 18).catch((x) => console.warn(x)); }
  update(e: Engine, t: number, dt: number) { this.tick(dt); this.men.step(dt); rows(e, this.look); e.U.cw.value = 0.0319; e.U.lens.value.w = 0; e.U.maskX.value.set(-3, -2, 0, 0); e.U.maskY.value.set(-3, -2, 0, 0); e.U.light.value = this.calm ? 0 : Math.sin(t * 0.16) * 0.5; e.shot(shotOf(e.w, e.h, this.layout)); drawBoard(e, this.men, this.look, this.c); }
}
