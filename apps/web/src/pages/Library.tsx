import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BLink } from '../components/BLink';
import { useMe } from '../lib/auth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { shuffled, usePlaylists, type AlbumBrief } from '../lib/library';
import { AlbumCard } from '../components/AlbumCard';
import { usePlayer, type Track } from '../lib/player';
import { btn, btn2, card, input } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { Cover } from '../components/PlayerBar';
import { TrackRow } from '../components/TrackRow';
import { Chevron, Play, Plus, Shuffle } from '../components/Icons';

type Tab = 'liked' | 'playlists' | 'albums' | 'recent' | 'following';
const TABS: { id: Tab; label: string }[] = [{ id: 'liked', label: 'Liked' }, { id: 'playlists', label: 'Playlists' }, { id: 'albums', label: 'Albums' }, { id: 'recent', label: 'Recent' }, { id: 'following', label: 'Artists' }];

export function PlayAll({ tracks }: { tracks: Track[] }) {
  const { play } = usePlayer();
  if (!tracks.length) return null;
  return (
    <div className="flex gap-2">
      <button className={`${btn} !py-2.5`} onClick={() => play(tracks[0]!, tracks)}><Play width="1.1em" height="1.1em" />Play</button>
      <button className={`${btn2} !py-2.5`} onClick={() => { const q = shuffled(tracks); play(q[0]!, q); }}><Shuffle width="1.1em" height="1.1em" />Shuffle</button>
    </div>
  );
}

function Songs({ tracks, empty }: { tracks: Track[]; empty: string }) {
  if (!tracks.length) return <p className="text-sm text-slate-600 dark:text-slate-300">{empty}</p>;
  return <div className="space-y-3"><PlayAll tracks={tracks} /><ul className="space-y-0.5">{tracks.map((t) => <TrackRow key={t.id} t={t} queue={tracks} />)}</ul></div>;
}

export default function Library() {
  const me = useMe().data;
  const [tab, setTab] = useState<Tab>('liked'); const qc = useQueryClient(); const [name, setName] = useState(''); const [err, setErr] = useState('');
  const liked = useQuery({ queryKey: ['library-likes'], enabled: tab === 'liked', queryFn: () => api<{ tracks: Track[] }>('/library/likes') });
  const recent = useQuery({ queryKey: ['library-recent'], enabled: tab === 'recent', queryFn: () => api<{ tracks: Track[] }>('/library/recent') });
  const lists = usePlaylists();
  const albums = useQuery({ queryKey: ['library-albums'], enabled: tab === 'albums', queryFn: () => api<{ albums: AlbumBrief[] }>('/albums/saved') });
  const following = useQuery({ queryKey: ['library-following'], enabled: tab === 'following', queryFn: () => api<{ artists: { key: string; name: string; songs: number }[] }>('/library/following') });
  const create = async () => {
    if (!name.trim()) return; setErr('');
    try { await api('/library/playlists', { method: 'POST', body: { name: name.trim() } }); setName(''); void qc.invalidateQueries({ queryKey: ['playlists'] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not create the playlist'); }
  };
  if (!me) return <div className="space-y-3 px-4 py-10 text-center"><h1 className="text-xl font-bold">Your library</h1><p className="text-sm text-slate-600 dark:text-slate-300">Log in to keep liked songs, playlists and the artists you follow.</p><p className="flex justify-center gap-2"><Link to="/login" className={btn}>Log in</Link><Link to="/register" className={btn2}>Create account</Link></p></div>;
  return (
    <div className="space-y-4 px-4 sm:px-6">
      <PageTitle title="Your library" sub="Songs you like, your playlists and the artists you follow" action={<BLink to="/music" className={`${btn2} !px-4 !py-2.5`}>Music</BLink>} />
      <div role="tablist" aria-label="Library" className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${tab === t.id ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/20'}`}>{t.label}</button>)}
      </div>
      {tab === 'liked' && (liked.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : <Songs tracks={liked.data?.tracks ?? []} empty="You have not liked any songs yet. Tap the heart on a song to keep it here." />)}
      {tab === 'albums' && (albums.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (albums.data?.albums ?? []).length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">No saved albums yet. Open an album and tap Save to library.</p> : <div className="flex flex-wrap gap-4">{albums.data!.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div>)}
      {tab === 'recent' && (recent.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : <Songs tracks={recent.data?.tracks ?? []} empty="Songs you listen to for a while show up here." />)}
      {tab === 'playlists' && (
        <div className="space-y-3">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input className={input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" aria-label="New playlist name" /><button className={`${btn} shrink-0 !px-4`}><Plus width="1.1em" height="1.1em" />Create</button>
          </form>
          {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
          {lists.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (lists.data?.playlists ?? []).length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">No playlists yet. Name one above, then add songs from the dots menu on any song.</p> : (
            <ul className="space-y-2">{lists.data!.playlists.map((p) => (
              <li key={p.id}><BLink to={`/library/playlist/${p.id}`} className={`${card} flex items-center gap-3 !p-3`}><Cover src={p.cover} size={52} /><span className="min-w-0 flex-1"><span className="block truncate font-bold">{p.name}</span><span className="block text-xs text-slate-500">{p.count} songs{p.isPublic ? ' · public' : ''}</span></span><Chevron className="text-slate-400" /></BLink></li>))}</ul>)}
        </div>)}
      {tab === 'following' && (following.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (following.data?.artists ?? []).length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">You are not following any artists yet. Open an artist and tap Follow.</p> : (
        <ul className="space-y-2">{following.data!.artists.map((a) => <li key={a.key}><BLink to={`/artist/${a.key}`} className={`${card} flex items-center justify-between !p-3`}><span className="font-bold">{a.name}</span><span className="text-xs text-slate-500">{a.songs} songs</span></BLink></li>)}</ul>))}
    </div>
  );
}
