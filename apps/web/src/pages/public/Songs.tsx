import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useSeo } from '../../seo/useSeo';
import { useMe } from '../../lib/auth';
import { fmtCount, usePlayer, type Track } from '../../lib/player';
import { btn, btn2, card, input } from '../../lib/ui';
import { Cover } from '../../components/PlayerBar';
import { ShareButton } from '../../components/ShareButton';
import { Download, Pause, Play } from '../../components/Icons';

interface Home { trending: Track[]; newest: Track[]; topDownloads: Track[]; genres: { genre: string; n: number }[] }

function Row({ t, queue, rank }: { t: Track; queue: Track[]; rank?: number }) {
  const { current, playing, play } = usePlayer(); const active = current?.id === t.id;
  return (
    <li className={`flex items-center gap-3 rounded-xl p-2 ${active ? 'bg-brand-500/10' : ''}`}>
      {rank !== undefined && <span className="w-5 shrink-0 text-center font-display text-sm font-extrabold text-slate-400">{rank}</span>}
      <button onClick={() => play(t, queue)} aria-label={`${active && playing ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`} className="relative shrink-0">
        <Cover src={t.cover} size={48} />
        <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/35 text-white">{active && playing ? <Pause /> : <Play />}</span>
      </button>
      <Link to={`/song/${t.id}`} className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-bold ${active ? 'text-brand-600 dark:text-brand-400' : ''}`}>{t.title}</span>
        <span className="block truncate text-xs text-slate-500">{t.artist} · {t.genre} · {fmtCount(t.plays)} plays</span>
      </Link>
      <ShareButton path={`/song/${t.id}`} title={`${t.title} by ${t.artist}`} text="Listen free on VIRAL BOOST" compact />
      <a href={`/api/music/${t.id}/download`} download aria-label={`Download ${t.title} free`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><Download /></a>
    </li>
  );
}

function Block({ title, tracks, ranked }: { title: string; tracks: Track[]; ranked?: boolean }) {
  if (!tracks.length) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-base font-bold">{title}</h2>
      <ul className="mt-2 space-y-0.5">{tracks.map((t, i) => <Row key={t.id} t={t} queue={tracks} rank={ranked ? i + 1 : undefined} />)}</ul>
    </section>
  );
}

function Library() {
  useSeo('/songs');
  const me = useMe().data;
  const [q, setQ] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })()); const [term, setTerm] = useState((() => { try { return new URLSearchParams(window.location.search).get('q') ?? ''; } catch { return ''; } })()); const [genre, setGenre] = useState('');
  const searching = !!term || !!genre;
  const home = useQuery({ queryKey: ['music-home-public'], queryFn: () => api<Home>('/music/home') });
  const list = useQuery({ queryKey: ['music-list-public', term, genre], enabled: searching, queryFn: () => api<{ tracks: Track[] }>(`/music?q=${encodeURIComponent(term)}&genre=${encodeURIComponent(genre)}`) });
  const h = home.data; const empty = h && !h.trending.length && !h.newest.length;
  return (
    <main className="wrap max-w-2xl space-y-4 pb-36 pt-8">
      <div>
        <h1 className="font-display text-3xl font-extrabold">Free music</h1>
        <p className="mt-1 text-slate-600 dark:text-slate-300">Stream and download songs from artists. No account needed to listen.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {me ? <Link to="/music/upload" className={btn}>Upload your music</Link> : <Link to="/register" className={btn}>Join to upload and gift artists</Link>}
        <Link to={me ? '/dashboard' : '/how-it-works'} className={btn2}>{me ? 'Open my account' : 'How it works'}</Link>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }} role="search">
        <input className={input} type="search" value={q} placeholder="Search songs or artists" aria-label="Search songs or artists" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm(''); }} />
        <button className={btn}>Go</button>
      </form>
      {h && h.genres.length > 0 && (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="Genres">
          <button onClick={() => setGenre('')} aria-pressed={!genre} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!genre ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>All</button>
          {h.genres.map((g) => <button key={g.genre} onClick={() => setGenre(genre === g.genre ? '' : g.genre)} aria-pressed={genre === g.genre} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${genre === g.genre ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`}>{g.genre}</button>)}
        </div>
      )}
      {searching ? (
        list.isLoading ? <p className="text-sm text-slate-500">Searching…</p>
          : list.data && list.data.tracks.length ? <Block title={term ? `Results for "${term}"` : genre} tracks={list.data.tracks} />
          : <p className="text-sm text-slate-500">No songs found.</p>
      ) : (<>
        {home.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
        {empty && <div className={`${card} text-center`}><p className="font-display font-bold">No songs yet</p><p className="mt-1 text-sm text-slate-500">Be the first artist here.</p></div>}
        {h && <Block title="Trending this week" tracks={h.trending} ranked />}
        {h && <Block title="New releases" tracks={h.newest} />}
        {h && <Block title="Most downloaded" tracks={h.topDownloads} />}
      </>)}
    </main>
  );
}

/** The public music library: anyone can browse, stream and download without an account. */
export default function PublicSongs() {
  return <Library />;
}
