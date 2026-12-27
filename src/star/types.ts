import type { Engine, Slab } from '@/gl/engine'; import type { Part } from '@/gl/parts'; import type { App, Chain, Tx } from '@/lib/chains'; import type { Art, Pal } from './art';
export type RGB = readonly [number, number, number];
/** what a model needs to draw itself. The 3D engine and the plain 2D drawing both offer exactly this */
export interface Drawer {
  /** a thing modeled in Blender. False while it can’t be drawn */ part(name: string, q: Part): boolean; name: Engine['name']; /** the plain drawing: no depth, so everything has to come from far to near */ readonly flat?: boolean;
  push(s: Slab): void;
  shadow(x: number, z: number, hx: number, hz: number, yaw: number, blur: number, k: number, y?: number): void;
  /** one line of text on a slab. light: 0 cut into the metal, 0.5 white, 1 mint (yours) */
  text(row: number, s: string, light?: number, cut?: number | ((i: number) => number), strike?: boolean): void;
}
/** who the visitor is on one chain */
export type Badge = { id: string; name: string; why: string };
export type Me = { /** the claimed name, or null */ name: string | null; /** the claimed name, or "you" */ label: string; address: string; badges: Badge[]; /** takes the name. Answers with "" once it is in a block, or with the reason why not */ claim: (name: string) => Promise<string> };
/** what every star app gets */
export type StarProps = {
  x: Chain; app: Pick<App, 'id' | 'template'>; art: Art; pal: Pal; me: Me;
  /** every action in this app since the chain began, oldest first, up to the newest block. Yours are in it too: t.from === me.address */
  list: Tx[];
  /** your actions that are signed and sent but not in a block yet */
  pending: Tx[];
  /** the newest block. Changes with every block */
  height: number;
  /** does one action. Returns the block it goes into, or 0 if no free actions are left */
  act: (a: { kind: string; say: string; data: Tx['data'] }) => number;
  /** free actions left today */
  left: number;
  /** nobody has done anything in this app yet */
  empty: boolean;
  /** opens the share window for this app */
  share: (s: ShareSpec) => void;
  /** the visitor wants less motion */
  calm: boolean;
};
export type ShareSpec = { /** short rows on the left. A row starting with "=" is the big one */ rows: string[]; /** the text that is copied */ text: string; /** the picture on the right, inside a black frame */ paint: (g: CanvasRenderingContext2D, w: number, h: number) => void | Promise<void> };
export type PaintArgs = { x: Chain; art: Art; pal: Pal; list: Tx[]; height: number; me?: Me; /** seconds, for quiet motion. 0 for stills */ t: number };
