import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, ugx } from '../lib/ui';
import { Stars } from '../components/Stars';

interface S { id: string; title: string; status: string; fromUgx: number; rating: number | null; reviews: number; done: number }
const LABEL: Record<string, string> = { active: 'Live', paused: 'Paused', hidden: 'Hidden by admin' };

export default function MyServices() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-services'], queryFn: () => api<{ services: S[] }>('/services/mine') });
  const set = async (id: string, status: 'active' | 'paused' | 'removed') => {
    if (status === 'removed' && !window.confirm('Remove this service? Customers will no longer see it.')) return;
    try { await api(`/services/${id}/status`, { body: { status } }); qc.invalidateQueries({ queryKey: ['my-services'] }); } catch (e) { alert(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="font-display text-xl font-extrabold">My services</h1><Link to="/post-service" className={btn}>List a service</Link></div>
      {q.data && !q.data.services.length && <p className={`${card} text-sm`}>You have not listed a service yet. List what you do and customers can order it.</p>}
      {q.data?.services.map((s) => (
        <div key={s.id} className={`${card} space-y-2`}>
          <div className="flex items-start justify-between gap-3"><Link to={`/service/${s.id}`} className="min-w-0 font-semibold underline">{s.title}</Link><span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold dark:bg-white/10">{LABEL[s.status] ?? s.status}</span></div>
          <p className="flex flex-wrap items-center gap-3 text-sm text-slate-500"><span>from {ugx(s.fromUgx)}</span><Stars value={s.rating} count={s.reviews} size={14} /><span>{s.done} job{s.done === 1 ? '' : 's'} done</span></p>
          <div className="flex flex-wrap gap-2"><Link to={`/edit-service/${s.id}`} className={`${btn2} !py-2 text-sm`}>Edit</Link>
            {s.status === 'active' && <button className={`${btn2} !py-2 text-sm`} onClick={() => set(s.id, 'paused')}>Pause</button>}{s.status === 'paused' && <button className={`${btn} !py-2 text-sm`} onClick={() => set(s.id, 'active')}>Resume</button>}
            {s.status !== 'hidden' && <button className="text-sm text-slate-500 underline" onClick={() => set(s.id, 'removed')}>Remove</button>}</div>
        </div>))}
    </div>
  );
}
