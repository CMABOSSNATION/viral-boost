import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, when } from '../lib/ui';

const STATUSES = ['pending', 'hidden', 'live', 'rejected'] as const;
interface P { id: string; title: string; kindLabel: string; location: string; payType: string; payUgx: number | null; description: string; poster: string | null; reports: number; createdAt: string }

/** Admin: approve, reject or hide casting posts. */
export default function AdminCasting() {
  const qc = useQueryClient(); const [status, setStatus] = useState<(typeof STATUSES)[number]>('pending'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-casting', status], queryFn: () => api<{ posts: P[] }>(`/admin/casting?status=${status}`) });
  const act = async (id: string, to: 'live' | 'rejected' | 'hidden') => {
    let reason: string | undefined;
    if (to === 'rejected') { reason = window.prompt('Why is it rejected? The poster will see this.') ?? ''; if (!reason.trim()) return; }
    try { await api(`/admin/casting/${id}/status`, { body: { status: to, reason } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-casting'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">{STATUSES.map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${status === s ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.posts.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.posts.map((p) => (
        <div key={p.id} className={`${card} space-y-2`}>
          <p className="font-semibold">{p.title}</p><p className="text-xs text-slate-500">{p.kindLabel} · {p.location} · {p.payType}{p.payUgx ? ` UGX ${p.payUgx.toLocaleString('en-US')}` : ''} · by {p.poster} · {when(p.createdAt)}{p.reports ? ` · ${p.reports} reports` : ''}</p>
          <p className="whitespace-pre-line text-sm">{p.description}</p>
          <div className="flex flex-wrap gap-2">{status !== 'live' && <button className={`${btn} !py-2 text-sm`} onClick={() => act(p.id, 'live')}>Approve</button>}{status !== 'rejected' && <button className={`${btn2} !py-2 text-sm`} onClick={() => act(p.id, 'rejected')}>Reject</button>}{status === 'live' && <button className={`${btn2} !py-2 text-sm`} onClick={() => act(p.id, 'hidden')}>Hide</button>}</div>
        </div>))}
    </div>
  );
}
