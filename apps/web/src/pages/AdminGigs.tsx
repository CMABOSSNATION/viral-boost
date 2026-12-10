import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, ugx, when } from '../lib/ui';

interface G { id: string; title: string; description: string; location: string; budgetUgx: number; poster: string; reports: number; createdAt: string }
interface D { id: string; title: string; price_ugx: number; dispute_reason: string; customer: string; provider: string; disputed_at: string }

/** Admin: reported gigs and disputed orders (release to the provider, or refund the customer). */
export default function AdminGigs() {
  const qc = useQueryClient(); const [view, setView] = useState<'disputes' | 'hidden' | 'services'>('disputes'); const [err, setErr] = useState('');
  const gigs = useQuery({ queryKey: ['admin-gigs', 'hidden'], enabled: view === 'hidden', queryFn: () => api<{ gigs: G[] }>('/admin/gigs?status=hidden') });
  const disputes = useQuery({ queryKey: ['admin-gig-disputes'], enabled: view === 'disputes', queryFn: () => api<{ disputes: D[] }>('/admin/gigs/disputes') });
  const svcs = useQuery({ queryKey: ['admin-services', 'hidden'], enabled: view === 'services', queryFn: () => api<{ services: { id: string; title: string; description: string; location: string; provider: string; report_count: number; created_at: string }[] }>('/admin/services?status=hidden') });
  const svcStatus = async (id: string, to: 'active' | 'removed') => { try { await api(`/admin/services/${id}/status`, { body: { status: to } }); qc.invalidateQueries({ queryKey: ['admin-services'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); } };
  const status = async (id: string, to: 'open' | 'removed') => { try { await api(`/admin/gigs/${id}/status`, { body: { status: to } }); qc.invalidateQueries({ queryKey: ['admin-gigs'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); } };
  const resolve = async (id: string, action: 'release' | 'refund') => {
    const note = window.prompt(action === 'release' ? 'Pay the provider. Short reason:' : 'Refund the customer. Short reason:'); if (!note || note.trim().length < 3) return;
    try { await api(`/admin/gigs/orders/${id}/resolve`, { body: { action, note } }); qc.invalidateQueries({ queryKey: ['admin-gig-disputes'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">{(['disputes', 'hidden', 'services'] as const).map((s) => <button key={s} onClick={() => setView(s)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${view === s ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{s === 'hidden' ? 'Reported gigs' : s === 'services' ? 'Reported services' : 'Disputes'}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {view === 'disputes' && <>{disputes.data?.disputes.length === 0 && <p className="text-sm text-slate-500">No disputes.</p>}{disputes.data?.disputes.map((d) => <div key={d.id} className={`${card} space-y-2`}><p className="font-semibold">{d.title} · {ugx(d.price_ugx)}</p><p className="text-xs text-slate-500">Customer @{d.customer} vs provider @{d.provider} · {when(d.disputed_at)}</p><p className="text-sm">Customer says: {d.dispute_reason}</p><div className="flex gap-2"><button className={`${btn} !py-2 text-sm`} onClick={() => resolve(d.id, 'release')}>Pay provider</button><button className={`${btn2} !py-2 text-sm`} onClick={() => resolve(d.id, 'refund')}>Refund customer</button></div></div>)}</>}
      {view === 'services' && <>{svcs.data?.services.length === 0 && <p className="text-sm text-slate-500">Nothing reported.</p>}{svcs.data?.services.map((g) => <div key={g.id} className={`${card} space-y-2`}><p className="font-semibold">{g.title}</p><p className="text-xs text-slate-500">{g.location} · by {g.provider} · {g.report_count} reports · {when(g.created_at)}</p><p className="whitespace-pre-line text-sm">{g.description}</p><div className="flex gap-2"><button className={`${btn} !py-2 text-sm`} onClick={() => svcStatus(g.id, 'active')}>Restore</button><button className={`${btn2} !py-2 text-sm`} onClick={() => svcStatus(g.id, 'removed')}>Remove</button></div></div>)}</>}
      {view === 'hidden' && <>{gigs.data?.gigs.length === 0 && <p className="text-sm text-slate-500">Nothing reported.</p>}{gigs.data?.gigs.map((g) => <div key={g.id} className={`${card} space-y-2`}><p className="font-semibold">{g.title}</p><p className="text-xs text-slate-500">{g.location} · {ugx(g.budgetUgx)} · by {g.poster} · {g.reports} reports · {when(g.createdAt)}</p><p className="whitespace-pre-line text-sm">{g.description}</p><div className="flex gap-2"><button className={`${btn} !py-2 text-sm`} onClick={() => status(g.id, 'open')}>Restore</button><button className={`${btn2} !py-2 text-sm`} onClick={() => status(g.id, 'removed')}>Remove</button></div></div>)}</>}
    </div>
  );
}
