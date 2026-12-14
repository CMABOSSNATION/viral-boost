import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { fmtCount, videoHref, type VideoLite } from '../lib/video';
import { Play } from './Icons';

function VideoIcon({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="shrink-0 drop-shadow-[0_8px_14px_rgba(217,4,41,.35)]">
      <rect x="2" y="2" width="52" height="52" rx="16" fill="#d90429" /><rect x="11" y="16" width="34" height="24" rx="7" fill="#fff" /><path d="M24.5 22.5v11l9.5-5.5z" fill="#d90429" />
    </svg>
  );
}

/** Hero shortcut to the Video Hub, same shape as the Music, Market and Gigs chips. */
export function VideoChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-vid-600/25 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-vid-600/60 dark:border-white/10 dark:bg-white/5">
      <VideoIcon />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Video</span><span className="block text-xs text-slate-600 dark:text-slate-300">Search. Watch. Discover.</span></span>
      <Play className="text-vid-600 transition group-hover:translate-x-0.5 dark:text-vid-400" />
    </Link>
  );
}

/** Home-page card with today's trending videos in Uganda. If YouTube is unavailable it shows the plain invitation, never made-up videos. */
export function VideoSpotlight({ to }: { to: string }) {
  const q = useQuery({ queryKey: ['video-teaser'], staleTime: 5 * 60_000, queryFn: () => api<{ label: string; videos: VideoLite[] }>('/video/teaser') });
  const vids = q.data?.videos ?? [];
  return (
    <section aria-labelledby="video-card" className="rounded-3xl border border-vid-600/20 bg-gradient-to-br from-vid-500/10 via-white/60 to-navy-700/10 p-4 shadow-card dark:border-white/10 dark:from-vid-500/15 dark:via-transparent dark:to-navy-700/30 lg:col-span-2">
      <div className="flex items-center gap-3">
        <VideoIcon />
        <div className="min-w-0 flex-1"><h2 id="video-card" className="font-display text-lg font-extrabold">Viral Boost Video</h2><p className="text-xs text-slate-600 dark:text-slate-300">{vids.length ? q.data?.label : 'Search YouTube, watch with the official player, discover what Uganda is watching.'}</p></div>
        <Link to={to} className="shrink-0 rounded-xl bg-vid-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-vid-700">Open</Link>
      </div>
      {vids.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {vids.map((v) => (
            <li key={v.id} className="min-w-0">
              <Link to={videoHref(v)} className="group block" aria-label={`Watch ${v.title}`}>
                <span className="block aspect-video overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800"><img src={v.thumb} alt="" loading="lazy" decoding="async" width={480} height={360} className="h-full w-full object-cover transition group-hover:scale-105" /></span>
                <b className="mt-1.5 line-clamp-2 block text-[13px] leading-snug">{v.title}</b>
                <span className="block truncate text-xs text-slate-500">{v.channelTitle}{v.views !== null ? ` · ${fmtCount(v.views)} views` : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs"><Link className="font-semibold text-vid-600 hover:underline dark:text-vid-400" to="/video/music">Music</Link><Link className="font-semibold text-vid-600 hover:underline dark:text-vid-400" to="/video/comedy">Comedy</Link><Link className="font-semibold text-vid-600 hover:underline dark:text-vid-400" to="/video/sports">Sports</Link><Link className="font-semibold text-vid-600 hover:underline dark:text-vid-400" to="/video/african-videos">African videos</Link><a className="text-slate-500 hover:underline" href="/video/feed.xml">RSS feed</a></p>
    </section>
  );
}
