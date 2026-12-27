import { listen } from './beat';
import type { Engine, Scene } from './engine';
/** One canvas for the whole site. It moves to whichever slot is most in view. */
export type Slot = { el: HTMLElement; make: (e: Engine) => Scene; scene?: Scene; ratio: number; weight: number; onReady?: () => void; /** the engine’s onFirstFrame of this slot */ first?: () => void };
/** a moment when the page has nothing else to do */
const idle = () => new Promise<void>((f) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => f(), { timeout: 150 }) : setTimeout(f)));
/** how long the 3D picture takes to cover the still one, in milliseconds */
const FADE = 140;
class Stage {
  /** the engine, once everything it needs is loaded and built */ engine: Engine | null = null; private raw: Engine | null = null; canvas: HTMLCanvasElement | null = null; failed = false; private slots = new Set<Slot>(); active: Slot | null = null; /** gets the canvas as soon as its scene is ready */ private next: Slot | null = null; private placing?: Promise<void>; private booting: Promise<void> | null = null; private io?: IntersectionObserver; private ro?: ResizeObserver; private subs = new Set<() => void>();
  onStatus(f: () => void) { this.subs.add(f); void this.boot(); return () => { this.subs.delete(f); }; }
  boot() {
    return (this.booting ??= (async () => {
      const q = new URLSearchParams(location.search); try {
        if (q.has('no3d')) throw new Error('3D switched off'); listen(); const weak = matchMedia('(max-width: 760px), (pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4, { Engine } = await import('./engine');
        this.canvas = document.createElement('canvas'); this.canvas.setAttribute('aria-hidden', 'true'); this.raw = await Engine.create(this.canvas, { webgl: q.has('gl'), weak, soon: true });
      } catch (x) { if (!q.has('no3d')) console.warn('3D is not available here:', x); this.failed = true; this.canvas = null; }
      this.choose(); await this.raw?.ready; await this.placing; this.engine = this.raw; this.subs.forEach((f) => f());
    })());
  }
  mount(s: Slot) {
    this.io ??= new IntersectionObserver((es) => { for (const x of es) for (const k of this.slots) if (k.el === x.target) k.ratio = x.isIntersecting ? Math.max(0.01, x.intersectionRatio) : 0; this.choose(); }, { threshold: [0, 0.05, 0.25, 0.5, 0.75, 1] });
    this.ro ??= new ResizeObserver(() => this.fit()); this.slots.add(s); this.io.observe(s.el); this.ro.observe(s.el); void this.boot(); this.choose();
    return () => { this.slots.delete(s); if (this.next === s) this.next = null; this.io?.unobserve(s.el); this.ro?.unobserve(s.el); if (this.active === s) { this.active = null; delete s.el.dataset.live; this.canvas?.remove(); this.engine?.setScene(null); this.engine?.stop(); } this.choose(); };
  }
  private fit() { const a = this.active, e = this.engine; if (!a || !e) return; const r = a.el.getBoundingClientRect(); if (r.width < 2) return; e.resize(r.width, r.height); if (e.frozen === null) e.draw(0); }
  private choose() {
    const e = this.raw; if (!e || !this.canvas) return; let best: Slot | null = null; for (const s of this.slots) if (s.ratio > 0 && (!best || s.ratio * s.weight > best.ratio * best.weight)) best = s;
    const a = this.active; e.visible = !!a && a.ratio > 0; if (best && best === this.next) return; this.next = null; if (best && best !== a) { this.next = best; this.placing = this.place(best).catch((x) => console.error(x)); }
  }
  /** makes the scene ready first, then moves the canvas and draws at once. What stood in the slot stays until the 3D picture lies on top of it */
  private async place(s: Slot) {
    const e = this.raw!, c = this.canvas!, box = s.el.getBoundingClientRect(), late = () => this.next !== s, fresh = !s.scene; if (this.active) await idle(); if (late()) return;
    const scene = (s.scene ??= s.make(e)); if (e.onFirstFrame) { s.first = e.onFirstFrame; e.onFirstFrame = undefined; } await Promise.all([e.ready, scene.prepare?.(e)]); if (late()) return;
    if (!e.warmed) { e.resize(box.width, box.height); await e.warm(); if (late()) return; }
    if (this.active) delete this.active.el.dataset.live; this.next = null; this.engine = e; this.active = s; e.visible = s.ratio > 0; c.style.transition = 'none'; c.style.opacity = '0'; s.el.appendChild(c); e.onFirstFrame = s.first; s.first = undefined; e.show(scene, FADE); this.fit(); if (fresh) s.onReady?.();
    requestAnimationFrame(() => { c.style.transition = `opacity ${FADE}ms linear`; c.style.opacity = '1'; }); setTimeout(() => { if (this.active === s) s.el.dataset.live = '1'; }, FADE + 60);
  }
}
export const stage = new Stage();
