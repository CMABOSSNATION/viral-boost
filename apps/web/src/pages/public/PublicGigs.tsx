import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { btn, btn2, card, input, ugx, when } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { GigsIcon } from '../../components/GigsPromo';

export interface Gig { id: string; category: string; categoryLabel: string; title: string; description: string; location: string; budgetUgx: number; deadline: string | null; status: string; offers: number; createdAt: string; poster: string | null }

/** Gigs and services: people post what they need, providers send offers. Anyone can read; offering and posting need a free account. */
export default function PublicGigs() {
  useSeo('/gigs');
  const me = useMe().data; const [category, setCategory] = useState(''); const [q, setQ] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })()); const [term, setTerm] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })());
  const meta = useQuery({ queryKey: ['gig-meta'], staleTime: 3600_000, queryFn: () => api<{ categories: { id: string; label: string }[]; commissionPercent: number }>('/gigs/meta') });
  const list = useInfiniteQuery({
    queryKey: ['gigs', category, term], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ gigs: Gig[]; hasMore: boolean; page: number }>(`/gigs?page=${pageParam}&category=${category}&q=${encodeURIComponent(term)}`),
    getNextPageParam: (p) => (p.hasMore ? p.page + 1 : undefined),
  });
  const gigs = list.data?.pages.flatMap((p) => p.gigs) ?? [];
  return (
    <main className="wrap max-w-2xl space-y-4 py-8">
      <header className="flex items-center gap-3"><GigsIcon size={56} /><div><h1 className="font-display text-2xl font-extrabold">Gigs and services in Uganda</h1><p className="text-sm text-slate-600 dark:text-slate-300">Post what you need and get offers, or find work. Agree the price online. Your money is held safely until the work is done.</p></div></header>
      <div className="grid grid-cols-2 gap-3"><Link to={me ? '/post-gig' : '/register'} className={btn}>{me ? 'Post a gig' : 'Create a free account'}</Link>{me && <Link to="/my-gigs" className={btn2}>My gigs</Link>}</div>
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}><input className={input} type="search" value={q} placeholder="Search gigs" aria-label="Search gigs" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} /><button className={btn2}>Go</button></form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categories">
        <button onClick={() => setCategory('')} aria-pressed={!category} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!category ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
        {meta.data?.categories.map((k) => <button key={k.id} onClick={() => setCategory(category === k.id ? '' : k.id)} aria-pressed={category === k.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${category === k.id ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{k.label}</button>)}
      </div>
      {list.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {list.data && !gigs.length && <div className={`${card} text-center`}><p className="font-display font-bold">No open gigs right now</p><p className="mt-1 text-sm text-slate-500">Be the first to post what you need.</p></div>}
      <ul className="space-y-3">{gigs.map((g) => (
        <li key={g.id}><Link to={`/gig/${g.id}`} className={`${card} block transition hover:border-brand-500/40`}>
          <div className="flex items-start justify-between gap-3"><span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{g.categoryLabel}</span><span className="font-display font-extrabold tabular-nums">{ugx(g.budgetUgx)}</span></div>
          <h2 className="mt-2 font-display text-lg font-extrabold leading-snug">{g.title}</h2>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{g.description}</p>
          <p className="mt-2 text-xs text-slate-500">{g.location} · {g.offers} offer{g.offers === 1 ? '' : 's'} · {g.deadline ? `Needed by ${g.deadline}` : when(g.createdAt)}</p></Link></li>))}</ul>
      {list.hasNextPage && <button className={`${btn2} w-full`} disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
      <p className="text-xs text-slate-500">Never pay anyone outside VIRAL BOOST. Pay here and your money is held until you confirm the work is done.</p>
    </main>
  );
}
