import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { fmtCount, usePlayer, type Track } from '../lib/player';
import { btn, btn2, card, input } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { Cover } from '../components/PlayerBar';
import { Download, Flag, Gift, Pause, Play, Plus } from '../components/Icons';
import { GiftSheet } from '../components/GiftSheet';
import { ShareButton } from '../components/ShareButton';
import { useMe } from '../lib/auth';

interface Home { trending: Track[]; newest: Track[]; topDownloads: Track[]; genres: { genre: string; n: number }[]; forYou: { genre: string; tracks: Track[] } | null }

function Row({ t, queue, rank }: { t: Track; queue: Track[]; rank?: number }) {
  const { current, playing, play } = usePlayer(); const [note, setNote] = useState(''); const [gifting, setGifting] = useState(false); const me = useMe().data;
  const active = current?.id === t.id;
  const report = async () => {
    if (!window.confirm('Report this song as copied, offensive or not allowed?')) return;
    try { await api(`/music/${t.id}/report`, { method: 'POST', body: {} }); setNote('Thanks, we will review it.'); } catch (e) { setNote(e instanceof ApiError ? e.message : 'Could not report'); }
  };
  return (
    <li className={`flex items-center gap-3 rounded-xl p-2 ${active ? 'bg-brand-500/10' : ''}`}>
      {rank !== undefined && <span className="w-5 shrink-0 text-center font-display text-sm font-extrabold text-slate-400">{rank}</span>}
      <button onClick={() => play(t, queue)} aria-label={`${active && playing ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`} className="relative shrink-0">
        <Cover src={t.cover} size={48} />
        <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/35 text-white">{active && playing ? <Pause /> : <Play />}</span>
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold ${active ? 'text-brand-600 dark:text-brand-400' : ''}`}>{t.title}</p>
        <p className="truncate text-xs text-slate-500">{t.artist} · {t.genre} · {fmtCount(t.plays)} plays</p>
        {note && <p className="text-xs text-slate-500">{note}</p>}
      </div>
      <ShareButton path={`/song/${t.id}`} title={`${t.title} by ${t.artist}`} text="Listen free on VIRAL BOOST" compact />
      {me?.username !== t.owner && <button onClick={() => setGifting(true)} aria-label={`Gift ${t.artist}`} title="Gift the artist" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-brand-600 hover:bg-brand-500/10 dark:text-brand-400"><Gift /></button>}
      <a href={`/api/music/${t.id}/download`} download aria-label={`Download ${t.title} free`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><Download /></a>
      <button onClick={report} aria-label={`Report ${t.title}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><Flag /></button>
      {gifting && <GiftSheet t={t} onClose={() => setGifting(false)} />}
    </li>
  );
}

function Section({ title, sub, tracks, ranked }: { title: string; sub?: string; tracks: Track[]; ranked?: boolean }) {
  if (!tracks.length) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-base font-bold">{title}</h2>{sub && <p className="text-xs text-slate-500">{sub}</p>}
      <ul className="mt-2 space-y-0.5">{tracks.map((t, i) => <Row key={t.id} t={t} queue={tracks} rank={ranked ? i + 1 : undefined} />)}</ul>
    </section>
  );
}

export default function Music() {
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [genre, setGenre] = useState('');
  const searching = !!term || !!genre;
  const home = useQuery({ queryKey: ['music-home'], queryFn: () => api<Home>('/music/home') });
  const list = useQuery({ queryKey: ['music-list', term, genre], enabled: searching, queryFn: () => api<{ tracks: Track[] }>(`/music?q=${encodeURIComponent(term)}&genre=${encodeURIComponent(genre)}`) });
  const h = home.data; const empty = h && !h.trending.length && !h.newest.length;
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Music" sub="Stream and download free songs from artists like you" action={<Link to="/music/upload" className={`${btn} !px-4 !py-2.5`}><Plus width="1.1em" height="1.1em" />Upload</Link>} />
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
          : list.data && list.data.tracks.length ? <Section title={term ? `Results for "${term}"` : genre} tracks={list.data.tracks} />
          : <p className="text-sm text-slate-500">No songs found.</p>
      ) : (<>
        {home.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
        {empty && <div className={`${card} text-center`}><p className="font-display font-bold">No songs yet</p><p className="mt-1 text-sm text-slate-500">Be the first artist here. Upload a song and anyone can stream or download it free.</p><Link to="/music/upload" className={`${btn2} mt-4`}>Upload a song</Link></div>}
        {h?.forYou && <Section title="Picked for you" sub={`More ${h.forYou.genre}, based on what you play`} tracks={h.forYou.tracks} />}
        {h && <Section title="Trending this week" tracks={h.trending} ranked />}
        {h && <Section title="New releases" tracks={h.newest} />}
        {h && <Section title="Most downloaded" tracks={h.topDownloads} />}
      </>)}
    </div>
  );
}

