import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, when } from '../lib/ui';

interface Mine { id: string; title: string; kindLabel: string; status: string; location: string; applications: number; rejectReason: string | null; createdAt: string; applicants: { username: string; message: string; phone: string; createdAt: string }[] }
const STATUS: Record<string, string> = { pending: 'Waiting for approval', live: 'Live', hidden: 'Hidden after reports', closed: 'Closed', rejected: 'Not approved', expired: 'Expired' };

export default function MyCasting() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-casting'], queryFn: () => api<{ posts: Mine[] }>('/casting/mine') });
  const close = async (id: string) => { if (!window.confirm('Close this post? People will no longer be able to apply.')) return; try { await api(`/casting/${id}/close`, { body: {} }); qc.invalidateQueries({ queryKey: ['my-casting'] }); } catch (e) { alert(e instanceof ApiError ? e.message : 'Network error'); } };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="font-display text-xl font-extrabold">My casting posts</h1><Link to="/post-casting" className={btn}>New post</Link></div>
      {q.data && !q.data.posts.length && <p className={`${card} text-sm`}>You have not posted anything yet.</p>}
      {q.data?.posts.map((p) => (
        <div key={p.id} className={`${card} space-y-2`}>
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link to={`/casting/${p.id}`} className="block truncate font-semibold underline">{p.title}</Link><p className="text-xs text-slate-500">{p.kindLabel} · {p.location} · {when(p.createdAt)}</p></div><span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold dark:bg-white/10">{STATUS[p.status] ?? p.status}</span></div>
          {p.rejectReason && <p className="text-sm text-amber-800 dark:text-amber-200">Reason: {p.rejectReason}</p>}
          <p className="text-sm font-medium">{p.applications} application{p.applications === 1 ? '' : 's'}</p>
          <ul className="space-y-2">{p.applicants.map((a, i) => (<li key={i} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><p className="font-semibold">@{a.username} · <a className="underline" href={`tel:${a.phone}`}>{a.phone}</a></p><p className="mt-1 text-slate-600 dark:text-slate-300">{a.message}</p><p className="mt-1 text-xs text-slate-500">{when(a.createdAt)}</p></li>))}</ul>
          {['pending', 'live', 'hidden'].includes(p.status) && <button className={`${btn2} !py-2 text-sm`} onClick={() => close(p.id)}>Close post</button>}
        </div>))}
    </div>
  );
}
