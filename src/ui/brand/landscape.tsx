import type { ReactNode } from 'react';
/** The landscape as a wide scene over the whole window. The text stands on its quiet left side. The picture stays whole, breathes slowly and drifts a little with the scroll. Styles: .land in globals.css */
export function Landscape({ className = '', children }: { className?: string; children?: ReactNode }) {
  return <section className={`land ${className}`}><div className="land-pic" aria-hidden><picture><source media="(max-width:760px)" srcSet="/brand/banner-phone.webp" /><img src="/brand/banner.webp" width={2000} height={667} alt="" loading="lazy" decoding="async" /></picture></div>{children && <div className="wrap land-in">{children}</div>}</section>;
}
