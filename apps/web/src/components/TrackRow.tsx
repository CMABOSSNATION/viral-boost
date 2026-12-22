import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useBase } from '../lib/base';
import { useLike } from '../lib/library';
import { fmtCount, usePlayer, type Track } from '../lib/player';
import { Cover } from './PlayerBar';
import { TrackMenu } from './TrackMenu';
import { Heart, HeartFill, Menu, Pause, Play } from './Icons';

/** One song in a list: tap the cover to play, the heart to like it, the dots for everything else. */
export function TrackRow({ t, queue, rank, href, extra }: { t: Track; queue: Track[]; rank?: number; href?: string; extra?: ReactNode }) {
  const { current, playing, play } = usePlayer(); const { liked, toggle } = useLike(t.id); const [menu, setMenu] = useState(false); const inApp = useBase() !== '';
  const active = current?.id === t.id;
  const title = <span className={`block truncate text-sm font-bold ${active ? 'text-brand-700 dark:text-brand-400' : ''}`}>{t.title}</span>;
  const sub = <span className="block truncate text-xs text-slate-500">{t.artist} · {t.genre} · {fmtCount(t.plays)} plays</span>;
  return (
    <li className={`flex items-center gap-2.5 rounded-xl p-2 ${active ? 'bg-brand-600/10' : ''}`}>
      {rank !== undefined && <span className="w-5 shrink-0 text-center text-sm font-bold text-slate-400">{rank}</span>}
      <button onClick={() => play(t, queue)} aria-label={`${active && playing ? 'Pause' : 'Play'} ${t.title} by ${t.artist}`} className="relative shrink-0">
        <Cover src={t.cover} size={48} />
        <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/35 text-white">{active && playing ? <Pause /> : <Play />}</span>
      </button>
      {href && !inApp ? <Link to={href} className="min-w-0 flex-1">{title}{sub}</Link> : <div className="min-w-0 flex-1">{title}{sub}</div>}
      {extra}
      {!t.external && <button onClick={() => void toggle()} aria-label={liked ? `Unlike ${t.title}` : `Like ${t.title}`} aria-pressed={liked} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${liked ? 'text-rose-600' : 'text-slate-500'}`}>{liked ? <HeartFill /> : <Heart />}</button>}
      <button onClick={() => setMenu(true)} aria-label={`More options for ${t.title}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500"><Menu /></button>
      {menu && <TrackMenu t={t} onClose={() => setMenu(false)} />}
    </li>
  );
}
