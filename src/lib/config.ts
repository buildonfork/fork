export const AGAVE = { version: 'f4e568a131a0bd2b4e2e7323822c6d3678e0e05b', lines: 613384, files: 1232, counted: '22 December 2026' };
/** the server that makes the blocks */
export const CHAIN_URL = (process.env.NEXT_PUBLIC_CHAIN_URL || 'http://127.0.0.1:4700').replace(/\/$/, '');
/** where the browser itself asks Solana. Public addresses that answer browsers. The first two only keep the last day or two. The third keeps everything, but answers only a few times a minute */
export const SOLANA_URLS = (process.env.NEXT_PUBLIC_SOLANA_RPC || 'https://solana-rpc.publicnode.com,https://solana.publicnode.com,https://solana-mainnet.gateway.tatum.io').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean);
