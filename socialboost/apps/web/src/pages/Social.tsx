import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, when } from '../lib/ui';

interface Plat { id: string; label: string; available: boolean; connected: number; limitations: string; manualWorkflow: string }
interface Acct { id: string; platform: string; handle: string | null; displayName: string | null; status: string; lastError: string | null; stats: { values: Record<string, number>; dataQuality: string } | null; statsFetchedAt: string | null }
interface Item { id: string; title: string; url: string; publishedAt: string | null }
const MSG: Record<string, string> = { denied: 'You cancelled the connection.', failed: 'The connection did not complete. Please try again.', taken: 'That account is already connected to another VIRAL BOOST user.', unknown_platform: 'Unknown platform.' };
const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');

export default function Social() {
  const qc = useQueryClient(); const nav = useNavigate(); const [sp, setSp] = useSearchParams();
  const [note, setNote] = useState(''); const [content, setContent] = useState<{ id: string; items: Item[] } | null>(null);
  const plats = useQuery({ queryKey: ['social-platforms'], queryFn: () => api<{ platforms: Plat[] }>('/social/platforms') });
  const accts = useQuery({ queryKey: ['social-accounts'], queryFn: () => api<{ accounts: Acct[] }>('/social/accounts') });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['social-accounts'] }); qc.invalidateQueries({ queryKey: ['social-platforms'] }); };
  const connected = sp.get('connected'); const error = sp.get('error');
  const banner = connected ? { ok: true, text: `${connected} connected.` } : error ? { ok: false, text: MSG[error] ?? MSG.failed } : null;

  const connect = useMutation({ mutationFn: (id: string) => api<{ url: string }>(`/social/${id}/connect`, { body: {} }), onSuccess: (r) => { window.location.href = r.url; }, onError: (e) => setNote(err(e)) });
  const act = async (fn: () => Promise<unknown>) => { setNote(''); try { await fn(); refresh(); } catch (e) { setNote(err(e)); refresh(); } };
  const loadContent = async (id: string) => { setNote(''); try { setContent({ id, items: (await api<{ content: Item[] }>(`/social/accounts/${id}/content`)).content }); } catch (e) { setNote(err(e)); } };

  return (
    <div className="space-y-4 px-4">
      <h1 className="text-xl font-semibold">Social accounts</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">You do not need to connect anything to promote: paste a public TikTok, YouTube, Instagram, Facebook or X link when you create a campaign. Optionally, connect an account with the platform&rsquo;s official sign-in to see its public numbers. Access is read-only and we never see your password.</p>
      {banner && <p role="status" className={`rounded-xl p-3 text-sm ${banner.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-red-50 text-red-700'}`}>{banner.text} <button className="underline" onClick={() => setSp({})}>Dismiss</button></p>}
      {note && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{note}</p>}

      <h2 className="pt-2 font-medium">Your accounts</h2>
      {accts.data?.accounts.length === 0 && <p className="text-sm text-slate-500">No accounts connected yet.</p>}
      {accts.data?.accounts.map((a) => (
        <div key={a.id} className={`${card} space-y-2`}>
          <div className="flex items-start justify-between gap-2"><b className="capitalize">{a.platform} · {a.handle ?? a.displayName ?? 'connected'}</b>
            <span className={`rounded px-2 text-xs leading-6 ${a.status === 'connected' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{a.status === 'expired' ? 'reconnect needed' : a.status}</span></div>
          {a.stats && Object.keys(a.stats.values).length > 0 && (<p className="text-sm">{Object.entries(a.stats.values).map(([k, v]) => `${v.toLocaleString()} ${k}`).join(' · ')}
            <span className="block text-xs text-slate-500">Reported by {a.platform}{a.statsFetchedAt ? `, updated ${when(a.statsFetchedAt)}` : ''}. Not verified by VIRAL BOOST.</span></p>)}
          {a.stats && Object.keys(a.stats.values).length === 0 && <p className="text-xs text-slate-500">This platform shares no counts with our app at the current permission level.</p>}
          {a.lastError && a.status !== 'connected' && <p className="text-xs text-amber-700 dark:text-amber-400">The platform rejected our access. Reconnect to continue.</p>}
          <div className="flex flex-wrap gap-2">
            <button className={`${btn2} py-2 text-sm`} onClick={() => act(() => api(`/social/accounts/${a.id}/refresh`, { body: {} }))}>Refresh</button>
            {a.platform === 'youtube' && <button className={`${btn2} py-2 text-sm`} onClick={() => loadContent(a.id)}>Choose a video to promote</button>}
            {a.status !== 'connected' && <button className={`${btn} py-2 text-sm`} onClick={() => connect.mutate(a.platform)}>Reconnect</button>}
            <button className={`${btn2} py-2 text-sm`} onClick={() => window.confirm('Disconnect this account? We will remove our stored access.') && act(() => api(`/social/accounts/${a.id}`, { method: 'DELETE' }))}>Disconnect</button>
          </div>
          {content?.id === a.id && (<div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-800">
            {content.items.length === 0 && <p className="text-sm text-slate-500">No public videos found.</p>}
            {content.items.map((v) => (<div key={v.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">{v.title}</span>
              <button className={`${btn} shrink-0 py-2 text-sm`} onClick={() => nav(`/campaigns/new?url=${encodeURIComponent(v.url)}&title=${encodeURIComponent(v.title.slice(0, 80))}&platform=youtube`)}>Promote</button></div>))}
          </div>)}
        </div>))}

      <h2 className="pt-2 font-medium">Platforms</h2>
      {plats.data?.platforms.map((p) => (
        <div key={p.id} className={`${card} space-y-1`}>
          <div className="flex items-center justify-between"><b>{p.label}</b>
            {p.available ? <button className={`${btn} py-2 text-sm`} disabled={connect.isPending} onClick={() => connect.mutate(p.id)}>{p.connected ? 'Connect another' : 'Connect'}</button>
              : <button className={`${btn2} py-2 text-sm`} onClick={() => nav(`/campaigns/new?platform=${p.id}`)}>Promote a link</button>}</div>
          <p className="text-xs text-slate-500">{p.available ? p.limitations : 'No sign-in needed: paste a public link to a video, post or profile and members will like, follow, comment or share it.'}</p>
        </div>))}
    </div>
  );
}
