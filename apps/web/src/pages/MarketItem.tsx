import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, when } from '../lib/ui';
import { Chat, Flag, Phone } from '../components/Icons';
import { price, type Listing } from './Market';

interface Detail extends Listing { description: string; seller: string; mine: boolean; phone: string | null; photos: string[]; boostCost: number; boostDays: number }
const COND: Record<string, string> = { new: 'New', used: 'Used', na: '' };

export default function MarketItem() {
  const { id } = useParams(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['market-item', id], queryFn: () => api<Detail>(`/market/${id}`), retry: false });
  const [shot, setShot] = useState(0); const [note, setNote] = useState('');
  const d = q.data;
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try { await fn(); setNote(done ?? ''); qc.invalidateQueries({ queryKey: ['market-item', id] }); qc.invalidateQueries({ queryKey: ['market'] }); qc.invalidateQueries({ queryKey: ['market-mine'] }); qc.invalidateQueries({ queryKey: ['wallet'] }); }
    catch (e) { setNote(e instanceof ApiError ? e.message : 'Something went wrong'); }
  };
  if (q.isLoading) return <p className="px-4 text-sm text-slate-500">Loading…</p>;
  if (!d) return <div className="space-y-3 px-4"><p className="text-sm">This item is no longer available.</p><Link to="/market" className={btn2}>Back to marketplace</Link></div>;
  const wa = d.phone ? `https://wa.me/${d.phone}?text=${encodeURIComponent(`Hi, I saw "${d.title}" on Viral Boost. Is it still available?`)}` : '';
  return (
    <div className="space-y-4 px-4">
      <Link to="/market" className="inline-block text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">‹ Marketplace</Link>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
        {d.photos.length > 0 && <img src={d.photos[shot]} alt={d.title} className="aspect-square w-full object-cover" />}
      </div>
      {d.photos.length > 1 && <div className="flex gap-2">{d.photos.map((p, i) => <button key={p} onClick={() => setShot(i)} aria-label={`Photo ${i + 1}`} className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === shot ? 'border-brand-600' : 'border-transparent'}`}><img src={p} alt="" className="h-full w-full object-cover" /></button>)}</div>}
      <div>
        <p className="font-display text-2xl font-extrabold tabular-nums">{price(d.price)}</p>
        <h1 className="mt-1 text-lg font-bold">{d.title}</h1>
        <p className="mt-1 text-xs text-slate-500">{[d.category, COND[d.condition], d.location, `Posted ${when(d.createdAt)}`, `${d.views} views`].filter(Boolean).join(' · ')}</p>
        {d.status === 'sold' && <p className="mt-2 inline-block rounded-full bg-slate-200 px-3 py-1 text-xs font-bold dark:bg-white/10">Sold</p>}
        {d.featured && <p className="mt-2 inline-block rounded-full bg-sun-500 px-3 py-1 text-xs font-extrabold text-ink">Featured</p>}
      </div>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{d.description}</p>
      <p className="text-sm text-slate-500">Seller: <b>@{d.seller}</b></p>

      {!d.mine && d.status === 'active' && d.phone && (
        <div className="grid grid-cols-2 gap-3">
          <a href={wa} target="_blank" rel="noopener noreferrer" className={`${btn} !bg-emerald-600 hover:!bg-emerald-700`}><Chat />WhatsApp</a>
          <a href={`tel:+${d.phone}`} className={btn2}><Phone />Call</a>
        </div>
      )}
      <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
        <b>Stay safe:</b> meet in a public place, check the item before you pay, and never send money in advance to someone you have not met. Viral Boost does not handle payments between buyers and sellers.
      </div>

      {d.mine && (
        <div className={`${card} space-y-3`}>
          <p className="font-display text-sm font-bold">Manage your item</p>
          <div className="flex flex-wrap gap-2">
            {d.status === 'active' && <button className={btn2} onClick={() => run(() => api(`/market/${id}/status`, { method: 'POST', body: { status: 'sold' } }), 'Marked as sold.')}>Mark as sold</button>}
            {d.status === 'sold' && <button className={btn2} onClick={() => run(() => api(`/market/${id}/status`, { method: 'POST', body: { status: 'active' } }), 'Item is active again.')}>Relist</button>}
            {d.status === 'active' && <button className={btn} onClick={() => { if (window.confirm(`Feature this item at the top for ${d.boostDays} days for ${d.boostCost} SC?`)) void run(() => api(`/market/${id}/boost`, { method: 'POST', body: {} }), 'Boosted. Your item is featured.'); }}>Boost · {d.boostCost} SC</button>}
            <button className={`${btn2} !text-rose-600`} onClick={() => { if (window.confirm('Delete this item permanently?')) void run(() => api(`/market/${id}`, { method: 'DELETE' })).then(() => nav('/market/sell')); }}>Delete</button>
          </div>
        </div>
      )}
      {note && <p className="rounded-xl bg-brand-500/10 p-3 text-sm" role="status">{note}</p>}
      {!d.mine && (
        <button onClick={() => { if (window.confirm('Report this item as a scam, illegal or not allowed?')) void run(() => api(`/market/${id}/report`, { method: 'POST', body: {} }), 'Thanks, we will review it.'); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:underline"><Flag width="1em" height="1em" />Report this item</button>
      )}
    </div>
  );
}
