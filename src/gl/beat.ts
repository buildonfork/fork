// How often this browser draws at most. On a low battery some browsers stop at 30 pictures a second: drawing with less detail would not make them faster, only blurry.
let least = 999, seen = 0, was = 0, on = false;
/** starts before the 3D loads, while there is nothing to draw */
export const listen = () => { if (on) return; on = true; const f = (t: number) => { if (document.hidden) was = 0; else { if (was) { least = Math.min(least, t - was); seen++; } was = t; } if (seen < 45 && least > 20) requestAnimationFrame(f); }; requestAnimationFrame(f); };
/** true when not one of the first pictures came faster than 30 a second */
export const halved = () => seen >= 8 && least > 28;
