import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { btn, card, ugx } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { Stars } from '../../components/Stars';
import { Review, type ReviewView } from './PublicService';
import type { SvcCard } from './PublicServices';

/** A provider's public page: rating, completed jobs, services and reviews. */
export default function PublicProvider() {
  const { username = '' } = useParams();
  const q = useQuery({ queryKey: ['provider', username], queryFn: () => api<{ username: string; since: string; stats: { completed: number; rating: number | null; reviews: number }; services: SvcCard[]; reviews: ReviewView[] }>(`/providers/${encodeURIComponent(username)}`), retry: false });
  const p = q.data;
  useSeo(`/provider/${username}`, p ? { title: `${p.username}: services and reviews`, description: `${p.username} on VIRAL BOOST. ${p.stats.completed} jobs completed${p.stats.rating ? `, rated ${p.stats.rating} out of 5` : ''}.` } : { title: 'Provider', noindex: true });
  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!p) return <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">Provider not found</h1><Link to="/services" className={btn}>Browse services</Link></main>;
  return (
    <main className="wrap max-w-lg space-y-5 py-8">
      <header><h1 className="font-display text-3xl font-extrabold">{p.username}</h1><p className="mt-1 flex flex-wrap items-center gap-3 text-sm"><Stars value={p.stats.rating} count={p.stats.reviews} /><span className="text-slate-500">{p.stats.completed} job{p.stats.completed === 1 ? '' : 's'} completed · member since {new Date(p.since).getFullYear()}</span></p></header>
      {!!p.services.length && <section aria-labelledby="ps"><h2 id="ps" className="mb-2 font-display text-lg font-extrabold">Services</h2><ul className="space-y-2">{p.services.map((s) => <li key={s.id}><Link to={`/service/${s.id}`} className={`${card} flex items-center justify-between gap-3 !p-3`}><span className="min-w-0"><b className="block truncate">{s.title}</b><span className="text-xs text-slate-500">{s.location}</span></span><span className="shrink-0 text-sm">from <b className="tabular-nums">{ugx(s.fromUgx)}</b></span></Link></li>)}</ul></section>}
      <section aria-labelledby="pr" className="space-y-2"><h2 id="pr" className="font-display text-lg font-extrabold">Reviews</h2>{!p.reviews.length && <p className="text-sm text-slate-500">No reviews yet.</p>}{p.reviews.map((r) => <Review key={r.id} r={r} />)}</section>
    </main>
  );
}
