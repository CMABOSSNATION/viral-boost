import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { btn, btn2, card, input } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { MarketIcon, listingPrice, type PublicListing } from '../../components/MarketPromo';

/** The marketplace for everyone. Browsing and searching need no account. Ordering and selling need a free account. */
export default function PublicMarket() {
  useSeo('/marketplace');
  const me = useMe().data;
  const [q, setQ] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })()); const [term, setTerm] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })()); const [category, setCategory] = useState(''); const [sort, setSort] = useState('');
  const meta = useQuery({ queryKey: ['market-meta'], queryFn: () => api<{ categories: string[] }>('/market/meta'), staleTime: 3600_000 });
  const list = useInfiniteQuery({
    queryKey: ['public-market', term, category, sort], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ listings: PublicListing[]; hasMore: boolean; page: number }>(`/market?page=${pageParam}&q=${encodeURIComponent(term)}&category=${encodeURIComponent(category)}&sort=${sort}`),
    getNextPageParam: (p) => (p.hasMore ? p.page + 1 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.listings) ?? [];
  return (
    <div className="wrap max-w-3xl space-y-4 py-6">
      <header className="flex items-center gap-3"><MarketIcon size={56} /><div><h1 className="font-display text-2xl font-extrabold">Marketplace</h1><p className="text-sm text-slate-600 dark:text-slate-300">Buy and sell in Uganda. Browse free. Pay with MTN MoMo or Airtel Money. Your money is held until you confirm delivery.</p></div></header>
      {!me && <p className={`${card} text-sm`}>You can look at everything without an account. To <b>order</b> or <b>sell</b>, <Link to="/register" className="font-semibold underline">create a free account</Link> or <Link to="/login" className="font-semibold underline">sign in</Link>.</p>}
      {me && <Link to="/market/sell" className={btn}>Sell an item</Link>}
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
      {list.data && items.length === 0 && <div className={`${card} text-center`}><p className="font-display font-bold">Nothing here yet</p><p className="mt-1 text-sm text-slate-500">Be the first to list something for sale.</p><Link to={me ? '/market/sell' : '/register'} className={`${btn2} mt-4`}>{me ? 'Sell an item' : 'Create a free account'}</Link></div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((l) => (
          <Link key={l.id} to={`/item/${l.id}`} className={`${card} block overflow-hidden !p-0 transition hover:border-brand-500/40`}>
            <div className="relative aspect-square bg-slate-100 dark:bg-white/5">{l.cover && <img src={l.cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
              {l.featured && <span className="absolute left-2 top-2 rounded-full bg-sun-500 px-2 py-0.5 text-[10px] font-extrabold text-ink">Featured</span>}</div>
            <div className="p-3"><p className="font-display text-sm font-extrabold tabular-nums">{listingPrice(l.price)}</p><p className="mt-0.5 line-clamp-2 text-sm">{l.title}</p><p className="mt-1 truncate text-xs text-slate-500">{l.location}</p></div>
          </Link>))}
      </div>
      {list.hasNextPage && <button className={`${btn2} w-full`} disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
    </div>
  );
}
