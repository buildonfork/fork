'use client';
import { useEffect, useMemo, useRef, useState } from 'react'; import { BRAND } from '@/lib/brand'; import { Sheet } from '@/star/me'; import { appSvg, blockSvg, CARD, count, madeBy, type CardApp, type CardBlock } from './block-card';
const MARK = '/brand/mark-small-96.png', same = (b: CardBlock) => [b.chain, b.n, b.hash, b.maker, b.name, b.app?.name, b.app?.idea].join();
/** the picture on the page. It draws itself once */
export default function BlockCard({ b }: { b: CardBlock }) {
  const k = same(b), svg = useMemo(() => blockSvg(b, MARK, 'bc'), [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="bcbox" key={b.hash} data-draw role="img" aria-label={b.app ? `Block ${count(b.n)} brought ${b.app.name} into the chain. The idea: ${b.app.idea}` : `Block ${count(b.n)}, made by ${madeBy(b)}. A road that splits in two under a big moon.`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
/** the same picture as a file, made in this browser */
async function png(draw: (mark: string) => string, name: string): Promise<File> {
  const mark = await fetch(MARK).then((r) => r.blob()).then((f) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); })).catch(() => '');
  const url = URL.createObjectURL(new Blob([draw(mark)], { type: 'image/svg+xml' })), i = new Image(); try { i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = CARD.width * 2; c.height = CARD.height * 2; c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); const f = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); if (!f) throw new Error('no picture'); return new File([f], name, { type: 'image/png' }); } finally { URL.revokeObjectURL(url); }
}
const canShare = (f: File) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };
type Pic = { title: string; alt: string; text: string; link: string; file: string; draw: (mark: string) => string };
export function BlockShare({ b, mine, onClose }: { b: CardBlock; mine: boolean; onClose: () => void }) {
  const where = b.holders ? 'the Fork chain' : b.chain, text = b.app ? `${b.app.name} came into ${where} in block ${count(b.n)}. The idea: “${b.app.idea}”` : mine ? `I made block ${count(b.n)} of ${where}, in my browser.` : b.maker ? `Block ${count(b.n)} of ${where}, made by ${madeBy(b)} in a browser.` : `Block ${count(b.n)} of ${where}.`;
  return <Share p={{ title: `Share block ${count(b.n)}`, alt: `Block ${count(b.n)}, ${b.app ? `with ${b.app.name}` : `made by ${madeBy(b)}`}`, text, link: `/c/${b.chain}/block/${b.n}`, file: `${b.chain}-block-${b.n}.png`, draw: (mark) => blockSvg(b, mark) }} onClose={onClose} />;
}
export function AppShare({ a, text, link, onClose }: { a: CardApp; text: string; link: string; onClose: () => void }) { return <Share p={{ title: `Share ${a.name}`, alt: `${a.name}. The idea: ${a.idea}`, text, link, file: `${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, draw: (mark) => appSvg(a, mark) }} onClose={onClose} />; }
/** everything you can do with the picture. Nothing is ever posted by itself */
function Share({ p, onClose }: { p: Pic; onClose: () => void }) {
  const [f, setF] = useState<{ file: File; url: string; share: boolean } | null>(null), [said, setSaid] = useState(''), t = useRef(0), first = useRef(p), say = (s: string) => { setSaid(s); clearTimeout(t.current); t.current = window.setTimeout(() => setSaid(''), 3200); };
  const { text, title, alt } = p, link = (BRAND.domain ? `https://${BRAND.domain}` : location.origin) + p.link;
  // made before anybody presses a button: phones only open their share sheet right after a tap
  useEffect(() => { let on = true, url = ''; png(first.current.draw, first.current.file).then((file) => { if (!on) return; url = URL.createObjectURL(file); setF({ file, url, share: canShare(file) }); }).catch(() => { if (on) setSaid('The picture could not be drawn here.'); }); return () => { on = false; clearTimeout(t.current); if (url) URL.revokeObjectURL(url); }; }, []);
  const send = async () => { try { await navigator.share({ files: [f!.file], text: `${text} ${link}` }); } catch (e) { if ((e as Error).name !== 'AbortError') say('That did not work. Save the picture instead.'); } }, save = () => { const a = document.createElement('a'); a.href = f!.url; a.download = f!.file.name; a.click(); say('Picture saved.'); }, copy = async () => { try { await navigator.clipboard.writeText(link); say('Link copied. The picture shows up with it.'); } catch { say(link); } };
  return <Sheet title={title} onClose={onClose} wide><div className="bcbox bcshare">{f && <img src={f.url} alt={alt} />}</div><p className="sht">{text}</p>
    <div className="shb bcbtns">{f?.share && <button className="btn" onClick={() => void send()}>Share</button>}<button className={'btn' + (f?.share ? ' alt' : '')} disabled={!f} onClick={save}>Save picture</button><button className="btn alt" onClick={() => void copy()}>Copy link</button><a className="btn alt" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`}>Post on X</a></div><p className="soft shs" role="status">{said || 'Nothing is posted by itself. You send it.'}</p></Sheet>;
}
