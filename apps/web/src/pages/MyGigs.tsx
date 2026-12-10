import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { btn, card, ugx } from '../lib/ui';
import type { Gig } from './public/PublicGigs';

interface Mine { gigs: Gig[]; offers: { id: string; gigId: string; title: string; priceUgx: number; yourMove: boolean; status: string }[]; orders: { id: string; offerId: string; title: string; priceUgx: number; status: string; role: string; counterpart: string }[] }
const ORDER: Record<string, string> = { awaiting_payment: 'Waiting for payment', paid: 'In progress', completed: 'Completed', disputed: 'Under review', refunded: 'Refunded' };

export default function MyGigs() {
  const [tab, setTab] = useState<'orders' | 'posted' | 'offers'>('orders');
  const q = useQuery({ queryKey: ['my-gigs'], queryFn: () => api<Mine>('/gigs/mine'), refetchInterval: 20000 });
  const d = q.data;
  const tabs: [typeof tab, string][] = [['orders', `Orders${d?.orders.length ? ` (${d.orders.length})` : ''}`], ['posted', `I posted${d?.gigs.length ? ` (${d.gigs.length})` : ''}`], ['offers', `My offers${d?.offers.length ? ` (${d.offers.length})` : ''}`]];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="font-display text-xl font-extrabold">My gigs</h1><Link to="/post-gig" className={btn}>Post a gig</Link></div>
      <p className="text-sm"><Link to="/my-services" className="font-semibold underline">My services</Link> · <Link to="/gigs-home" className="underline">Gigs hub</Link></p>
      <div className="grid grid-cols-3 gap-2" role="tablist">{tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-xl px-2 py-2 text-sm font-semibold ${tab === k ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{label}</button>)}</div>
      {tab === 'orders' && <ul className="space-y-2">{d?.orders.map((o) => <li key={o.id}><Link to={`/gig-offer/${o.offerId}`} className={`${card} block`}><span className="flex justify-between gap-3"><b className="truncate">{o.title}</b><b className="tabular-nums">{ugx(o.priceUgx)}</b></span><span className="text-xs text-slate-500">{o.role === 'customer' ? 'You hired' : 'You are working for'} @{o.counterpart} · {ORDER[o.status] ?? o.status}</span></Link></li>)}{d && !d.orders.length && <li className="text-sm text-slate-500">No paid or pending orders yet.</li>}</ul>}
      {tab === 'posted' && <ul className="space-y-2">{d?.gigs.map((g) => <li key={g.id}><Link to={`/gig/${g.id}`} className={`${card} block`}><span className="flex justify-between gap-3"><b className="truncate">{g.title}</b><b className="tabular-nums">{ugx(g.budgetUgx)}</b></span><span className="text-xs text-slate-500">{g.status} · {g.offers} offer{g.offers === 1 ? '' : 's'}</span></Link></li>)}{d && !d.gigs.length && <li className="text-sm text-slate-500">You have not posted a gig. Tap "Post a gig".</li>}</ul>}
      {tab === 'offers' && <ul className="space-y-2">{d?.offers.map((o) => <li key={o.id}><Link to={`/gig-offer/${o.id}`} className={`${card} block`}><span className="flex justify-between gap-3"><b className="truncate">{o.title}</b><b className="tabular-nums">{ugx(o.priceUgx)}</b></span><span className={`text-xs font-semibold ${o.yourMove ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500'}`}>{o.yourMove ? 'Your move: the customer suggested a price' : o.status === 'open' ? 'Waiting for the customer' : o.status}</span></Link></li>)}{d && !d.offers.length && <li className="text-sm text-slate-500">You have not made any offers. <Link className="underline" to="/gigs">Browse gigs</Link>.</li>}</ul>}
    </div>
  );
}
