import { BRAND } from '@/lib/brand';
export const LOGO_TEXT = BRAND.name.toLowerCase();
/** The mark, cut out of public/brand/logo-full.webp, and the name. `mark-small` is the same picture with calmer tones for small sizes. Swap those pictures and this follows. */
export function Logo() { return <span className="logo"><img src="/brand/mark-small-96.png" width={34} height={34} alt="" /><span className="word">{LOGO_TEXT}</span></span>; }
