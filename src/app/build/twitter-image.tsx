import { draw } from './[slug]/picture';
export const size = { width: 1200, height: 630 }, contentType = 'image/png', alt = 'What should this chain do next? A road that splits in two under a big moon';
export default function Image() { return draw({ id: '5a'.repeat(32), name: 'What’s next?', idea: 'Type one sentence. AI writes the app, holders vote, and it goes live on their chain.', by: '', say: 'The chain of $FORK' }, 86400); }
