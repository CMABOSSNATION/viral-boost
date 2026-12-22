import { useNavigate, useParams } from 'react-router-dom';
import { BLink } from '../components/BLink';
import { useBase } from '../lib/base';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Track } from '../lib/player';
import { btn2 } from '../lib/ui';
import { ShareButton } from '../components/ShareButton';
import { TrackRow } from '../components/TrackRow';
import { Cross } from '../components/Icons';
import { PlayAll } from './Library';

interface Playlist { id: string; name: string; isPublic: boolean; mine: boolean; by: string; tracks: Track[] }

/** One playlist. Its owner can rename it, make it public, remove songs or delete it; anyone with the link can play a public one. */
export default function PlaylistPage() {
  const { id = '' } = useParams(); const nav = useNavigate(); const base = useBase(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['playlist', id], retry: false, queryFn: () => api<Playlist>(`/library/playlists/${id}`) });
  const p = q.data;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['playlist', id] }); void qc.invalidateQueries({ queryKey: ['playlists'] }); };
  if (q.isLoading) return <p className="px-4 py-8 text-sm text-slate-500">Loading…</p>;
  if (!p) return <div className="space-y-3 px-4 py-10 text-center"><h1 className="text-xl font-bold">Playlist not found</h1><p className="text-sm text-slate-600 dark:text-slate-300">It may be private or deleted.</p><BLink to="/songs" className="font-semibold underline">Browse music</BLink></div>;
  const rename = async () => { const n = window.prompt('Playlist name', p.name); if (n && n.trim() && n.trim() !== p.name) { await api(`/library/playlists/${id}`, { method: 'PATCH', body: { name: n.trim() } }); refresh(); } };
  const toggle = async () => { await api(`/library/playlists/${id}`, { method: 'PATCH', body: { isPublic: !p.isPublic } }); refresh(); };
  const del = async () => { if (!window.confirm('Delete this playlist? The songs themselves stay.')) return; await api(`/library/playlists/${id}`, { method: 'DELETE', body: {} }); void qc.invalidateQueries({ queryKey: ['playlists'] }); nav(`${base}/library`); };
  const remove = async (tid: string) => { await api(`/library/playlists/${id}/tracks/${tid}`, { method: 'DELETE', body: {} }); refresh(); };
  return (
    <div className="space-y-4 px-4 sm:px-6">
      <div><h1 className="text-2xl font-bold">{p.name}</h1><p className="text-sm text-slate-500">{p.tracks.length} songs · by {p.by}{p.isPublic ? ' · public' : ' · private'}</p></div>
      <PlayAll tracks={p.tracks} />
      {p.mine && (
        <div className="flex flex-wrap gap-2 text-sm">
          <button className={`${btn2} !px-3 !py-2`} onClick={() => void rename()}>Rename</button>
          <button className={`${btn2} !px-3 !py-2`} aria-pressed={p.isPublic} onClick={() => void toggle()}>{p.isPublic ? 'Make private' : 'Make public'}</button>
          {p.isPublic && <ShareButton path={`/playlist/${p.id}`} title={p.name} text="A playlist on VIRAL BOOST" className={`${btn2} !px-3 !py-2`} />}
          <button className={`${btn2} !px-3 !py-2 text-red-700`} onClick={() => void del()}>Delete</button>
        </div>)}
      {p.tracks.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">No songs yet. Open the dots menu on any song and choose Add to a playlist.</p> : (
        <ul className="space-y-0.5">{p.tracks.map((t) => (
          <TrackRow key={t.id} t={t} queue={p.tracks} href={`/song/${t.id}`}
            extra={p.mine ? <button onClick={() => void remove(t.id)} aria-label={`Remove ${t.title} from this playlist`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500"><Cross /></button> : undefined} />))}</ul>)}
    </div>
  );
}
