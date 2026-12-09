import { Link } from 'react-router-dom';
import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { ugx } from '../lib/ui';
import { Play } from './Icons';

export interface PublicListing { id: string; title: string; price: number; location: string; cover: string | null; featured: boolean }
export const listingPrice = (n: number) => (n >= 500 ? ugx(n) : 'Negotiable');

/** The Marketplace icon: a gradient tile with a shopping bag. */
export function MarketIcon({ size = 52 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="shrink-0 drop-shadow-[0_8px_14px_rgba(255,106,61,.35)]">
      <defs><linearGradient id={`${id}g`} x1="4" y1="2" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#ff6a3d" /><stop offset=".55" stopColor="#f43f5e" /><stop offset="1" stopColor="#9a4dff" /></linearGradient></defs>
      <rect x="2" y="2" width="52" height="52" rx="16" fill={`url(#${id}g)`} />
      <path d="M15 21h26l-2 22a3 3 0 0 1-3 2.7H20a3 3 0 0 1-3-2.7z" fill="#fff" />
      <path d="M21 25v-4a7 7 0 0 1 14 0v4" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="23.5" cy="29" r="2" fill="#f43f5e" /><circle cx="32.5" cy="29" r="2" fill="#f43f5e" />
      <circle cx="46" cy="12" r="4" fill="#ffb224" />
    </svg>
  );
}

export function MarketChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-rose-500/20 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-rose-500/50 dark:border-white/10 dark:bg-white/5">
      <MarketIcon size={44} />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Marketplace</span><span className="block text-xs text-slate-600 dark:text-slate-300">Browse free. Buy &amp; sell safely</span></span>
      <Play className="text-rose-600 transition group-hover:translate-x-0.5 dark:text-rose-400" />
    </Link>
  );
}

/** Home screen card: newest items, visible to everyone. Looking is free; buying or selling needs a free account. */
export function MarketSpotlight() {
  const q = useQuery({ queryKey: ['market-home'], staleTime: 60_000, queryFn: () => api<{ listings: PublicListing[] }>('/market?page=0') });
  const items = q.data?.listings.slice(0, 4) ?? [];
  return (
    <section aria-labelledby="market-spot" className="rounded-3xl border border-rose-500/15 bg-gradient-to-br from-rose-500/10 via-white/60 to-sun-500/10 p-4 shadow-card dark:border-white/10 dark:from-rose-500/10 dark:via-transparent dark:to-sun-500/10">
      <div className="flex items-center gap-3">
        <MarketIcon size={52} />
        <div className="min-w-0 flex-1"><h2 id="market-spot" className="font-display text-lg font-extrabold">Marketplace</h2><p className="text-xs text-slate-600 dark:text-slate-300">Newest items. Browse without an account. A free account is needed to order.</p></div>
        <Link to="/marketplace" className="shrink-0 rounded-xl bg-boost-btn px-3.5 py-2 text-sm font-semibold text-white">Open</Link>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {q.isLoading && Array.from({ length: 4 }).map((_, i) => <li key={i} className="h-36 animate-pulse rounded-xl bg-ink/5 dark:bg-white/5" aria-hidden="true" />)}
        {items.map((l) => (
          <li key={l.id}><Link to={`/item/${l.id}`} className="block overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-ink-800">
            <div className="aspect-[4/3] bg-slate-100 dark:bg-white/5">{l.cover && <img src={l.cover} alt="" width={240} height={180} loading="lazy" className="h-full w-full object-cover" />}</div>
            <div className="p-2"><p className="font-display text-sm font-extrabold tabular-nums">{listingPrice(l.price)}</p><p className="line-clamp-1 text-xs">{l.title}</p></div>
          </Link></li>))}
        {q.isSuccess && !items.length && <li className="col-span-2 p-2 text-sm text-slate-500">No items yet. Be the first to list one.</li>}
      </ul>
    </section>
  );
}
