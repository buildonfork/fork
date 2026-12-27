/**
 * THE ONE SETTINGS FILE.
 * Change a line here and the whole site follows: header, icon, share cards, texts, docs and the first chain.
 */
export const BRAND = {
  /** the name, as it is written in a sentence */
  name: 'Fork',
  /** the ticker of our own coin, without the $ */
  ticker: 'FORK',
  /** the address of our own coin on Solana */
  mint: '5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork',
  /** the locked part of the supply, and the lock on Solana (Streamflow, 11,999,995 coins). It ends on 26 January 2027, 15:30 UTC: change this line then */
  lock: { share: '1.2%', at: '4yZ9hJ6qwmw9BcHQtCzHBPsLwuL2isLvBtnstXa4vegr' },
  /** the web address, for example "example.com". Empty until we own one */
  domain: 'buildonfork.com',
  /** the X account without the @, for example "example". While it is empty, no X link is shown anywhere */
  x: 'BuildonFork',
  /** the public code on GitHub, owner and name. While it is empty, no GitHub link is shown anywhere */
  github: 'buildonfork/fork',
};
/** the first chain carries our name */
export const SLUG = BRAND.name.toLowerCase().replace(/[^a-z0-9-]/g, '');
/** where the chains answer. ".example" is reserved, so it can never point at somebody else */
export const HOST = BRAND.domain || `${SLUG}.example`;
export const X_URL = BRAND.x ? `https://x.com/${BRAND.x}` : '';
export const GITHUB_URL = BRAND.github ? `https://github.com/${BRAND.github}` : '';
