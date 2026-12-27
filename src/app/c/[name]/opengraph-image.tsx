import { picture } from './tweet-picture';
export const size = { width: 1200, height: 630 }, /** what the chains without a post have. The answer itself says what it is */ contentType = 'image/jpeg';
export default function Image(p: { params: Promise<{ name: string }> }) { return picture(p); }
