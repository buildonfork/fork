'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'; import Link from 'next/link'; import { BRAND } from '@/lib/brand'; import { num } from '@/lib/chains'; import { Sheet } from '@/star/me'; import { MARKS } from '@/star/badges'; import { LOGO_TEXT } from './logo'; import { artCanvas, type Art } from '@/star/art';
/** The one design for every picture people share: charcoal, the wordmark, the main line, big words on the left, and the machine on the right. */
export type Card = {
  /** rows on the left. "=" in front: the big one. "*" in front: a name of yours, big and lit */ rows: string[]; /** the text that goes with the picture */ text: string; /** the page people land on */ path?: string; /** the name of the file, without .png */ file: string;
  /** the bar on top of the machine: the chain, and you */ bar: { left: string; soft?: string; lit?: boolean; you?: string; mark?: string };
  /** the picture inside the black frame */ paint: (g: CanvasRenderingContext2D, w: number, h: number) => void | Promise<void>;
};
export const CARD_W = 1200, CARD_H = 675; const F = { x: 548, y: 32, w: 620, h: 611, bar: 50, pad: 14 }, WIN = { w: F.w - F.pad * 2, h: F.h - F.bar - F.pad }, INK = '#121211', ON = '#1C1C1B', MINT = '#F6F1E3', PAGE = '#1C1C1B', TEXT = '#ECEAE2', SOFT = '#ABA89E', L = 60, COL = 448, S = 2;
type G = CanvasRenderingContext2D;
/** the biggest size at which this text still fits */
const fit = (g: G, t: string, max: number, min: number, w: number, font: (s: number) => string, ls: number) => { let s = max; for (; s > min; s--) { g.font = font(s); g.letterSpacing = `${s * ls}px`; if (g.measureText(t).width <= w) break; } g.font = font(s); g.letterSpacing = `${s * ls}px`; let q = t; while (q.length > 2 && g.measureText(q).width > w) q = q.slice(0, -2) + '…'; return { s, t: q, w: g.measureText(q).width }; };
/** draws a card on a canvas, at twice its size so it stays sharp. The words and the machine are there at once, the picture follows when it is ready. alive() false: somebody closed the window */
export async function drawCard(c: HTMLCanvasElement, k: Card, alive: () => boolean = () => true) {
  await document.fonts.ready; const cs = getComputedStyle(document.body), sans = cs.getPropertyValue('--f-sans') || 'sans-serif', mono = cs.getPropertyValue('--f-mono') || 'monospace', sf = (w: number) => (s: number) => `${w} ${s}px ${sans}`, mf = (s: number) => `400 condensed ${s}px ${mono}`;
  // the fonts of a canvas are only loaded when somebody asks for them
  await Promise.all([document.fonts.load(sf(500)(40), 'Ag'), document.fonts.load(sf(600)(40), 'Ag'), document.fonts.load(mf(40), 'Ag')]).catch(() => null);
  const o = document.createElement('canvas'); o.width = WIN.w * S; o.height = WIN.h * S; const q = o.getContext('2d')!; q.scale(S, S); q.fillStyle = '#1F1F1D'; q.fillRect(0, 0, WIN.w, WIN.h); if (!alive()) return;
  c.width = CARD_W * S; c.height = CARD_H * S; const g = c.getContext('2d')!; g.scale(S, S); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.imageSmoothingQuality = 'high';
  // charcoal, lit from the upper left
  g.fillStyle = PAGE; g.fillRect(0, 0, CARD_W, CARD_H); const day = g.createRadialGradient(250, -60, 0, 250, -60, 900); day.addColorStop(0, 'rgba(236,234,226,.07)'); day.addColorStop(1, 'rgba(236,234,226,0)'); g.fillStyle = day; g.fillRect(0, 0, CARD_W, CARD_H); g.fillStyle = TEXT; g.fillRect(28, 0, 1, CARD_H);
  // the words, from the bottom up
  g.font = sf(600)(44); g.letterSpacing = '-2.4px'; g.fillText(LOGO_TEXT, L - 1, 72); let y = F.y + F.h - 8;
  if (BRAND.domain) { g.font = sf(500)(22); g.letterSpacing = '-.2px'; g.fillStyle = SOFT; g.fillText(BRAND.domain, L, y); g.fillStyle = TEXT; y -= 56; }
  for (let i = k.rows.length - 1; i >= 0; i--) { const r = k.rows[i], big = r[0] === '=', lit = r[0] === '*', t = big || lit ? r.slice(1) : r;
    if (lit) { const m = fit(g, t, 80, 26, COL - 20, mf, -0.045), h = m.s * 1.18; if (i < k.rows.length - 1) y -= m.s * 0.25 - 4; g.fillStyle = MINT; g.fillRect(L - 4, y - m.s * 0.93, m.w + 20, h); g.fillStyle = ON; g.fillText(m.t, L + 6, y); g.fillStyle = TEXT; g.fillRect(28, y - m.s * 0.36, 24, 1); g.fillRect(25, y - m.s * 0.36 - 3, 7, 7); y -= m.s * 0.93 + 22; continue; }
    if (big) { const m = fit(g, t, 118, 40, COL, sf(500), -0.05); g.fillStyle = TEXT; g.fillText(m.t, L - m.s * 0.04, y); g.fillRect(28, y - m.s * 0.36, 24, 1); g.fillRect(25, y - m.s * 0.36 - 3, 7, 7); y -= m.s * 0.92 + 14; continue; }
    const you = k.bar.you, m = fit(g, t, 40, 24, COL, sf(500), -0.03), at = you ? m.t.search(new RegExp(`(^|[^a-z0-9])${you}([^a-z0-9]|$)`)) : -1; if (you && at >= 0) { const a = m.t.indexOf(you, at), x0 = L + g.measureText(m.t.slice(0, a)).width, w = g.measureText(you).width; g.fillStyle = MINT; g.fillRect(x0 - 4, y - m.s * 0.9, w + 7, m.s * 1.2); } g.fillStyle = TEXT; g.fillText(m.t, L, y); y -= 48; }
  // the machine: black metal standing on the page
  const block = () => { g.beginPath(); g.roundRect(F.x, F.y, F.w, F.h, 3); }; g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 46 * S; g.shadowOffsetX = 12 * S; g.shadowOffsetY = 20 * S; g.fillStyle = INK; block(); g.fill(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8 * S; g.shadowOffsetX = 2 * S; g.shadowOffsetY = 4 * S; g.fill(); g.restore();
  const metal = g.createLinearGradient(F.x, F.y, F.x + F.w * 0.5, F.y + F.h); metal.addColorStop(0, '#2E2E2B'); metal.addColorStop(0.3, '#1A1A18'); metal.addColorStop(1, INK); g.save(); block(); g.clip(); g.fillStyle = metal; g.fillRect(F.x, F.y, F.w, F.h); g.fillStyle = 'rgba(236,234,226,.42)'; g.fillRect(F.x, F.y, F.w, 1); g.fillStyle = 'rgba(236,234,226,.14)'; g.fillRect(F.x, F.y, 1, F.h); g.restore();
  // the bar: which chain, and who
  const b = k.bar, by = F.y + 33, x1 = F.x + F.pad + 4, x2 = F.x + F.w - F.pad - 2; let room = F.w - F.pad * 2 - 10;
  if (b.you) { g.font = sf(500)(21); g.letterSpacing = '-.3px'; const w = g.measureText(b.you).width; let x = x2; if (b.mark && MARKS[b.mark]) { x -= 20; g.save(); g.translate(x, by - 17); g.scale(20 / 16, 20 / 16); g.fillStyle = MINT; g.fill(new Path2D(MARKS[b.mark]), 'evenodd'); g.restore(); x -= 10; } g.fillStyle = MINT; g.fillRect(x - w - 12, by - 20, w + 12, 27); g.fillStyle = ON; g.fillText(b.you, x - w - 6, by); room -= x2 - x + w + 40; }
  const n = fit(g, b.left, 21, 16, b.soft ? room - 110 : room, sf(500), -0.012); if (b.lit) { g.fillStyle = MINT; g.fillRect(x1 - 2, by - 20, n.w + 12, 27); g.fillStyle = ON; g.fillText(n.t, x1 + 4, by); } else { g.fillStyle = TEXT; g.fillText(n.t, x1, by); } if (b.soft) { g.fillStyle = SOFT; g.fillText(b.soft, x1 + n.w + (b.lit ? 22 : 12), by); }
  // the window, set a little into the metal
  const wx = F.x + F.pad, wy = F.y + F.bar; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(wx, wy - 1, WIN.w, 1); g.fillStyle = 'rgba(236,234,226,.2)'; g.fillRect(wx, wy + WIN.h, WIN.w, 1); g.drawImage(o, wx, wy, WIN.w, WIN.h);
  await k.paint(q, WIN.w, WIN.h); if (alive()) g.drawImage(o, wx, wy, WIN.w, WIN.h);
}
const canShare = (f: File) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };
/** the window with the picture and everything you can do with it. It never posts anything by itself */
export function ShareSheet({ title, card, onClose, first }: { title: string; card: Card; onClose: () => void; first?: ReactNode }) {
  const [c, setC] = useState<HTMLCanvasElement | null>(null), file = useRef<File | null>(null), [can, setCan] = useState<{ share: boolean; copy: boolean } | null>(null), [said, setSaid] = useState(''), t = useRef(0), say = (s: string) => { setSaid(s); clearTimeout(t.current); t.current = window.setTimeout(() => setSaid(''), 3200); }, link = (BRAND.domain ? `https://${BRAND.domain}` : typeof location === 'undefined' ? '' : location.origin) + (card.path ?? '/'), text = `${card.text} ${link}`;
  // the file is made before anybody presses a button: phones only open their share sheet right after a tap
  useEffect(() => { if (!c) return; let on = true; void drawCard(c, card, () => on).then(() => c.toBlob((b) => { if (!on || !b) return; file.current = new File([b], card.file + '.png', { type: 'image/png' }); setCan({ share: canShare(file.current), copy: typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write }); }, 'image/png')).catch(() => { if (on) setSaid('The picture could not be drawn here.'); }); return () => { on = false; clearTimeout(t.current); }; }, [c, card]);
  const save = () => { const f = file.current; if (!f) return; const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('Picture saved.'); }, copyPic = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file.current! })]); say('Picture copied.'); } catch { say('This browser does not copy pictures. Save it instead.'); } }, copyText = async () => { try { await navigator.clipboard.writeText(text); say('Text copied.'); } catch { say('Copying is blocked in this browser.'); } };
  const send = async () => { try { await navigator.share({ files: [file.current!], text }); } catch (e) { if ((e as Error).name !== 'AbortError') say('Sharing did not work. Save the picture instead.'); } };
  return <Sheet title={title} onClose={onClose} wide><canvas ref={setC} className="shc" width={CARD_W} height={CARD_H} role="img" aria-label={card.text} /><p className="sht">{text}</p>
    <div className="shb">{first}{can?.share && <button className={'btn' + (first ? ' alt' : '')} onClick={send}>Share</button>}<button className={'btn' + (first || can?.share ? ' alt' : '')} disabled={!can} onClick={save}>Save picture</button>{can?.copy !== false && <button className="btn alt" disabled={!can} onClick={copyPic}>Copy picture</button>}<button className="btn alt" onClick={copyText}>Copy text</button></div>
    <p className="soft shs" role="status">{said || ('Nothing is posted by itself.')}</p></Sheet>;
}
/** without 3D: the finished picture of a plain Core, with the name written on its smooth band, along its slope */
async function flatCore(g: G, name: string, w: number, h: number) {
  const i = new Image(); i.src = '/poster/plain.webp'; await i.decode().catch(() => null); if (!i.naturalWidth) return; const pw = w * 1.04, ph = (pw * i.naturalHeight) / i.naturalWidth, x = (w - pw) / 2, y = (h - ph) / 2, o = document.createElement('canvas'); o.width = pw * S; o.height = ph * S;
  // the last bit of the floor fades out, so the picture has no edge
  const q = o.getContext('2d')!; q.drawImage(i, 0, 0, o.width, o.height); const m = q.createLinearGradient(0, o.height * 0.92, 0, o.height); m.addColorStop(0, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = m; q.fillRect(0, 0, o.width, o.height); g.drawImage(o, x, y, pw, ph);
  const mono = getComputedStyle(document.body).getPropertyValue('--f-mono') || 'monospace', s = pw * 0.055 * Math.min(1, 22 / name.length); g.save(); g.transform(1, 0.1, 0, 1, x + pw * 0.088, y + ph * 0.551); g.font = `400 condensed ${s}px ${mono}`; g.letterSpacing = '0px'; g.fillStyle = MINT; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, 0, 0); g.restore();
}
/** the card of the visitor’s own chain, with their own Core */
export function ShareCard({ name, block, onClose, launched }: { name: string; block: number; onClose: () => void; /** the coin that came with it */ launched?: { coin: string; ticker: string; art: Art } }) {
  const first = useRef(block), n = first.current, card = useMemo<Card>(() => ({
    rows: launched ? [`I started a chain`, `*${name}`, 'It runs right now.'] : ['I’m running a', 'blockchain called', `*${name}`, `Block ${num(n)}.`], path: launched ? `/c/${name}` : '/', text: launched ? `I started a chain called ${name}. It runs right now. Come and play.` : `I’m running a blockchain called ${name}. Block ${num(n)}.`, file: name, bar: { left: name, lit: true, soft: `block ${num(n)}` },
    paint: async (g, w, h) => { g.fillStyle = PAGE; g.fillRect(0, 0, w, h); const d = 2 / Math.min(2, devicePixelRatio || 1), i = await import('@/gl/portrait').then((m) => m.portrait(name, w * d, h * d, { ppu: 0.142, cx: 0.525, cy: 0.53 })).catch(() => null); if (i) g.drawImage(i, 0, 0, w, h); else await flatCore(g, name, w, h);
      // the picture of the coin, in its own small black frame
      if (launched) { const q = 168, x = w - q - 26, y = h - q - 26; g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 40; g.shadowOffsetX = 8; g.shadowOffsetY = 16; g.fillStyle = INK; g.fillRect(x - 9, y - 9, q + 18, q + 18); g.restore(); g.imageSmoothingEnabled = false; g.drawImage(artCanvas(launched.art), x, y, q, q); g.imageSmoothingEnabled = true; } },
  }), [name, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return <ShareSheet title="Share your chain" card={card} onClose={onClose} first={launched ? undefined : <Link className="btn" href={`/launch?name=${name}`}>Start it on Fork</Link>} />;
}
