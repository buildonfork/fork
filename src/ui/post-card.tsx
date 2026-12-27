'use client';
import './post-card.css'; import { useState, type CSSProperties } from 'react';
import type { Post } from '@/lib/this';
/** The post a chain was made of, as a quiet object in our own look. Its words come from strangers: only ever as text. The pictures are loaded from X, never copied to us */
export type PostLike = Partial<Post> & { gone?: boolean; colors?: readonly string[] };
const when = (t: number) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}${/* of very old posts X only tells the day */ t % 864e5 ? `, ${d.toISOString().slice(11, 16)} UTC` : ''}`; };
const onX = (u?: string) => (u && /^https:\/\/(x|twitter)\.com\//.test(u) ? u : ''), fromX = (u: string) => u.startsWith('https://pbs.twimg.com/'), isColor = (c?: string) => !!c && /^#[0-9a-f]{6}$/i.test(c);
function Pic({ src }: { src: string }) { const [bad, setBad] = useState(false); /* eslint-disable-next-line @next/next/no-img-element */ return bad ? null : <img src={src} alt="Picture in the post" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBad(true)} />; }
export function PostCard({ post, colors, big }: { post: PostLike; /** the two sides of the chain */ colors?: readonly string[]; big?: boolean }) {
  const c = colors ?? post.colors, two = c?.length === 2 && c.every(isColor) ? c : null, look = two ? ({ '--a': two[0], '--b': two[1] } as CSSProperties) : undefined, link = onX(post.url), text = post.text ?? '', pics = (post.pics ?? []).filter(fromX).slice(0, 2), n = [...text].length, time = post.time ? when(post.time) : '';
  if (post.gone) return <article className="pcard" data-big={big || undefined} data-gone style={look}><p className="pcard-gone">The post was removed. Block 1 still has its fingerprint.</p></article>;
  return <article className="pcard" data-big={big || undefined} data-len={n < 60 ? 's' : n < 180 ? 'm' : n < 500 ? 'l' : 'xl'} style={look}>
    <header><b dir="auto">{post.author}</b><span className="mono">@{post.handle}</span></header>
    {text && <p className="pcard-text" dir="auto">{text}</p>}
    {pics.length > 0 && <div className="pcard-pics" data-n={pics.length}>{pics.map((p) => <Pic key={p} src={p} />)}</div>}
    {post.cut && <p className="pcard-cut">The rest is on X</p>}
    <footer>{time && <time dateTime={new Date(post.time!).toISOString()}>{time}</time>}{link && <a className="link" href={link} target="_blank" rel="noopener noreferrer nofollow">Read it on X</a>}</footer>
  </article>;
}
