import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card } from '../lib/ui';
import { price, type Listing } from './Market';

const STATUSES = ['hidden', 'active', 'sold', 'removed'] as const;

/** Admin: items hidden after reports (restore or remove), plus every live item. */
export default function AdminMarket() {
  const qc = useQueryClient(); const [status, setStatus] = useState<(typeof STATUSES)[number]>('hidden'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-market', status], queryFn: () => api<{ listings: Listing[] }>(`/admin/market?status=${status}`) });
  const act = async (id: string, to: 'active' | 'hidden' | 'removed') => {
    if (to === 'removed' && !window.confirm('Remove this item permanently?')) return;
    try { await api(`/admin/market/${id}/status`, { method: 'POST', body: { status: to } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-market'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto">{STATUSES.map((s) => <button key={s} onClick={() => setStatus(s)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold capitalize ${status === s ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.listings.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.listings.map((l) => (
        <div key={l.id} className={`${card} space-y-2`}>
          <div className="flex items-center gap-3">
            {l.cover ? <img src={l.cover} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-lg bg-slate-100 dark:bg-white/5" />}
            <div className="min-w-0 flex-1"><Link to={`/market/${l.id}`} className="block truncate text-sm font-bold hover:underline">{l.title}</Link><p className="truncate text-xs text-slate-500">{price(l.price)} · {l.location} · {l.reports ?? 0} reports</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(status === 'hidden') && <button className={`${btn} !py-2 text-sm`} onClick={() => act(l.id, 'active')}>Restore</button>}
            {status === 'active' && <button className={`${btn2} !py-2 text-sm`} onClick={() => act(l.id, 'hidden')}>Hide</button>}
            {status !== 'removed' && <button className={`${btn2} !py-2 text-sm !text-rose-600`} onClick={() => act(l.id, 'removed')}>Remove</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
