import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { fmtCount, type Track } from '../../lib/player';
import { card } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { Cover } from '../../components/PlayerBar';

interface Chart { songs: Track[]; artists: { rank: number; name: string; key: string; weekPlays: number; songs: number }[] }

/** The weekly chart: the most-played songs and artists of the last 7 days. Updates itself from real listens. */
export default function PublicCharts() {
  useSeo('/charts');
  const q = useQuery({ queryKey: ['charts'], staleTime: 120_000, queryFn: () => api<Chart>('/music/charts') });
  return (
    <main className="wrap max-w-2xl space-y-6 py-8">
      <header><h1 className="font-display text-3xl font-extrabold">Top songs in Uganda this week</h1><p className="mt-1 text-slate-600 dark:text-slate-300">The most-played music on VIRAL BOOST over the last 7 days. Every listen is counted once per person.</p></header>
      {q.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {q.data && !q.data.songs.length && <p className={`${card} text-sm`}>No listens this week yet. <Link className="underline" to="/songs">Be the first to play a song.</Link></p>}
      <ol className="space-y-2">{q.data?.songs.map((t) => (
        <li key={t.id}><Link to={`/song/${t.id}`} className={`${card} flex items-center gap-3 !p-3`}>
          <span className="w-7 text-center font-display text-lg font-extrabold tabular-nums text-brand-600 dark:text-brand-400">{t.rank}</span>
          <Cover src={t.cover} size={48} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t.title}</span><span className="block truncate text-xs text-slate-500">{t.artist} · {t.genre}</span></span>
          <span className="shrink-0 text-right text-xs text-slate-500"><b className="block text-sm text-ink dark:text-white">{fmtCount(t.weekPlays ?? 0)}</b>this week</span></Link></li>))}</ol>
      {!!q.data?.artists.length && (
        <section aria-labelledby="top-artists"><h2 id="top-artists" className="mb-2 font-display text-xl font-extrabold">Top artists</h2>
          <ol className="space-y-2">{q.data.artists.map((a) => (
            <li key={a.key}><Link to={`/artist/${a.key}`} className={`${card} flex items-center gap-3 !p-3`}><span className="w-7 text-center font-display text-lg font-extrabold tabular-nums text-brand-600 dark:text-brand-400">{a.rank}</span><span className="min-w-0 flex-1 truncate font-semibold">{a.name}</span><span className="text-xs text-slate-500">{fmtCount(a.weekPlays)} plays · {a.songs} song{a.songs === 1 ? '' : 's'}</span></Link></li>))}</ol></section>)}
    </main>
  );
}
