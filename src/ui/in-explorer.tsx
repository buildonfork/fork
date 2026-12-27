'use client';
import { useEffect, useState } from 'react'; import { CHAIN_URL } from '@/lib/checker'; import { b58 } from '@/lib/wire';
/** Every Fork chain answers like a Solana network, so Solana's own explorer can read it. See chain/lib/rpc.mjs. An old action has its signature as its id there, a quantum-safe one sha512 of what was signed: the signature itself is too long for the explorer */
export async function explorerId(tx: Uint8Array): Promise<string> { const end = 203 + tx[202]; return b58(tx.length > end ? new Uint8Array(await crypto.subtle.digest('SHA-512', tx.slice(65, end))) : tx.slice(1, 65)); }
export const explorerUrl = (slug: string, path = '') => `https://explorer.solana.com/${path}?cluster=custom&customUrl=${encodeURIComponent(`${CHAIN_URL}/rpc/${slug}`)}`;
export const InExplorer = ({ slug, path, children }: { slug: string; path?: string; children?: string }) => <a className="link" href={explorerUrl(slug, path)} target="_blank" rel="noreferrer" title="It asks first if you trust this server. Press Connect.">{children ?? 'Open in Solana’s explorer'}</a>;
export function TxInExplorer({ slug, tx }: { slug: string; tx: Uint8Array }) { const [id, set] = useState(''); useEffect(() => { let on = true; explorerId(tx).then((i) => { if (on) set(i); }, () => {}); return () => { on = false; }; }, [tx]); return id ? <InExplorer slug={slug} path={`tx/${id}`} /> : null; }
