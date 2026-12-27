'use client';
import './this.css'; import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'; import Link from 'next/link'; import { useRouter } from 'next/navigation';
import { Dialog, State, Warn, useTick } from './parts'; import { PostFlight, flown } from './post-flight'; import { PostCard } from './post-card'; import { ago } from '@/lib/chains';
import { FROM, ask, firstHash, forkPost, peek, postId, tweetOf, useWall, wall, type Card, type Post, type WallNow } from '@/lib/this';

const HOW = 'Paste a link to a post on X. The post becomes block 1 of its own small chain.', QUIET: [string, string] = ['#ABA89E', '#ECEAE2'], sleep = (ms: number) => new Promise((k) => setTimeout(k, ms));

// ---- the field
type Air = { post: Post | null; colors: [string, string]; name: string; slug: string; hash: string };
/** paste a link, and watch the post become block 1 */
export function ForkField({ id = 'post' }: { id?: string }) {
  const router = useRouter(), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), [air, setAir] = useState<Air | null>(null), field = useRef<HTMLInputElement>(null), on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  const go = async () => {
    if (busy) return; setBad(''); if (!url.trim()) { field.current?.focus(); return; } if (!postId(url)) { setBad('This is not a link to a post on X.'); field.current?.focus(); return; } setBusy(true); let open = true;
    let there = false; const show = (post: Post | null) => { if (open && on.current) setAir({ post, colors: QUIET, name: '', slug: '', hash: '' }); };
    // the post is there in a moment. If X takes longer, an empty sheet comes first
    const shown = peek(url).then((post) => { there = true; show(post); return post; }), late = setTimeout(() => { if (!there) show(null); }, 700);
    try {
      const made = await forkPost(url), [post, t] = await Promise.all([shown, tweetOf(made.slug)]); let hash = ''; for (let i = 0; i < 20 && !hash; i++) { hash = await firstHash(made.slug); if (!hash) await sleep(400); }
      clearTimeout(late); if (!on.current) return; const p = post ?? (t && !t.gone ? t : null); if (!hash || !p) { router.push(`/c/${made.slug}`); return; } setAir({ post: p, colors: t?.colors ?? QUIET, name: made.name, slug: made.slug, hash }); router.prefetch(`/c/${made.slug}`);
    } catch (e) { open = false; clearTimeout(late); if (!on.current) return; setAir(null); setBusy(false); setBad((e as Error).message); setTimeout(() => field.current?.focus(), 0); }
  };
  return <><form className="tf" onSubmit={(e) => { e.preventDefault(); void go(); }} noValidate><label className="sr" htmlFor={id}>Link to a post on X</label><input ref={field} id={id} type="url" inputMode="url" className="mono" placeholder="Link to a post on X" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={url} aria-invalid={!!bad || undefined} aria-describedby={bad ? id + '-bad' : undefined} readOnly={busy} onChange={(e) => { setUrl(e.target.value); setBad(''); }} /><button className="btn" aria-busy={busy || undefined}>Fork this</button></form>
    {bad && <p className="tf-bad" id={id + '-bad'} role="alert"><Warn /><span>{bad}</span></p>}
    {air && <PostFlight post={air.post} colors={air.colors} name={air.name} hash={air.hash} stay done={() => { flown(air.slug); router.push(`/c/${air.slug}`); }} />}</>;
}

// ---- where it comes from, and how it goes away
/** the sentence that stands on every page with a post. slug '' = a page with many posts, then the window asks which one */
export function MadeFrom({ slug = '' }: { slug?: string }) { const [open, set] = useState(false); return <p className="tm small"><span>{FROM}</span> <button className="link" onClick={() => set(true)}>Ask us to remove it</button>{open && <Removal slug={slug} onClose={() => set(false)} />}</p>; }
/** the chain of a post, looked for on all pages of the wall. Nothing is made here */
async function chainOf(link: string): Promise<string> { const own = link.match(/\/c\/([a-z0-9-]+)/)?.[1]; if (own) return own; const id = postId(link); if (!id) throw new Error('This is not a link to a post on X.'); for (let at = 0, i = 0; i < 40; i++) { const w = await wall(at), c = w.list.find((x) => !x.tweet.gone && x.tweet.id === id); if (c) return c.slug; if (!w.next) break; at = w.next; } throw new Error('There is no chain made from this post.'); }
function Removal({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [link, setLink] = useState(''), [text, setText] = useState(''), [from, setFrom] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), [sent, setSent] = useState(false);
  const go = async () => { if (busy) return; if (!slug && !link.trim()) { setBad('Which post is it? Paste its link.'); return; } if (!text.trim()) { setBad('Write what is wrong.'); return; } if (!from.trim()) { setBad('Write how we can reach you.'); return; } setBusy(true); setBad(''); try { await ask(slug || (await chainOf(link)), text.trim(), from.trim()); setSent(true); } catch (e) { setBad((e as Error).message); } finally { setBusy(false); } };
  return <Dialog title="Ask us to remove it" onClose={onClose}>{sent ? <div className="tr"><p role="status">We got it. A person reads it.</p><button className="btn" autoFocus onClick={onClose}>Close</button></div> : <form className="tr" noValidate onSubmit={(e) => { e.preventDefault(); void go(); }}>
    {!slug && <label>Link to the post<input data-first className="field" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>}
    <label>What is wrong?<textarea data-first={slug ? true : undefined} className="field" rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></label>
    <label>How can we reach you?<input className="field" maxLength={100} value={from} placeholder="Email or @name on X" onChange={(e) => setFrom(e.target.value)} /></label>
    {bad && <p className="tf-bad" role="alert"><Warn /><span>{bad}</span></p>}<button className="btn" aria-busy={busy || undefined}>Send</button></form>}</Dialog>;
}

