import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLogout, useMe } from '../lib/auth';
import { rememberNext } from '../lib/next';
import { btn, btn2, card, input } from '../lib/ui';
import type { Track } from '../lib/player';
import type { AlbumBrief } from '../lib/library';
import { AlbumShelf } from '../components/AlbumCard';
import { SearchResults, type SearchData } from '../components/SearchResults';
import { TrackRow } from '../components/TrackRow';
import { Login, Register } from './Auth';
import MusicStudio from './MusicStudio';

const GENRES = ['Afrobeat', 'Gospel', 'Hip hop', 'R&B', 'Dancehall', 'Reggae', 'Pop', 'Kadongo Kamu', 'Bongo Flava', 'Amapiano', 'Traditional'];
interface Home { trending: Track[]; newest: Track[]; topDownloads: Track[]; mostLiked: Track[]; albums: AlbumBrief[]; recent: Track[]; fromFollowed: Track[] }

function Shelf({ title, tracks, ranked = false }: { title: string; tracks: Track[]; ranked?: boolean }) {
  if (!tracks?.length) return null;
  const list = tracks.slice(0, 8);
  return <section aria-label={title} className="px-4"><h2 className="mb-1 text-lg font-bold">{title}</h2><ul className="space-y-0.5">{list.map((t, i) => <TrackRow key={t.id} t={t} queue={list} rank={ranked ? i + 1 : undefined} />)}</ul></section>;
}

export function MusicAppHome() {
  const me = useMe().data;
  const q = useQuery({ queryKey: ['music-home'], queryFn: () => api<Home>('/music/home') });
  const h = q.data;
  return (
    <div className="space-y-6">
      <div className="flex gap-2 overflow-x-auto px-4 pb-1" role="list" aria-label="Genres">
        {GENRES.map((g) => <Link key={g} role="listitem" to={`/m/search?genre=${encodeURIComponent(g)}`} className="shrink-0 rounded-full border border-slate-300 px-3.5 py-1.5 text-sm font-medium dark:border-white/20">{g}</Link>)}
      </div>
      {q.isLoading && <p className="px-4 text-sm text-slate-500">Loading…</p>}
      {h && <>
        {me && <Shelf title="Jump back in" tracks={h.recent} />}
        {me && <Shelf title="New from artists you follow" tracks={h.fromFollowed} />}
        <div className="px-4"><AlbumShelf title="New albums" albums={h.albums ?? []} /></div>
        <Shelf title="Trending this week" tracks={h.trending} ranked />
        <Shelf title="New releases" tracks={h.newest} />
        <Shelf title="Most liked this month" tracks={h.mostLiked} />
        <Shelf title="Most downloaded" tracks={h.topDownloads} />
        {!h.trending.length && !h.newest.length && <p className="px-4 text-sm text-slate-600 dark:text-slate-300">No songs yet. Artists can upload from the You tab.</p>}
      </>}
    </div>
  );
}

export function MusicAppSearch() {
  const [params, setParams] = useSearchParams(); const genre = params.get('genre') ?? ''; const term = params.get('q') ?? '';
  const [text, setText] = useState(term);
  useEffect(() => setText(term), [term]);
  const res = useQuery({
    queryKey: ['m-search', term, genre], enabled: term.length >= 2 || !!genre,
    queryFn: () => api<SearchData>(term ? `/music/search?q=${encodeURIComponent(term)}` : `/music?genre=${encodeURIComponent(genre)}`).then((d) => ({ tracks: d.tracks, artists: d.artists ?? [], playlists: d.playlists ?? [], albums: d.albums ?? [] })),
  });
  return (
    <div className="space-y-4 px-4">
      <form role="search" onSubmit={(e) => { e.preventDefault(); setParams(text.trim() ? { q: text.trim() } : {}); }} className="flex gap-2">
        <input className={input} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Songs, artists, albums" aria-label="Search music" /><button className="btn-primary shrink-0 !px-4">Search</button>
      </form>
      {!term && !genre && (<div><h2 className="mb-2 text-lg font-bold">Browse by genre</h2><div className="grid grid-cols-2 gap-2">{GENRES.map((g) => <Link key={g} to={`/m/search?genre=${encodeURIComponent(g)}`} className={`${card} !p-3 text-center font-semibold`}>{g}</Link>)}</div></div>)}
      {genre && !term && <h2 className="text-lg font-bold">{genre}</h2>}
      {res.isLoading && <p className="text-sm text-slate-500">Searching…</p>}
      {res.data && (term ? <SearchResults data={res.data} term={term} /> : res.data.tracks.length ? <ul className="space-y-0.5">{res.data.tracks.map((t) => <TrackRow key={t.id} t={t} queue={res.data!.tracks} />)}</ul> : <p className="text-sm text-slate-600 dark:text-slate-300">No songs in this genre yet.</p>)}
    </div>
  );
}

function LoginPrompt({ what }: { what: string }) {
  return <div className="space-y-3 px-4 py-10 text-center"><p className="text-sm text-slate-600 dark:text-slate-300">Log in {what}.</p><p className="flex justify-center gap-2"><Link to="/m/login" className={btn}>Log in</Link><Link to="/m/register" className={btn2}>Create account</Link></p></div>;
}

export function MusicAppYou() {
  const me = useMe().data; const logout = useLogout(); const nav = useNavigate();
  if (!me) return <LoginPrompt what="to keep your library, follow artists and upload your own music" />;
  return (
    <div className="space-y-4 px-4">
      <div><h1 className="text-xl font-bold">{me.fullName}</h1><p className="text-sm text-slate-500">@{me.username}</p></div>
      <div className="grid gap-2">
        <Link to="/m/studio" className={`${card} !p-3 font-semibold`}>Upload music and manage albums</Link>
        <Link to="/m/library" className={`${card} !p-3 font-semibold`}>Your library</Link>
        <a href="/dashboard" className={`${card} !p-3 font-semibold`} target="_blank" rel="noopener">Open the main Viral Boost site</a>
      </div>
      <button className={btn2} onClick={async () => { await logout(); nav('/m'); }}>Log out</button>
    </div>
  );
}

export function MusicAppStudio() { const me = useMe().data; return me ? <MusicStudio /> : <LoginPrompt what="to upload music" />; }
/** Log in and register inside the music app, then come back to its home screen. */
export function MusicAppLogin() { useEffect(() => rememberNext('/m'), []); return <Login />; }
export function MusicAppRegister() { useEffect(() => rememberNext('/m'), []); return <Register />; }
