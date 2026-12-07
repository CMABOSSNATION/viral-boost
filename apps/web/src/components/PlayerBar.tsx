import { usePlayer, fmtTime } from '../lib/player';
import { Download, Note, Pause, Play, SkipNext, SkipPrev } from './Icons';

export function Cover({ src, size = 44 }: { src: string | null; size?: number }) {
  return src
    ? <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-lg bg-boost-btn text-white" style={{ width: size, height: size }}><Note width="1.3em" height="1.3em" /></span>;
}

/** Mini player pinned above the bottom bar. */
/** `offset` lifts the bar above the app's bottom menu; public pages have no bottom menu, so they pass offset={false}. */
export function PlayerBar({ offset = true }: { offset?: boolean }) {
  const { current, playing, position, duration, toggle, next, prev, seek } = usePlayer();
  if (!current) return null;
  const total = duration || current.duration || 0;
  return (
    <div className={`fixed inset-x-0 z-20 px-2 ${offset ? 'bottom-[calc(4.6rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(0.5rem+env(safe-area-inset-bottom))]'}`}>
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lift backdrop-blur dark:border-white/10 dark:bg-ink-800/95">
        <div className="flex items-center gap-3">
          <Cover src={current.cover} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{current.title}</p><p className="truncate text-xs text-slate-500">{current.artist}</p></div>
          <button onClick={prev} aria-label="Previous song" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><SkipPrev /></button>
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-11 w-11 place-items-center rounded-full bg-brand-600 text-white shadow-sm">{playing ? <Pause /> : <Play />}</button>
          <button onClick={next} aria-label="Next song" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><SkipNext /></button>
          <a href={`/api/music/${current.id}/download`} download aria-label="Download this song free" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><Download /></a>
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] tabular-nums text-slate-500">
          <span>{fmtTime(position)}</span>
          <input type="range" aria-label="Seek" min={0} max={Math.max(1, Math.floor(total))} step={1} value={Math.min(Math.floor(position), Math.max(1, Math.floor(total)))}
            onChange={(e) => seek(Number(e.target.value))} className="h-1 min-w-0 flex-1 accent-brand-600" />
          <span>{total ? fmtTime(total) : '--:--'}</span>
        </div>
      </div>
    </div>
  );
}