// ---- the wall
function One({ c, fresh }: { c: Card; fresh?: boolean }) {
  return <li className="tw" data-slug={c.slug} data-new={fresh || undefined} style={{ '--a': c.tweet.colors[0], '--b': c.tweet.colors[1] } as CSSProperties}><PostCard post={c.tweet} colors={c.tweet.colors} />
    <div className="tw-foot"><Link href={`/c/${c.slug}`} className="tw-name"><b>{c.name}</b> <span className="mono">{c.ticker}</span></Link><span className="soft tw-ago">{ago(c.at)}</span><span className="tw-sides"><span><i style={{ background: 'var(--a)' }} />{c.tweet.sides[0]}</span><span>{c.tweet.sides[1]}<i style={{ background: 'var(--b)' }} /></span></span></div></li>;
}
/** when a new post comes in, the others make room for it: each one glides from where it was */
function Posts({ list, fresh }: { list: Card[]; fresh: Set<string> }) {
  const ref = useRef<HTMLUListElement>(null), was = useRef(new Map<string, [number, number]>()), top = list[0]?.slug;
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return; const now = new Map<string, [number, number]>(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; for (const li of el.children as HTMLCollectionOf<HTMLElement>) { const k = li.dataset.slug!, a: [number, number] = [li.offsetLeft, li.offsetTop], o = was.current.get(k); now.set(k, a); if (o && !calm && (o[0] !== a[0] || o[1] !== a[1]) && Math.abs(o[1] - a[1]) < 1600) li.animate([{ transform: `translate(${o[0] - a[0]}px,${o[1] - a[1]}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,0,.05,1)' }); } was.current = now;
  }, [top, list.length]);
  return <ul className="tws" ref={ref}>{list.map((c) => <One key={c.slug} c={c} fresh={fresh.has(c.slug)} />)}</ul>;
}
const Away = ({ w }: { w: WallNow }) => <State kind="error" title="The posts can’t be reached." text="Our server does not answer right now. This page tries again by itself." action={<button className="btn alt" onClick={() => void w.now()}>Try now</button>} />;
export function ThisPage() {
  const w = useWall(), [more, setMore] = useState(false), [bad, setBad] = useState(''); useTick(20000);
  const older = useCallback(async () => { setMore(true); setBad(''); try { await w.more(); } catch (e) { setBad((e as Error).message); } finally { setMore(false); } }, [w]);
  if (w.state === 'none') return <div className="wrap page"><State top kind="empty" title="Posts can’t be forked right now." text="All chains are still here." action={<Link className="btn" href="/chains">See all chains</Link>} /></div>;
  return <div className="wrap page th"><section className="th-top"><h1>Fork this.</h1><p className="lead">{HOW}</p><ForkField />{w.bot && <p className="soft th-bot">On X: reply <b>fork this @{w.bot}</b> under any post.</p>}</section>
    <section className="th-wall" aria-label="Forked posts">{w.state === 'wait' ? <ul className="tws" aria-hidden>{[0, 1, 2].map((i) => <li key={i} className="tw tw-wait" />)}</ul> : w.state === 'off' ? <Away w={w} /> : !w.list.length ? <p className="lead">No post has been forked yet.</p> : <><MadeFrom /><Posts list={w.list} fresh={w.fresh} />{bad && <p className="tf-bad" role="alert"><Warn /><span>{bad}</span></p>}{w.next > 0 && <button className="btn alt th-more" aria-busy={more || undefined} onClick={() => { if (!more) void older(); }}>Show more</button>}</>}</section></div>;
}
/** the front page: the field and the three newest posts. Nothing at all while it is closed on the server */
export function HomeThis(): ReactNode {
  const w = useWall(3); useTick(20000); if (w.state !== 'on') return null;
  return <section className="wrap sec ht" id="this"><div className="ht-top"><div className="hang"><h2>Fork a post.</h2><p className="lead">{HOW}</p></div><div className="ht-do"><ForkField id="post-home" /></div></div>{w.list.length > 0 && <><Posts list={w.list.slice(0, 3)} fresh={w.fresh} /><div className="ht-end"><MadeFrom /><Link className="link" href="/this">See all posts</Link></div></>}</section>;
}
