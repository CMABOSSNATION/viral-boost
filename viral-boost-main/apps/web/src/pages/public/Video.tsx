import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useSeo } from '../../seo/useSeo';
import { YouTubeSlot } from '../../lib/ytdock';
import { usePlayer, type Track } from '../../lib/player';
import { ShareButton } from '../../components/ShareButton';
import { Download, Link2, Play, Spark } from '../../components/Icons';
import {
  CATS, REGIONS, ago, downloadFile, fileHref, streamHref, fmtBytes, fmtCount, fmtDuration, isVideoId, videoHref,
  type AuthorisedFile, type AuthorisedItem, type ChannelFull, type ChannelLite, type ListPage, type VideoFull, type VideoLite,
} from '../../lib/video';
import { ChannelCard, Problem, SectionHead, SkeletonGrid, VideoCard, VideoGrid, VideoShell, vbtn, vbtn2, vfield } from '../../components/VideoBits';
import NotFoundPage from './NotFound';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

// ───────────────────────────── Home ─────────────────────────────
interface Home { sections: { slug: string; label: string; regionLabel: string; videos: VideoLite[] }[]; creators: ChannelLite[]; recent: VideoLite[] }

export function VideoHome() {
  useSeo('/video');
  const q = useQuery({ queryKey: ['video-home'], queryFn: () => api<Home>('/video/home'), staleTime: 5 * 60_000 });
  const trending = q.data?.sections.find((s) => s.slug === 'trending');
  return (
    <VideoShell>
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 via-navy-900 to-vid-700/60 p-6 sm:p-10">
        <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-5xl">Viral Boost <span className="text-vid-400">Video</span></h1>
        <p className="mt-2 font-display text-xl font-bold sm:text-3xl">Discover. Watch. <span className="text-amber-300">Download</span> what is free to share.</p>
        <p className="mt-3 max-w-xl text-slate-200">Search YouTube from Uganda and around the world, watch with the official player, and download files that their owners have made free to share.</p>
        <div className="mt-5 flex flex-wrap gap-3"><Link to="/video/trending" className={vbtn}><Play width="1.1em" height="1.1em" />Start watching</Link><Link to="/video/download" className={vbtn2}><Link2 width="1.1em" height="1.1em" />Paste a link</Link></div>
      </section>

      {q.isPending && <div className="mt-8"><SkeletonGrid n={8} /></div>}
      {q.isError && <div className="mt-8"><Problem message={msg(q.error)} onRetry={() => q.refetch()} /></div>}
      {q.data && (<>
        {trending && <Section s={trending} fire />}
        {q.data.sections.filter((s) => s.slug !== 'trending').map((s) => <Section key={s.slug} s={s} />)}
        {q.data.recent.length > 0 && (<><SectionHead title="Recently discovered" sub="Videos our visitors have recently opened" /><VideoGrid videos={q.data.recent.slice(0, 8)} /></>)}
        {q.data.creators.length > 0 && (<><SectionHead title="Popular creators and channels" /><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{q.data.creators.map((c) => <ChannelCard key={c.id} c={c} />)}</div></>)}
      </>)}

      <p className="mt-6 text-sm text-slate-400">Follow along: <a className="font-semibold text-vid-400 underline" href="/video/feed.xml">Trending videos RSS feed</a></p>
      <SectionHead title="Top categories" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{CATS.map((c) => <Link key={c.slug} to={`/video/${c.slug}`} className={`grid h-24 place-items-center rounded-2xl bg-gradient-to-br ${c.tint} text-center font-display text-lg font-extrabold shadow-lg transition hover:scale-[1.02]`}>{c.label}</Link>)}</div>
      <div className="mt-10 rounded-2xl border border-white/10 bg-navy-800 p-5"><h2 className="flex items-center gap-2 font-display text-lg font-bold"><Download />About downloads</h2>
        <p className="mt-2 text-sm text-slate-300">YouTube videos are watched with YouTube&rsquo;s own player and are not downloaded from VIRAL BOOST. Downloads are offered for items that are free to share, such as Creative Commons and public-domain videos on Internet Archive and Wikimedia Commons. <Link className="font-semibold text-vid-400 underline" to="/video/download">Paste a link to check</Link>.</p></div>
    </VideoShell>
  );
}

