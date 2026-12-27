import { PAIR_FEE as F } from './pick';
/** what a pair means for the person who launches. The same words on /launch and on the page of a post */
export const PairWords = ({ ticker, level }: { ticker: string; /** how many pairs are above it */ level: number }) => <><dt>Paired with</dt><dd>${ticker}. All coins go into a Raydium pool, and the pool is locked forever. When people sell your coin, ${ticker} gets sold too.</dd>
  <dt>Each trade</dt><dd>costs {F.all}% in this pool: {F.you}% to you, {F.pair}% to whoever launched ${ticker}, {F.fork}% to Fork, {F.raydium}% to Raydium. With SOL, the fees of the {level ? `${level + 1} pools` : 'pool'} above it come on top.</dd></>;
