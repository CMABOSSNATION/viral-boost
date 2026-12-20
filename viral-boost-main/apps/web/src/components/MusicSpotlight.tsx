import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { fmtCount, type Track } from '../lib/player';
import { MusicIcon } from './MusicIcon';
import { Gift, Play } from './Icons';

/** Top of the first screen: a Music shortcut with this week's most-played songs. Works with no account: each song opens its own page where anyone can listen, download and gift. */
export function MusicChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-brand-500/20 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-brand-500/50 dark:border-white/10 dark:bg-white/5">
      <MusicIcon size={44} live />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Free music</span><span className="block text-xs text-slate-600 dark:text-slate-300">Listen, download &amp; gift artists</span></span>
      <Play className="text-brand-600 transition group-hover:translate-x-0.5 dark:text-brand-400" />
    </Link>
  );
}

export function MusicSpotlight({ libraryTo }: { libraryTo: string }) {
  const q = useQuery({ queryKey: ['music-home'], staleTime: 60_000, queryFn: () => api<{ trending: Track[] }>('/music/home') });
  const tracks = q.data?.trending.slice(0, 4) ?? [];
  return (
    <section aria-labelledby="music-spot" className="overflow-hidden rounded-3xl border border-brand-500/15 bg-gradient-to-br from-brand-500/10 via-white/60 to-sun-500/10 p-4 shadow-card dark:border-white/10 dark:from-brand-500/15 dark:via-transparent dark:to-sun-500/10">
      <div className="flex items-center gap-3">
        <MusicIcon size={52} live />
        <div className="min-w-0 flex-1"><h2 id="music-spot" className="font-display text-lg font-extrabold">Music</h2><p className="text-xs text-slate-600 dark:text-slate-300">Trending this week. Free to stream and download.</p></div>
        <Link to={libraryTo} className="shrink-0 rounded-xl bg-boost-btn px-3.5 py-2 text-sm font-semibold text-white">Open</Link>
      </div>
      <ul className="mt-3 space-y-1.5">
        {q.isLoading && Array.from({ length: 3 }).map((_, i) => <li key={i} className="h-12 animate-pulse rounded-xl bg-ink/5 dark:bg-white/5" aria-hidden="true" />)}
        {tracks.map((t, i) => (
          <li key={t.id}>
            <Link to={`/song/${t.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/70 dark:hover:bg-white/5">
              <span className="w-5 text-center text-xs font-bold tabular-nums text-slate-500">{i + 1}</span>
              {t.cover ? <img src={t.cover} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <MusicIcon size={40} />}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{t.title}</span><span className="block truncate text-xs text-slate-500">{t.artist} · {fmtCount(t.plays)} plays</span></span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-500/10 px-2.5 py-1 text-xs font-semibold text-brand-600 dark:text-brand-400"><Gift width="1em" height="1em" />Gift</span>
            </Link>
          </li>
        ))}
        {q.isSuccess && !tracks.length && <li className="p-2 text-sm text-slate-500">New songs are on the way. Check back soon.</li>}
      </ul>
      <p className="mt-3 flex gap-4 text-sm font-semibold"><Link to="/charts" className="text-brand-600 underline dark:text-brand-400">Weekly chart</Link><Link to="/casting" className="text-brand-600 underline dark:text-brand-400">Casting calls</Link></p>
    </section>
  );
}