function Section({ s, fire }: { s: Home['sections'][number]; fire?: boolean }) {
  const title = s.slug === 'trending' ? 'Trending videos' : s.slug === 'music' ? 'Popular music videos' : s.slug === 'technology' ? 'Technology and programming' : s.label;
  return (<><SectionHead title={`${fire ? '🔥 ' : ''}${title}`} sub={s.regionLabel} to={`/video/${s.slug}`} /><VideoGrid videos={s.videos.slice(0, 8)} /></>);
}

// ───────────────────────────── Category ─────────────────────────────
type ListRes = ListPage<VideoLite> & { slug: string; label: string; region: string; regionLabel: string };

/** /video/:seg is a category, or a bare video id that gets its full address. */
export function VideoSeg() {
  const { seg } = useParams(); const cat = CATS.find((c) => c.slug === seg);
  if (cat) return <VideoCategory slug={cat.slug} label={cat.label} />;
  if (isVideoId(seg)) return <VideoWatch bare />;
  return <NotFoundPage />;
}

function VideoCategory({ slug, label }: { slug: string; label: string }) {
  useSeo(`/video/${slug}`);
  const [region, setRegion] = useState('UG');
  const q = useInfiniteQuery({
    queryKey: ['video-list', slug, region], initialPageParam: '',
    queryFn: ({ pageParam }) => api<ListRes>(`/video/list/${slug}?region=${region}${pageParam ? `&page=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (l) => l.nextPageToken, staleTime: 5 * 60_000,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? []; const first = q.data?.pages[0];
  return (
    <VideoShell>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-slate-400"><Link to="/" className="hover:underline">Home</Link> / <Link to="/video" className="hover:underline">Video</Link> / <span aria-current="page">{label}</span></nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="font-display text-2xl font-extrabold sm:text-4xl">{slug === 'trending' ? 'Trending videos' : slug === 'music' ? 'Popular music videos' : slug === 'technology' ? 'Technology and programming videos' : `${label}${slug === 'african-videos' ? '' : ' videos'}`}</h1>
          {first && <p className="text-sm text-slate-400">{slug === 'african-videos' ? first.regionLabel : `Popular in ${first.regionLabel}`}</p>}</div>
        {slug !== 'african-videos' && <label className="text-sm"><span className="sr-only">Country</span><select value={region} onChange={(e) => setRegion(e.target.value)} className={`${vfield} !w-auto`}>{REGIONS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>}
      </div>
      <div className="mt-5">
        {q.isPending && <SkeletonGrid />}
        {q.isError && <Problem message={msg(q.error)} onRetry={() => q.refetch()} />}
        {q.data && items.length === 0 && <Problem message="No videos to show here right now. Try another country or check back soon." />}
        {items.length > 0 && <VideoGrid videos={items} />}
        {q.hasNextPage && <div className="mt-8 text-center"><button className={vbtn2} disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? 'Loading…' : 'Load more videos'}</button></div>}
        {q.isFetchNextPageError && <p role="alert" className="mt-4 text-center text-sm text-vid-400">{msg(q.error)}</p>}
      </div>
    </VideoShell>
  );
}

// ───────────────────────────── Search ─────────────────────────────
type SearchRes = { q: string; type: 'video' | 'channel'; items: (VideoLite | ChannelLite)[]; nextPageToken?: string };

export function VideoSearch() {
  const [sp, setSp] = useSearchParams(); const term = (sp.get('q') ?? '').trim();
  const order = sp.get('order') ?? 'relevance'; const category = sp.get('category') ?? ''; const region = sp.get('region') ?? 'UG'; const type = sp.get('type') === 'channel' ? 'channel' : 'video';
  useSeo('/video/search', { noindex: true, title: term ? `${term}: video search` : 'Search videos' });
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const q = useInfiniteQuery({
    queryKey: ['video-search', term, order, category, region, type], initialPageParam: '', enabled: term.length >= 2, staleTime: 10 * 60_000,
    queryFn: ({ pageParam }) => api<SearchRes>(`/video/search?q=${encodeURIComponent(term)}&order=${order}&category=${category}&region=${region}&type=${type}${pageParam ? `&page=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (l) => l.nextPageToken,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const sel = 'rounded-xl border border-white/15 bg-navy-800 px-3 py-2.5 text-sm text-white focus:border-vid-500 focus:outline-none';
  return (
    <VideoShell query={term}>
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{term ? <>Results for “{term}”</> : 'Search videos'}</h1>
      {term.length < 2 && <p className="mt-3 text-slate-300">Type at least two letters above to search YouTube videos and channels from Uganda and around the world.</p>}
      {term.length >= 2 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filters">
          <select aria-label="Show" value={type} onChange={(e) => set('type', e.target.value === 'channel' ? 'channel' : '')} className={sel}><option value="video">Videos</option><option value="channel">Channels</option></select>
          {type === 'video' && <select aria-label="Sort by" value={order} onChange={(e) => set('order', e.target.value === 'relevance' ? '' : e.target.value)} className={sel}><option value="relevance">Relevance</option><option value="date">Newest</option><option value="viewCount">Most viewed</option></select>}
          {type === 'video' && <select aria-label="Category" value={category} onChange={(e) => set('category', e.target.value)} className={sel}><option value="">All categories</option>{CATS.filter((c) => c.slug !== 'trending' && c.slug !== 'african-videos').map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}</select>}
          <select aria-label="Country" value={region} onChange={(e) => set('region', e.target.value === 'UG' ? '' : e.target.value)} className={sel}>{REGIONS.map(([c, n]) => <option key={c} value={c}>{n} first</option>)}<option value="WW">Worldwide</option></select>
        </div>
      )}
      <div className="mt-5" aria-live="polite">
        {q.isFetching && items.length === 0 && <SkeletonGrid />}
        {q.isError && <Problem message={msg(q.error)} onRetry={() => q.refetch()} />}
        {q.data && items.length === 0 && <Problem message={`No ${type === 'channel' ? 'channels' : 'videos'} found for “${term}”. Try different words.`} />}
        {type === 'video' && items.length > 0 && <VideoGrid videos={items as VideoLite[]} />}
        {type === 'channel' && items.length > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(items as ChannelLite[]).map((c) => <ChannelCard key={c.id} c={c} />)}</div>}
        {q.hasNextPage && <div className="mt-8 text-center"><button className={vbtn2} disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? 'Loading…' : 'Load more'}</button></div>}
      </div>
    </VideoShell>
  );
}

// ───────────────────────────── Watch ─────────────────────────────
interface WatchRes { video: VideoFull; channel: ChannelFull | null; related: VideoLite[]; category: string | null; download: { available: boolean; reason: string } }

export function VideoWatch({ bare = false }: { bare?: boolean }) {
  const { seg, id: pid, slug } = useParams(); const id = bare ? seg : pid; const nav = useNavigate();
  const q = useQuery({ queryKey: ['video-watch', id], enabled: isVideoId(id), queryFn: () => api<WatchRes>(`/video/watch/${id}`), staleTime: 5 * 60_000 });
  const v = q.data?.video; const path = v ? videoHref(v) : `/video/${id ?? ''}`;
  useSeo(path, { title: v ? `${v.title} | VIRAL BOOST Video` : 'Video', description: v ? `${v.title} by ${v.channelTitle}. ${v.description}`.replace(/\s+/g, ' ').slice(0, 200) : undefined, noindex: v ? v.description.trim().length < 100 || !v.embeddable : true });
  useEffect(() => { if (v && slug !== videoHref(v).split('/')[3]) nav(videoHref(v), { replace: true }); }, [v, slug, nav]);
  if (!isVideoId(id)) return <NotFoundPage />;
  const cat = CATS.find((c) => c.slug === q.data?.category);
  return (
    <VideoShell>
      {q.isPending && <div className="aspect-video animate-pulse rounded-2xl bg-navy-700" role="status" aria-label="Loading video" />}
      {q.isError && <Problem message={msg(q.error)} onRetry={() => q.refetch()} />}
      {v && q.data && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="mb-2 truncate text-sm text-slate-400"><Link to="/" className="hover:underline">Home</Link> / <Link to="/video" className="hover:underline">Video</Link>{cat && <> / <Link to={`/video/${cat.slug}`} className="hover:underline">{cat.label}</Link></>}</nav>
            <YouTubeSlot video={{ id: v.id, title: v.title, channel: v.channelTitle, path: videoHref(v) }} />
            <h1 className="mt-4 font-display text-xl font-extrabold leading-snug sm:text-2xl">{v.title}</h1>
            <p className="mt-1 text-sm text-slate-400">{v.views !== null && `${v.views.toLocaleString('en-US')} views · `}{ago(v.publishedAt)}{v.durationSec > 0 && ` · ${fmtDuration(v.durationSec)}`}{v.likes !== null && ` · ${fmtCount(v.likes)} likes`}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <ShareButton path={videoHref(v)} title={v.title} text="Watch on VIRAL BOOST Video" className={vbtn2} />
              <a className={vbtn2} href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
            </div>
            <DownloadPanel reason={q.data.download.reason} />
            {q.data.channel && <ChannelBox c={q.data.channel} />}
            <Description text={v.description} />
          </div>
          <aside aria-label="Related videos" className="min-w-0"><h2 className="mb-3 font-display text-lg font-bold">More videos</h2><div className="grid gap-5 min-[480px]:grid-cols-2 lg:grid-cols-1">{q.data.related.map((r) => <VideoCard key={r.id} v={r} />)}</div></aside>
        </div>
      )}
    </VideoShell>
  );
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false); if (!text.trim()) return null;
  return (<div className="mt-5 rounded-2xl bg-navy-800 p-4"><p className={`whitespace-pre-line break-words text-sm text-slate-200 ${open ? '' : 'line-clamp-4'}`}>{text}</p>
    {text.length > 240 && <button onClick={() => setOpen(!open)} className="mt-2 text-sm font-semibold text-vid-400">{open ? 'Show less' : 'Show more'}</button>}</div>);
}
function ChannelBox({ c }: { c: ChannelFull }) {
  return (<div className="mt-5 flex items-center gap-3 rounded-2xl border border-white/10 bg-navy-800 p-3"><div className="min-w-0 flex-1"><ChannelCard c={c} /></div><Link to={`/video/channel/${c.id}`} className={`${vbtn2} shrink-0 !px-4 !py-2 text-sm`}>View channel</Link></div>);
}
function DownloadPanel({ reason }: { reason: string }) {
  return (
    <section aria-label="Download" className="mt-5 rounded-2xl border border-white/10 bg-navy-800 p-4">
      <h2 className="flex items-center gap-2 font-display text-base font-bold"><Download />Download</h2>
      <p className="mt-1 text-sm text-slate-300">{reason}</p>
      <p className="mt-2 text-sm text-slate-300">To save a YouTube video for offline viewing, use the Download button in the official YouTube app (available in many countries). Have a link to something free to share? <Link to="/video/download" className="font-semibold text-vid-400 underline">Paste it here</Link>.</p>
    </section>
  );
}

// ───────────────────────────── Channel ─────────────────────────────
export function VideoChannel() {
  const { id } = useParams();
  const q = useInfiniteQuery({ queryKey: ['video-channel', id], initialPageParam: '', queryFn: ({ pageParam }) => api<ListPage<VideoLite> & { channel: ChannelFull }>(`/video/channel/${id}${pageParam ? `?page=${encodeURIComponent(pageParam)}` : ''}`), getNextPageParam: (l) => l.nextPageToken, staleTime: 5 * 60_000 });
  const c = q.data?.pages[0].channel; const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  useSeo(`/video/channel/${id}`, { title: c ? `${c.title}: videos and channel info | VIRAL BOOST Video` : 'Channel', description: c?.description.slice(0, 200), noindex: !c || c.description.trim().length < 100 || (c.videoCount ?? 0) < 5 });
  return (
    <VideoShell>
      {q.isPending && <SkeletonGrid n={4} />}
      {q.isError && <Problem message={msg(q.error)} onRetry={() => q.refetch()} />}
      {c && (<>
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-400"><Link to="/" className="hover:underline">Home</Link> / <Link to="/video" className="hover:underline">Video</Link> / <span aria-current="page">{c.title}</span></nav>
        <header className="flex items-center gap-4">{c.thumb && <img src={c.thumb} alt="" width={80} height={80} className="h-20 w-20 shrink-0 rounded-full object-cover" />}
          <div className="min-w-0"><h1 className="font-display text-2xl font-extrabold">{c.title}</h1><p className="text-sm text-slate-400">{[c.subscribers !== null && `${fmtCount(c.subscribers)} subscribers`, c.videoCount !== null && `${c.videoCount.toLocaleString('en-US')} videos`].filter(Boolean).join(' · ')}</p></div></header>
        {c.description && <Description text={c.description} />}
        <a className={`${vbtn2} mt-4`} href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noopener noreferrer">Open channel on YouTube</a>
        <SectionHead title="Recent videos" />
        {items.length === 0 ? <Problem message="No public videos to show for this channel." /> : <VideoGrid videos={items} />}
        {q.hasNextPage && <div className="mt-8 text-center"><button className={vbtn2} disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? 'Loading…' : 'Load more videos'}</button></div>}
      </>)}
    </VideoShell>
  );
}

