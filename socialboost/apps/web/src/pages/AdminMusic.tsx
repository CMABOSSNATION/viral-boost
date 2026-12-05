import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { fmtCount, type Track } from '../lib/player';
import { btn, btn2, card } from '../lib/ui';
import { Cover } from '../components/PlayerBar';

const STATUSES = ['hidden', 'live', 'removed'] as const;

/** Admin: songs hidden after reports (restore or remove), plus every live song. */
export default function AdminMusic() {
  const qc = useQueryClient(); const [status, setStatus] = useState<(typeof STATUSES)[number]>('hidden'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-music', status], queryFn: () => api<{ tracks: Track[] }>(`/admin/music?status=${status}`) });
  const act = async (id: string, to: 'live' | 'hidden' | 'removed') => {
    if (to === 'removed' && !window.confirm('Remove this song permanently?')) return;
    try { await api(`/admin/music/${id}/status`, { method: 'POST', body: { status: to } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-music'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">{STATUSES.map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${status === s ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.tracks.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.tracks.map((t) => (
        <div key={t.id} className={`${card} space-y-2`}>
          <div className="flex items-center gap-3"><Cover src={t.cover} size={44} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{t.title}</p><p className="truncate text-xs text-slate-500">{t.artist} · by @{t.owner} · {fmtCount(t.plays)} plays · {t.reports ?? 0} reports</p></div></div>
          {status !== 'removed' && <audio controls preload="none" src={t.audio} className="w-full" />}
          <div className="flex flex-wrap gap-2">
            {status !== 'live' && status !== 'removed' && <button className={`${btn} !py-2 text-sm`} onClick={() => act(t.id, 'live')}>Restore</button>}
            {status === 'live' && <button className={`${btn2} !py-2 text-sm`} onClick={() => act(t.id, 'hidden')}>Hide</button>}
            {status !== 'removed' && <button className={`${btn2} !py-2 text-sm !text-rose-600`} onClick={() => act(t.id, 'removed')}>Remove</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

interface Artist { id: string; username: string; fullName: string; email: string; name: string; bio: string; link: string | null; appliedAt: string }

/** Admin: approve or reject artist applications. Only approved artists can upload music. */
export function AdminArtists() {
  const qc = useQueryClient(); const [status, setStatus] = useState('pending'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-artists', status], queryFn: () => api<{ artists: Artist[] }>(`/admin/artists?status=${status}`) });
  const act = async (id: string, action: 'approve' | 'reject') => {
    const note = action === 'reject' ? window.prompt('Reason (shown to the member, optional):') : '';
    if (note === null) return;
    try { await api(`/admin/artists/${id}`, { method: 'POST', body: { action, note: note || undefined } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-artists'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">{['pending', 'approved', 'rejected'].map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${status === s ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.artists.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.artists.map((a) => (
        <div key={a.id} className={`${card} space-y-2 text-sm`}>
          <p className="font-bold">{a.name} <span className="font-normal text-slate-500">(@{a.username})</span></p>
          <p className="text-xs text-slate-500">{a.fullName} · {a.email}</p>
          <p>{a.bio}</p>
          {a.link && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-xs font-semibold text-brand-600 underline dark:text-brand-400">{a.link}</a>}
          <div className="flex flex-wrap gap-2">
            {status !== 'approved' && <button className={`${btn} !py-2 text-sm`} onClick={() => act(a.id, 'approve')}>Approve</button>}
            {status !== 'rejected' && <button className={`${btn2} !py-2 text-sm !text-rose-600`} onClick={() => act(a.id, 'reject')}>{status === 'approved' ? 'Remove artist status' : 'Reject'}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
