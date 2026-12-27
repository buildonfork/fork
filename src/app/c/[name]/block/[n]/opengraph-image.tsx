import { picture, type P } from './picture';
export const size = { width: 1200, height: 630 }, contentType = 'image/png', alt = 'The picture of this block: a road that splits in two under a big moon, drawn from the block’s own hash';
export default function Image(p: P) { return picture(p); }