// ───────────────────────────── Paste a link ─────────────────────────────
type Resolve = { kind: 'youtube' | 'youtube-channel'; path: string; message: string } | { kind: 'unsupported' | 'refused'; message: string } | { kind: 'authorised'; item: AuthorisedItem };

export function VideoDownload() {
  useSeo('/video/download');
  const nav = useNavigate(); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<Resolve | null>(null);
  const check = async (e: FormEvent) => {
    e.preventDefault(); if (!url.trim()) return; setBusy(true); setErr(''); setRes(null);
    try {
      const r = await api<Resolve>(`/video/resolve?url=${encodeURIComponent(url.trim())}`);
      if (r.kind === 'youtube' || r.kind === 'youtube-channel') { nav(r.path); return; }
      setRes(r);
    } catch (x) { setErr(msg(x)); } finally { setBusy(false); }
  };
  return (
    <VideoShell>
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Paste a video link</h1>
      <p className="mt-2 max-w-2xl text-slate-300">Paste a link to a YouTube video to watch it here, or to an Internet Archive or Wikimedia Commons item to download it when its owner has made it free to share.</p>
      <form onSubmit={check} className="mt-5 flex max-w-2xl flex-col gap-3 sm:flex-row">
        <label htmlFor="vl" className="sr-only">Video link</label>
        <input id="vl" type="url" inputMode="url" autoComplete="off" maxLength={500} required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={vfield} />
        <button className={`${vbtn} shrink-0`} disabled={busy}>{busy ? 'Checking…' : 'Check link'}</button>
      </form>
      <div className="mt-5 max-w-2xl" aria-live="polite">
        {err && <p role="alert" className="rounded-xl bg-vid-700/30 p-3 text-sm">{err}</p>}
        {res && (res.kind === 'unsupported' || res.kind === 'refused') && <p role="alert" className="rounded-xl border border-white/10 bg-navy-800 p-4 text-sm">{res.message}</p>}
        {res?.kind === 'authorised' && <ItemCard item={res.item} />}
      </div>
      <section className="mt-10 max-w-2xl text-sm text-slate-300"><h2 className="font-display text-lg font-bold text-white">What can be downloaded?</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5"><li>Internet Archive items marked Creative Commons or public domain (MP4 and MP3 files, with their sizes and resolutions).</li><li>Wikimedia Commons videos and audio, which are free-licensed.</li><li>YouTube videos are <b>not</b> downloaded here. Watch them with the official player.</li></ul>
        <p className="mt-3 flex items-center gap-2 text-slate-400"><Spark />Always credit the creator and follow the item&rsquo;s licence when you share a file.</p></section>
    </VideoShell>
  );
}

