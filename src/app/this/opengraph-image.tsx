import { png } from '../c/[name]/tweet-picture'; import { thisSvg } from '@/ui/tweet-picture';
export const size = { width: 1200, height: 630 }, contentType = 'image/png', alt = 'A post on X gets its own chain';
export default function Image() { return png(thisSvg(), 86400); }
