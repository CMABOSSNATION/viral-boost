import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { btn, btn2, card, input, ugx } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { GigsIcon } from '../../components/GigsPromo';
import { Stars } from '../../components/Stars';

export interface SvcCard { id: string; categoryLabel: string; title: string; location: string; fromUgx: number; provider: string; rating: number | null; reviews: number; done: number }

/** Services people sell, in packages, with ratings. Anyone can browse; ordering needs a free account. */
export default function PublicServices() {
  useSeo('/services');
  const me = useMe().data; const [category, setCategory] = useState(''); const [q, setQ] = useState(''); const [term, setTerm] = useState('');
  const meta = useQuery({ queryKey: ['gig-meta'], staleTime: 3600_000, queryFn: () => api<{ categories: { id: string; label: string }[] }>('/gigs/meta') });
  const list = useInfiniteQuery({
    queryKey: ['services', category, term], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ services: SvcCard[]; hasMore: boolean; page: number }>(`/services?page=${pageParam}&category=${category}&q=${encodeURIComponent(term)}`),
    getNextPageParam: (p) => (p.hasMore ? p.page + 1 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.services) ?? [];
  return (
    <main className="wrap max-w-2xl space-y-4 py-8">
      <header className="flex items-center gap-3"><GigsIcon size={56} /><div><h1 className="font-display text-2xl font-extrabold">Services in Uganda</h1><p className="text-sm text-slate-600 dark:text-slate-300">Hire trusted people for repairs, tech, design, events, tutoring and more. Pick a package and pay safely: your money is held until the work is done.</p></div></header>
      <div className="grid grid-cols-2 gap-3"><Link to={me ? '/post-service' : '/register'} className={btn}>{me ? 'List your service' : 'Create a free account'}</Link><Link to="/gigs" className={btn2}>Post a gig instead</Link></div>
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}><input className={input} type="search" value={q} placeholder="Search services" aria-label="Search services" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} /><button className={btn2}>Go</button></form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categories">
        <button onClick={() => setCategory('')} aria-pressed={!category} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!category ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
        {meta.data?.categories.map((k) => <button key={k.id} onClick={() => setCategory(category === k.id ? '' : k.id)} aria-pressed={category === k.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${category === k.id ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{k.label}</button>)}
      </div>
      {list.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {list.data && !items.length && <div className={`${card} text-center`}><p className="font-display font-bold">No services listed here yet</p><p className="mt-1 text-sm text-slate-500">Be the first to list yours.</p></div>}
      <ul className="space-y-3">{items.map((s) => (
        <li key={s.id}><Link to={`/service/${s.id}`} className={`${card} block transition hover:border-brand-500/40`}>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{s.categoryLabel}</span>
          <h2 className="mt-2 font-display text-lg font-extrabold leading-snug">{s.title}</h2>
          <p className="mt-1 text-sm text-slate-500">{s.provider} · {s.location}{s.done ? ` · ${s.done} job${s.done === 1 ? '' : 's'} done` : ''}</p>
          <p className="mt-2 flex items-center justify-between"><Stars value={s.rating} count={s.reviews} /><span className="text-sm">from <b className="font-display tabular-nums">{ugx(s.fromUgx)}</b></span></p></Link></li>))}</ul>
      {list.hasNextPage && <button className={`${btn2} w-full`} disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
    </main>
  );
}
