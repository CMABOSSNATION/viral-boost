import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Notice } from '../components/Layout';
import { btn2, card, when } from '../lib/ui';

export default function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ notifications: Notice[] }>('/notifications') });
  const inv = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const all = useMutation({ mutationFn: () => api('/notifications/read-all', { method: 'POST', body: {} }), onSuccess: inv });
  const one = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST', body: {} }), onSuccess: inv });
  const list = q.data?.notifications ?? [];
  return (
    <div className="space-y-3 px-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Notifications</h1>
        {list.some((n) => !n.read) && <button className={btn2} onClick={() => all.mutate()}>Mark all read</button>}</div>
      {list.map((n) => (
        <button key={n.id} onClick={() => !n.read && one.mutate(n.id)} className={`${card} block w-full text-left ${n.read ? 'opacity-60' : 'border-brand-500'}`}>
          <span className="block font-medium">{!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand-600" />}{n.title}</span>
          <span className="block text-sm">{n.body}</span><span className="text-xs text-slate-500">{when(n.createdAt)}</span>
        </button>
      ))}
      {q.data && list.length === 0 && <p className="text-sm text-slate-500">Nothing here yet.</p>}
    </div>
  );
}
