import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { useSeo } from '../../seo/useSeo';
import { fmtCount, type Track } from '../../lib/player';
import { rememberNext } from '../../lib/next';
import { btn, btn2 } from '../../lib/ui';
import { Cover } from '../../components/PlayerBar';
import { ShareButton } from '../../components/ShareButton';
import { GiftSheet } from '../../components/GiftSheet';
import { Download, Gift } from '../../components/Icons';

/** A song's own public page: anyone can listen and download without signing in. Sharing this link is how music reaches new fans. */
export default function PublicSong() {
  const { id = '' } = useParams(); const me = useMe().data; const [gifting, setGifting] = useState(false);
  const q = useQuery({ queryKey: ['song', id], queryFn: () => api<{ track: Track }>(`/music/${id}`), retry: false });
  const t = q.data?.track;
  useSeo(`/song/${id}`, t ? { title: `${t.title} by ${t.artist}`, description: `Listen to "${t.title}" by ${t.artist} free on VIRAL BOOST. ${t.genre}. Stream or download it, and gift the artist.` } : { title: 'Song', noindex: !q.isLoading });
  const listened = useRef(0), last = useRef(0), counted = useRef(false);   // a listen counts after 30 s of real playback

  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!t) return (
    <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">Song not found</h1>
      <p className="text-slate-500">This song is no longer available.</p><Link to="/" className={btn}>Go to VIRAL BOOST</Link></main>
  );
  return (
    <main className="wrap max-w-lg space-y-5 py-8">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
        {t.cover ? <img src={t.cover} alt={`Cover of ${t.title}`} className="aspect-square w-full object-cover" /> : <div className="grid aspect-square w-full place-items-center bg-boost-btn"><Cover src={null} size={96} /></div>}
      </div>
      <div>
        <h1 className="font-display text-2xl font-extrabold">{t.title}</h1>
        <p className="mt-1 text-slate-600 dark:text-slate-300">{t.artist} · {t.genre}</p>
        <p className="mt-1 text-sm text-slate-500">{fmtCount(t.plays)} plays · {fmtCount(t.downloads)} downloads</p>
      </div>
      <audio controls preload="none" src={t.audio} className="w-full"
        onTimeUpdate={(e) => {
          const a = e.currentTarget; const d = a.currentTime - last.current; last.current = a.currentTime;
          if (d > 0 && d < 1.5) listened.current += d;
          if (!counted.current && listened.current >= Math.min(30, (Number.isFinite(a.duration) ? a.duration : 60) * 0.5)) { counted.current = true; api(`/music/${t.id}/play`, { method: 'POST', body: {} }).catch(() => {}); }
        }} />
      <div className="grid grid-cols-2 gap-3">
        <a href={`/api/music/${t.id}/download`} download className={btn}><Download width="1.1em" height="1.1em" />Download free</a>
        <ShareButton path={`/song/${t.id}`} title={`${t.title} by ${t.artist}`} text="Listen free on VIRAL BOOST" />
      </div>
      {me
        ? <button onClick={() => setGifting(true)} className={`${btn2} w-full`}><Gift width="1.1em" height="1.1em" />Gift {t.artist}</button>
        : <Link to="/register" onClick={() => rememberNext(`/song/${t.id}`)} className={`${btn2} w-full`}><Gift width="1.1em" height="1.1em" />Sign up to gift {t.artist}</Link>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-white/10 dark:bg-ink-800 dark:shadow-none">
        <p className="font-display font-bold">More on VIRAL BOOST</p>
        <p className="mt-1 text-sm text-slate-500">Earn real money from simple tasks, discover free music, and buy and sell safely with mobile money.</p>
        <Link to={me ? '/music' : '/register'} className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">{me ? 'Open the music library' : 'Create a free account'}</Link>
      </section>
      {gifting && <GiftSheet t={t} onClose={() => setGifting(false)} />}
    </main>
  );
}
