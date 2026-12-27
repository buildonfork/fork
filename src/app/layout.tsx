import type { Metadata, Viewport } from 'next'; import { Archivo, Martian_Mono } from 'next/font/google'; import './globals.css'; import { Site } from '@/ui/site'; import { BRAND } from '@/lib/brand';
const sans = Archivo({ subsets: ['latin'], variable: '--f-sans', axes: ['wdth'], display: 'swap' });
const mono = Martian_Mono({ subsets: ['latin'], variable: '--f-mono', axes: ['wdth'], display: 'swap', preload: false });
const url = BRAND.domain ? `https://${BRAND.domain}` : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:4620';
export const metadata: Metadata = { metadataBase: new URL(url), title: { default: `${BRAND.name}: every coin gets its own chain`, template: `%s · ${BRAND.name}` }, description: `Start a small blockchain in a minute, use it for free, and check every block in your own browser.` };
export const viewport: Viewport = { themeColor: '#1C1C1B', width: 'device-width', initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en" className={`${sans.variable} ${mono.variable}`}><body><Site>{children}</Site></body></html>; }