function ItemCard({ item }: { item: AuthorisedItem }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-navy-800 p-4">
      <div className="flex gap-3">{item.thumb && <img src={item.thumb} alt="" loading="lazy" width={96} height={72} className="h-[72px] w-24 shrink-0 rounded-lg object-cover" />}
        <div className="min-w-0"><h2 className="break-words font-display text-lg font-bold leading-snug">{item.title}</h2>{item.creator && <p className="text-sm text-slate-400">By {item.creator}</p>}
          <p className="mt-1 text-xs text-slate-300">Licence: {item.licenseUrl ? <a className="underline" href={item.licenseUrl} target="_blank" rel="noopener noreferrer">{item.license}</a> : item.license} · <a className="underline" href={item.pageUrl} target="_blank" rel="noopener noreferrer">Original page</a></p></div></div>
      <ul className="mt-4 space-y-2">{item.files.map((f) => <FileRow key={f.name} item={item} f={f} />)}</ul>
    </div>
  );
}

function fileTrack(item: AuthorisedItem, f: AuthorisedFile): Track {
  return { id: `file:${item.source}:${item.id}:${f.name}`, title: item.title, artist: item.creator ?? item.license, genre: '', duration: null, plays: 0, downloads: 0, createdAt: '', owner: null, cover: item.thumb,
    audio: streamHref(item, f), external: true, hasVideo: f.kind === 'video', download: fileHref(item, f) };
}

