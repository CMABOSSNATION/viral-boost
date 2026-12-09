import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { fmtCount, type Track } from '../../lib/player';
import { btn, btn2, card } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { Cover } from '../../components/PlayerBar';
import { GiftSheet } from '../../components/GiftSheet';
import { ShareButton } from '../../components/ShareButton';
import { MusicIcon } from '../../components/MusicIcon';
import { Gift } from '../../components/Icons';

interface Artist { key: string; name: string; bio: string | null; link: string | null; songs: Track[]; totals: { songs: number; plays: number; downloads: number; playsThisWeek: number } }

/** An artist's own public page: songs, plays and a gift button that works with no account. Shared by the artist as their link. */
export default function PublicArtist() {
  const { key = '' } = useParams(); const [gift, setGift] = useState<Track | null>(null);
  const q = useQuery({ queryKey: ['artist', key], queryFn: () => api<Artist>(`/music/artist/${key}`), retry: false });
  const a = q.data;
  useSeo(`/artist/${key}`, a ? { title: `${a.name}: songs, downloads and gifts`, description: `${a.name}${a.bio ? `: ${a.bio.slice(0, 120)}` : ''} Listen free and gift ${a.name} on VIRAL BOOST.` } : { title: 'Artist', noindex: true });
  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!a) return <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">Artist not found</h1><p className="text-slate-500">This page is not available.</p><Link to="/songs" className={btn}>Browse music</Link></main>;
  const top = a.songs[0];
  return (
    <main className="wrap max-w-2xl space-y-5 py-8">
      <header className="flex items-center gap-4"><MusicIcon size={72} /><div className="min-w-0"><h1 className="font-display text-3xl font-extrabold leading-tight">{a.name}</h1><p className="text-sm text-slate-500">{a.totals.songs} song{a.totals.songs === 1 ? '' : 's'} · {fmtCount(a.totals.plays)} plays · {fmtCount(a.totals.playsThisWeek)} this week</p></div></header>
      {a.bio && <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{a.bio}</p>}
      {a.link && <p className="text-sm"><a href={a.link} target="_blank" rel="nofollow ugc noopener noreferrer" className="font-semibold text-brand-600 underline dark:text-brand-400">Artist link</a></p>}
      <div className="flex flex-wrap gap-3">
        {top && <button className={btn} onClick={() => setGift(top)}><Gift width="1.1em" height="1.1em" />Gift {a.name} with mobile money</button>}
        <ShareButton path={`/artist/${a.key}`} title={`${a.name} on VIRAL BOOST`} text={`Listen to ${a.name} free on VIRAL BOOST`} />
      </div>
      <p className="text-xs text-slate-500">Gift any amount from MTN MoMo or Airtel Money. No account needed.</p>
      <section aria-labelledby="songs"><h2 id="songs" className="mb-2 font-display text-lg font-extrabold">Songs</h2>
        <ul className="space-y-2">{a.songs.map((t, i) => (
          <li key={t.id} className={`${card} flex items-center gap-3 !p-3`}>
            <span className="w-5 text-center text-xs font-bold tabular-nums text-slate-500">{i + 1}</span>
            <Link to={`/song/${t.id}`} className="flex min-w-0 flex-1 items-center gap-3"><Cover src={t.cover} size={44} /><span className="min-w-0"><span className="block truncate font-semibold">{t.title}</span><span className="text-xs text-slate-500">{t.genre} · {fmtCount(t.plays)} plays</span></span></Link>
            <button className={`${btn2} !px-3 !py-2 text-sm`} onClick={() => setGift(t)} aria-label={`Gift for ${t.title}`}>Gift</button>
          </li>))}</ul>
        {!a.songs.length && <p className="text-sm text-slate-500">No songs yet.</p>}
      </section>
      {gift && <GiftSheet t={gift} onClose={() => setGift(null)} />}
    </main>
  );
}
