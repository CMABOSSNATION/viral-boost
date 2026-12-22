import { BLink } from './BLink';
import { TrackRow } from './TrackRow';
import { Chevron } from './Icons';
import { card } from '../lib/ui';
import type { Track } from '../lib/player';
import { AlbumShelf } from './AlbumCard';
import type { AlbumBrief } from '../lib/library';

export interface SearchData { albums?: AlbumBrief[]; tracks: Track[]; artists: { key: string; name: string; songs: number }[]; playlists: { id: string; name: string; by: string; count: number }[] }

/** Songs, artists and public playlists that match a search, in one list. */
export function SearchResults({ data, term }: { data: SearchData; term: string }) {
  const none = !(data.albums?.length) && !data.tracks.length && !data.artists.length && !data.playlists.length;
  if (none) return <p className="text-sm text-slate-600 dark:text-slate-300">Nothing found for “{term}”. Check the spelling, or try an artist name.</p>;
  return (
    <div className="space-y-5">
      {data.artists.length > 0 && <section aria-labelledby="sr-artists"><h2 id="sr-artists" className="mb-2 text-lg font-bold">Artists</h2>
        <ul className="space-y-2">{data.artists.map((a) => <li key={a.key}><BLink to={`/artist/${a.key}`} className={`${card} flex items-center justify-between !p-3`}><span className="font-bold">{a.name}</span><span className="flex items-center gap-1 text-xs text-slate-500">{a.songs} songs<Chevron /></span></BLink></li>)}</ul></section>}
      <AlbumShelf title="Albums" albums={data.albums ?? []} />
      {data.tracks.length > 0 && <section aria-labelledby="sr-songs"><h2 id="sr-songs" className="mb-2 text-lg font-bold">Songs</h2><ul className="space-y-0.5">{data.tracks.map((t) => <TrackRow key={t.id} t={t} queue={data.tracks} href={`/song/${t.id}`} />)}</ul></section>}
      {data.playlists.length > 0 && <section aria-labelledby="sr-lists"><h2 id="sr-lists" className="mb-2 text-lg font-bold">Playlists</h2>
        <ul className="space-y-2">{data.playlists.map((p) => <li key={p.id}><BLink to={`/playlist/${p.id}`} className={`${card} flex items-center justify-between !p-3`}><span className="min-w-0"><span className="block truncate font-bold">{p.name}</span><span className="block text-xs text-slate-500">by {p.by}</span></span><span className="text-xs text-slate-500">{p.count} songs</span></BLink></li>)}</ul></section>}
    </div>
  );
}
