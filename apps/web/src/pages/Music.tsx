import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Track } from '../lib/player';
import { btn, btn2, card, input } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { MusicWave, Plus } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';
import { AlbumShelf } from '../components/AlbumCard';
import type { AlbumBrief } from '../lib/library';
import { SearchResults, type SearchData } from '../components/SearchResults';

interface Home { trending: Track[]; newest: Track[]; topDownloads: Track[]; mostLiked: Track[]; albums: AlbumBrief[]; recent: Track[]; fromFollowed: Track[]; genres: { genre: string; n: number }[]; forYou: { genre: string; tracks: Track[] } | null }

function Section({ title, sub, tracks, ranked }: { title: string; sub?: string; tracks: Track[]; ranked?: boolean }) {
  if (!tracks.length) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-base font-bold">{title}</h2>{sub && <p className="text-xs text-slate-500">{sub}</p>}
      <ul className="mt-2 space-y-0.5">{tracks.map((t, i) => <TrackRow key={t.id} t={t} queue={tracks} rank={ranked ? i + 1 : undefined} />)}</ul>
    </section>
  );
}

export default function Music() {
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [genre, setGenre] = useState('');
  const searching = !!term || !!genre;
  const home = useQuery({ queryKey: ['music-home'], queryFn: () => api<Home>('/music/home') });
  const list = useQuery({ queryKey: ['music-list', term, genre], enabled: searching, queryFn: () => api<SearchData>(term ? `/music/search?q=${encodeURIComponent(term)}` : `/music?genre=${encodeURIComponent(genre)}`).then((d) => ({ tracks: d.tracks, artists: d.artists ?? [], playlists: d.playlists ?? [], albums: d.albums ?? [] })) });
  const h = home.data; const empty = h && !h.trending.length && !h.newest.length;
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Music" sub="Stream and download free songs from artists like you" action={<span className="flex gap-2"><Link to="/library" className={`${btn2} !px-4 !py-2.5`}><MusicWave width="1.1em" height="1.1em" />Library</Link><Link to="/music/upload" className={`${btn} !px-4 !py-2.5`}><Plus width="1.1em" height="1.1em" />Upload</Link></span>} />
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }} role="search">
        <input className={input} type="search" value={q} placeholder="Search songs or artists" aria-label="Search songs or artists" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} />
        <button className={btn}>Go</button>
      </form>
      {h && h.genres.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Genres">
          <button onClick={() => setGenre('')} aria-pressed={!genre} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!genre ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
          {h.genres.map((g) => <button key={g.genre} onClick={() => setGenre(genre === g.genre ? '' : g.genre)} aria-pressed={genre === g.genre} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${genre === g.genre ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{g.genre}</button>)}
        </div>
      )}
      {searching ? (
        list.isLoading ? <p className="text-sm text-slate-500">Searching…</p>
          : list.data ? (term ? <SearchResults data={list.data} term={term} /> : list.data.tracks.length ? <Section title={genre} tracks={list.data.tracks} /> : <p className="text-sm text-slate-500">No songs in this genre yet.</p>)
          : null
      ) : (<>
        {home.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
        {empty && <div className={`${card} text-center`}><p className="font-display font-bold">No songs yet</p><p className="mt-1 text-sm text-slate-500">Be the first artist here. Upload a song and anyone can stream or download it free.</p><Link to="/music/upload" className={`${btn2} mt-4`}>Upload a song</Link></div>}
        {h && <Section title="Jump back in" sub="Songs you played lately" tracks={h.recent} />}
        {h && <Section title="New from artists you follow" tracks={h.fromFollowed} />}
        {h?.forYou && <Section title="Picked for you" sub={`More ${h.forYou.genre}, based on what you play`} tracks={h.forYou.tracks} />}
        {h && <AlbumShelf title="New albums" albums={h.albums ?? []} />}
        {h && <Section title="Trending this week" tracks={h.trending} ranked />}
        {h && <Section title="New releases" tracks={h.newest} />}
        {h && <Section title="Most liked this month" tracks={h.mostLiked} />}
        {h && <Section title="Most downloaded" tracks={h.topDownloads} />}
      </>)}
    </div>
  );
}

