import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { fmtCount } from '../lib/player';
import { card } from '../lib/ui';

interface Stats { days: { date: string; plays: number }[]; playsThisWeek: number; playsThisMonth: number; listenersThisMonth: number; followers: number; likes: number; topSongs: { id: string; title: string; plays: number; likes: number }[] }

const Tile = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-bold tabular-nums">{fmtCount(value)}</p></div>
);

/** An artist's numbers: plays over the last two weeks, listeners, followers, likes and the songs people played most this week. */
export function ArtistStats() {
  const q = useQuery({ queryKey: ['artist-stats'], queryFn: () => api<Stats>('/music/artist/stats'), staleTime: 60_000 });
  const s = q.data; if (!s) return null;
  const max = Math.max(1, ...s.days.map((d) => d.plays));
  return (
    <section aria-labelledby="my-numbers" className={`${card} space-y-3`}>
      <h2 id="my-numbers" className="text-base font-bold">Your numbers</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Plays this week" value={s.playsThisWeek} /><Tile label="Plays this month" value={s.playsThisMonth} />
        <Tile label="Listeners this month" value={s.listenersThisMonth} /><Tile label="Followers" value={s.followers} />
      </div>
      <figure>
        <svg viewBox="0 0 280 70" role="img" aria-label={`Plays per day for the last 14 days. Most in one day: ${max}.`} className="h-20 w-full text-brand-600">
          {s.days.map((d, i) => { const h = Math.round((d.plays / max) * 60); return <rect key={d.date} x={i * 20 + 2} y={64 - h} width="16" height={Math.max(h, 2)} rx="2" fill="currentColor" opacity={d.plays ? 1 : 0.25} />; })}
        </svg>
        <figcaption className="text-xs text-slate-500">Plays per day, last 14 days. {s.likes} likes on your songs in total.</figcaption>
      </figure>
      {s.topSongs.some((t) => t.plays > 0) && (
        <div><h3 className="mb-1 text-sm font-bold">Top songs this week</h3>
          <ol className="space-y-1 text-sm">{s.topSongs.filter((t) => t.plays > 0).map((t, i) => <li key={t.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{i + 1}. {t.title}</span><span className="shrink-0 text-slate-500">{t.plays} plays · {t.likes} likes</span></li>)}</ol></div>)}
    </section>
  );
}