function FileRow({ item, f }: { item: AuthorisedItem; f: AuthorisedFile }) {
  const player = usePlayer(); const track = fileTrack(item, f); const isCurrent = player.current?.id === track.id;
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'handed' | 'error'>('idle'); const [pct, setPct] = useState<number | null>(0); const [done, setDone] = useState(0); const [err, setErr] = useState('');
  const go = async () => {
    setState('busy'); setErr(''); setPct(0); setDone(0);
    try { const r = await downloadFile(item, f, (d, t) => { setDone(d); setPct(t ? Math.min(100, Math.round((d / t) * 100)) : null); }); setState(r === 'saved' ? 'done' : 'handed'); }
    catch (x) { setErr(msg(x)); setState('error'); }
  };
  return (
    <li className="rounded-xl bg-navy-900 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm"><span className="mr-2 rounded-md bg-vid-600 px-2 py-0.5 text-xs font-bold">{f.format}</span>{f.height ? `${f.height}p · ` : ''}{fmtBytes(f.size)}<span className="block truncate text-xs text-slate-400">{f.name}</span></div>
        <span className="flex flex-wrap gap-2">
          <button onClick={() => player.play(track, [track], 'audio')} className={`${vbtn2} !px-4 !py-2 text-sm`} aria-label={`Listen to ${f.format} file`}>{isCurrent && player.playing && player.mode === 'audio' ? 'Pause' : 'Listen'}</button>
          {f.kind === 'video' && <button onClick={() => player.play(track, [track], 'video')} className={`${vbtn2} !px-4 !py-2 text-sm`}>Watch</button>}
        <button onClick={go} disabled={state === 'busy'} className={`${vbtn} !px-4 !py-2 text-sm`}><Download width="1.1em" height="1.1em" />{state === 'busy' ? 'Downloading…' : state === 'done' ? 'Download again' : 'Download'}</button></span>
      </div>
      {state === 'busy' && (<div className="mt-2" role="status"><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-vid-500 transition-all" style={{ width: pct === null ? '35%' : `${pct}%` }} /></div><p className="mt-1 text-xs text-slate-400">{pct === null ? fmtBytes(done) : `${pct}% · ${fmtBytes(done)}`}</p></div>)}
      {state === 'done' && <p className="mt-2 text-xs text-emerald-300">Saved to your device.</p>}
      {state === 'handed' && <p className="mt-2 text-xs text-slate-300">This is a large file, so your browser is downloading it and will show its own progress.</p>}
      {state === 'error' && <p role="alert" className="mt-2 text-xs text-vid-400">{err}</p>}
    </li>
  );
}
