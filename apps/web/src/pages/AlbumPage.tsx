import { Link, useParams } from 'react-router-dom';
import { BLink } from '../components/BLink';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { KIND_LABEL, useSaveAlbum, type AlbumBrief } from '../lib/library';
import type { Track } from '../lib/player';
import { btn2 } from '../lib/ui';
import { useSeo } from '../seo/useSeo';
import { Cover } from '../components/PlayerBar';
import { ShareButton } from '../components/ShareButton';
import { TrackRow } from '../components/TrackRow';
import { PlayAll } from './Library';

interface Album extends AlbumBrief { mine: boolean; saved: boolean; saves: number; tracks: Track[] }

/** One album: cover, the songs in order, Play and Shuffle, Save to library and Share. */
export default function AlbumPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['album', id], retry: false, queryFn: () => api<Album>(`/albums/${id}`) });
  const a = q.data; const toggleSave = useSaveAlbum(id, !!a?.saved);
  useSeo(`/album/${id}`, a ? { title: `${a.title} by ${a.artist}`, description: `Listen to ${a.title} by ${a.artist} free on VIRAL BOOST.` } : { title: 'Album', noindex: true });
  if (q.isLoading) return <p className="wrap py-10 text-sm text-slate-500">Loading…</p>;
  if (!a) return <div className="wrap space-y-3 py-12 text-center"><h1 className="text-xl font-bold">Album not found</h1><p className="text-sm text-slate-600 dark:text-slate-300">It may have been removed.</p><BLink to="/songs" className="font-semibold underline">Browse music</BLink></div>;
  const total = a.tracks.reduce((s, t) => s + (t.duration ?? 0), 0); const mins = Math.round(total / 60);
  return (
    <div className="wrap max-w-2xl space-y-4 py-6">
      <header className="flex items-end gap-4">
        <Cover src={a.cover} size={132} />
        <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{KIND_LABEL[a.kind]}{a.year ? ` · ${a.year}` : ''}</p>
          <h1 className="text-2xl font-bold leading-tight">{a.title}</h1>
          <p className="text-sm">{a.artistKey ? <BLink to={`/artist/${a.artistKey}`} className="font-semibold underline">{a.artist}</BLink> : a.artist}</p>
          <p className="text-xs text-slate-500">{a.tracks.length} songs{mins ? ` · ${mins} min` : ''}</p></div>
      </header>
      <PlayAll tracks={a.tracks} />
      <div className="flex flex-wrap gap-2">
        <button className={`${btn2} !px-3 !py-2 text-sm`} aria-pressed={a.saved} onClick={() => void toggleSave()}>{a.saved ? 'Saved to library' : 'Save to library'}</button>
        <ShareButton path={`/album/${a.id}`} title={`${a.title} by ${a.artist}`} text="Listen free on VIRAL BOOST" className={`${btn2} !px-3 !py-2 text-sm`} />
        {a.mine && <Link to="/music/upload" className={`${btn2} !px-3 !py-2 text-sm`}>Edit in studio</Link>}
      </div>
      <ul className="space-y-0.5">{a.tracks.map((t, i) => <TrackRow key={t.id} t={t} queue={a.tracks} rank={t.trackNo ?? i + 1} href={`/song/${t.id}`} />)}</ul>
    </div>
  );
}
