import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { btn, btn2, card, input, ugx } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { Bag, Plus } from '../components/Icons';

export interface Listing { id: string; title: string; price: number; category: string; condition: string; location: string; cover: string | null; featured: boolean; status: string; createdAt: string; views: number; reports?: number }
export const price = (n: number) => (n === 0 ? 'Negotiable' : ugx(n));

export function ListingCard({ l }: { l: Listing }) {
  return (
    <Link to={`/market/${l.id}`} className={`${card} block overflow-hidden !p-0 transition hover:border-brand-500/40`}>
      <div className="relative aspect-square bg-slate-100 dark:bg-white/5">
        {l.cover ? <img src={l.cover} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-slate-400"><Bag width="2em" height="2em" /></span>}
        {l.featured && <span className="absolute left-2 top-2 rounded-full bg-sun-500 px-2 py-0.5 text-[10px] font-extrabold text-ink">Featured</span>}
      </div>
      <div className="p-3">
        <p className="font-display text-sm font-extrabold tabular-nums">{price(l.price)}</p>
        <p className="mt-0.5 line-clamp-2 text-sm">{l.title}</p>
        <p className="mt-1 truncate text-xs text-slate-500">{l.location}</p>
      </div>
    </Link>
  );
}

export default function Market() {
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [category, setCategory] = useState(''); const [sort, setSort] = useState('');
  const meta = useQuery({ queryKey: ['market-meta'], queryFn: () => api<{ categories: string[] }>('/market/meta'), staleTime: 3600_000 });
  const list = useInfiniteQuery({
    queryKey: ['market', term, category, sort], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ listings: Listing[]; hasMore: boolean; page: number }>(`/market?page=${pageParam}&q=${encodeURIComponent(term)}&category=${encodeURIComponent(category)}&sort=${sort}`),
    getNextPageParam: (p) => (p.hasMore ? p.page + 1 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.listings) ?? [];
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Marketplace" sub="Buy and sell anything, contact sellers directly" action={<Link to="/market/sell" className={`${btn} !px-4 !py-2.5`}><Plus width="1.1em" height="1.1em" />Sell</Link>} />
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}>
        <input className={input} type="search" value={q} placeholder="Search items" aria-label="Search items" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} />
        <button className={btn}>Go</button>
      </form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categories">
        <button onClick={() => setCategory('')} aria-pressed={!category} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!category ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
        {meta.data?.categories.map((c) => <button key={c} onClick={() => setCategory(category === c ? '' : c)} aria-pressed={category === c} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${category === c ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{c}</button>)}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-500">Sort
        <select className={`${input} !w-auto !py-2`} value={sort} onChange={(e) => setSort(e.target.value)}><option value="">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select>
      </label>
      {list.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {list.data && items.length === 0 && <div className={`${card} text-center`}><p className="font-display font-bold">Nothing here yet</p><p className="mt-1 text-sm text-slate-500">Be the first to list something for sale.</p><Link to="/market/sell" className={`${btn2} mt-4`}>Sell an item</Link></div>}
      <div className="grid grid-cols-2 gap-3">{items.map((l) => <ListingCard key={l.id} l={l} />)}</div>
      {list.hasNextPage && <button className={`${btn2} w-full`} disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
    </div>
  );
}
