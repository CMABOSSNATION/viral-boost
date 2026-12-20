import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { btn, btn2, card, input, ugx, when } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';

export interface CastPost { id: string; kind: string; kindLabel: string; title: string; description: string; location: string; payType: string; payUgx: number | null; deadline: string | null; createdAt: string; applications: number; poster: string | null }
export const payText = (p: Pick<CastPost, 'payType' | 'payUgx'>) => (p.payType === 'paid' ? `Paid: ${ugx(p.payUgx ?? 0)}` : p.payType === 'unpaid' ? 'Unpaid' : 'Pay negotiable');

/** Casting and gigs: actors, dancers, video crew and more. Anyone can read; applying needs a free account, and nobody's phone number is public. */
export default function PublicCasting() {
  useSeo('/casting');
  const me = useMe().data; const [kind, setKind] = useState(''); const [q, setQ] = useState(''); const [term, setTerm] = useState('');
  const meta = useQuery({ queryKey: ['casting-meta'], staleTime: 3600_000, queryFn: () => api<{ kinds: { id: string; label: string }[] }>('/casting/meta') });
  const list = useInfiniteQuery({
    queryKey: ['casting', kind, term], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ posts: CastPost[]; hasMore: boolean; page: number }>(`/casting?page=${pageParam}&kind=${kind}&q=${encodeURIComponent(term)}`),
    getNextPageParam: (p) => (p.hasMore ? p.page + 1 : undefined),
  });
  const posts = list.data?.pages.flatMap((p) => p.posts) ?? [];
  return (
    <main className="wrap max-w-2xl space-y-4 py-8">
      <header><h1 className="font-display text-3xl font-extrabold">Casting calls and gigs in Uganda</h1><p className="mt-1 text-slate-600 dark:text-slate-300">Actors, dancers, musicians, video crew and more. Read for free. A free account is needed to apply, and your phone number is only shown to the person who posted.</p></header>
      <Link to={me ? '/post-casting' : '/register'} className={btn}>{me ? 'Post a casting call' : 'Create a free account to apply or post'}</Link>
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}><input className={input} type="search" value={q} placeholder="Search roles" aria-label="Search roles" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} /><button className={btn2}>Go</button></form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Who is wanted">
        <button onClick={() => setKind('')} aria-pressed={!kind} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!kind ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
        {meta.data?.kinds.map((k) => <button key={k.id} onClick={() => setKind(kind === k.id ? '' : k.id)} aria-pressed={kind === k.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${kind === k.id ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{k.label}</button>)}
      </div>
      {list.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {list.data && !posts.length && <div className={`${card} text-center`}><p className="font-display font-bold">No open calls right now</p><p className="mt-1 text-sm text-slate-500">Artists and producers post here when they need talent.</p></div>}
      <ul className="space-y-3">{posts.map((p) => (
        <li key={p.id}><Link to={`/casting/${p.id}`} className={`${card} block transition hover:border-brand-500/40`}>
          <span className="rounded-full bg-brand-500/10 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:text-brand-400">{p.kindLabel}</span>
          <h2 className="mt-2 font-display text-lg font-extrabold leading-snug">{p.title}</h2>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{p.description}</p>
          <p className="mt-2 text-xs text-slate-500">{p.location} · {payText(p)} · {p.deadline ? `Apply by ${p.deadline}` : when(p.createdAt)}</p></Link></li>))}</ul>
      {list.hasNextPage && <button className={`${btn2} w-full`} disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
      <p className="text-xs text-slate-500">VIRAL BOOST never charges people to apply and does not allow posts that ask for money. See something wrong? Use Report on the post.</p>
    </main>
  );
}
