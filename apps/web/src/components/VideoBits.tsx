import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CATS, addRecent, ago, clearRecent, fmtCount, fmtDuration, getRecent, videoHref, type ChannelLite, type VideoLite } from '../lib/video';
import { Chevron, Eye } from './Icons';

export const vbtn = 'inline-flex items-center justify-center gap-2 rounded-full bg-vid-600 px-5 py-3 text-[15px] font-semibold text-white shadow-lg shadow-vid-600/25 transition hover:bg-vid-700 active:scale-[0.99] disabled:opacity-60';
export const vbtn2 = 'inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 py-3 text-[15px] font-semibold text-white transition hover:bg-white/10 active:scale-[0.99] disabled:opacity-60';
export const vfield = 'w-full rounded-xl border border-white/15 bg-navy-800 px-3.5 py-3 text-white placeholder:text-slate-400 focus:border-vid-500 focus:outline-none focus:ring-4 focus:ring-vid-500/20';

/** The dark Viral Boost Video frame: search, category chips and the YouTube attribution every page needs. */
export function VideoShell({ children, query = '' }: { children: ReactNode; query?: string }) {
  return (
    <div className="dark bg-navy-950 text-slate-100">
      <div className="wrap pb-2 pt-5">
        <SearchBar initial={query} />
        <nav aria-label="Video categories" className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {CATS.map((c) => <Link key={c.slug} to={`/video/${c.slug}`} className="shrink-0 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold hover:bg-vid-600/80">{c.label}</Link>)}
        </nav>
      </div>
      <div className="wrap min-h-[55vh] py-4">{children}</div>
      <div className="border-t border-white/10">
        <p className="wrap py-5 text-xs text-slate-400">
          Video information and playback come from YouTube, through the official YouTube API Services and the official YouTube player. By watching here you agree to the{' '}
          <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms of Service</a> and the{' '}
          <a className="underline" href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a>.
          VIRAL BOOST is not affiliated with or endorsed by YouTube or Google.
        </p>
      </div>
    </div>
  );
}

export function SearchBar({ initial = '' }: { initial?: string }) {
  const nav = useNavigate(); const [q, setQ] = useState(initial); const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setQ(initial), [initial]);
  useEffect(() => setRecent(getRecent()), [initial]);
  const go = (term: string) => { const t = term.trim(); if (t.length < 2) return; addRecent(t); setRecent(getRecent()); nav(`/video/search?q=${encodeURIComponent(t)}`); };
  return (
    <div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); go(q); }} className="flex items-center gap-2 rounded-full bg-white p-1.5 shadow-lg">
        <label htmlFor="vq" className="sr-only">Search YouTube videos, artists or topics</label>
        <input id="vq" type="search" enterKeyHint="search" autoComplete="off" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search YouTube videos, artists or topics…"
          className="min-w-0 flex-1 rounded-full bg-transparent px-4 py-2.5 text-slate-900 placeholder:text-slate-500 focus:outline-none" />
        <button type="submit" className="shrink-0 rounded-full bg-vid-600 px-5 py-2.5 font-semibold text-white hover:bg-vid-700">Search</button>
      </form>
      {recent.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-400">Recent:</span>
          {recent.slice(0, 5).map((r) => <button key={r} type="button" onClick={() => go(r)} className="max-w-[10rem] truncate rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">{r}</button>)}
          <button type="button" onClick={() => { clearRecent(); setRecent([]); }} className="text-slate-400 underline">Clear</button>
        </p>
      )}
    </div>
  );
}

export function VideoCard({ v }: { v: VideoLite }) {
  return (
    <article className="min-w-0">
      <Link to={videoHref(v)} className="group block" aria-label={`Watch ${v.title}`}>
        <span className="relative block aspect-video overflow-hidden rounded-2xl bg-navy-800">
          <img src={v.thumb} alt="" loading="lazy" decoding="async" width={480} height={360} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
          {v.durationSec > 0 && <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-semibold">{fmtDuration(v.durationSec)}</span>}
        </span>
        <h3 className="mt-2 line-clamp-2 text-[15px] font-bold leading-snug group-hover:text-vid-400">{v.title}</h3>
      </Link>
      <p className="mt-1 truncate text-sm text-slate-300"><Link to={`/video/channel/${v.channelId}`} className="hover:underline">{v.channelTitle}</Link></p>
      <p className="text-xs text-slate-400">{v.views !== null ? `${fmtCount(v.views)} views · ` : ''}{ago(v.publishedAt)}</p>
    </article>
  );
}

export function VideoGrid({ videos, className = '' }: { videos: VideoLite[]; className?: string }) {
  return <div className={`grid grid-cols-1 gap-x-4 gap-y-6 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${className}`}>{videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>;
}

export function SkeletonGrid({ n = 8 }: { n?: number }) {
  return <div role="status" aria-label="Loading videos" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: n }, (_, i) => <div key={i} className="animate-pulse"><div className="aspect-video rounded-2xl bg-navy-700" /><div className="mt-3 h-4 w-5/6 rounded bg-navy-700" /><div className="mt-2 h-3 w-1/2 rounded bg-navy-800" /></div>)}</div>;
}

export function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-navy-800 p-6 text-center">
      <p className="font-semibold">{message}</p>
      <div className="mt-4 flex justify-center gap-3">
        {onRetry && <button onClick={onRetry} className={vbtn}>Try again</button>}
        <Link to="/video" className={vbtn2}>Video home</Link>
      </div>
    </div>
  );
}

export function SectionHead({ title, sub, to }: { title: string; sub?: string; to?: string }) {
  return (
    <div className="mb-4 mt-8 flex items-end justify-between gap-3">
      <div className="min-w-0"><h2 className="font-display text-xl font-extrabold sm:text-2xl">{title}</h2>{sub && <p className="text-sm text-slate-400">{sub}</p>}</div>
      {to && <Link to={to} className="shrink-0 text-sm font-semibold text-vid-400 hover:underline">See all <Chevron width="1em" height="1em" className="inline" /></Link>}
    </div>
  );
}

export function ChannelCard({ c }: { c: ChannelLite }) {
  return (
    <Link to={`/video/channel/${c.id}`} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-navy-800 p-3 hover:border-vid-500/60">
      {c.thumb ? <img src={c.thumb} alt="" loading="lazy" width={56} height={56} className="h-14 w-14 shrink-0 rounded-full object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-full bg-navy-700" />}
      <span className="min-w-0"><span className="block truncate font-bold">{c.title}</span>
        <span className="flex items-center gap-1 text-xs text-slate-400"><Eye width="1em" height="1em" />{c.subscribers !== null ? `${fmtCount(c.subscribers)} subscribers` : 'Channel'}</span></span>
    </Link>
  );
}
