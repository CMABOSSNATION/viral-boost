import { useEffect, useRef, useState } from 'react';
import { NowPlaying } from './NowPlaying';
import { usePlayer, fmtTime } from '../lib/player';
import { Cross, Download, Note, Pause, Play, SkipNext, SkipPrev } from './Icons';

export function Cover({ src, size = 44 }: { src: string | null; size?: number }) {
  return src
    ? <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-lg bg-brand-600 text-white" style={{ width: size, height: size }}><Note width="1.3em" height="1.3em" /></span>;
}

const pill = (on: boolean) => `rounded-full px-3 py-1 text-xs font-semibold ${on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`;

/** The one player bar for the whole app. `offset` lifts it above the app's bottom menu; public pages have no bottom menu, so they pass offset={false}. */
export function PlayerBar({ offset = true }: { offset?: boolean }) {
  const { current, playing, position, duration, mode, repeat, toggle, next, prev, seek, setMode, cycleRepeat, stop, attachVideo } = usePlayer();
  const box = useRef<HTMLDivElement>(null); const here = !!current; const [open, setOpen] = useState(false);
  // Tell the rest of the page how tall the bar is, so the footer and the YouTube mini-player stay clear of it.
  useEffect(() => {
    const el = box.current; if (!el || !here) return;
    const set = () => { document.documentElement.style.setProperty('--vb-bar-h', `${Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top))}px`); window.dispatchEvent(new Event('vb:bar')); };
    const ro = new ResizeObserver(set); ro.observe(el); window.addEventListener('resize', set); set();
    return () => { ro.disconnect(); window.removeEventListener('resize', set); document.documentElement.style.setProperty('--vb-bar-h', '0px'); window.dispatchEvent(new Event('vb:bar')); };
  }, [here, offset]);
  if (!current) return null;
  const total = duration || current.duration || 0; const multi = true;
  return (
    <div ref={box} className={`fixed inset-x-0 z-20 px-2 ${offset ? 'bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-[calc(0.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(0.5rem+env(safe-area-inset-bottom))]'}`}>
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lift backdrop-blur dark:border-white/10 dark:bg-ink-800/95">
        <div ref={attachVideo} className={mode === 'video' ? 'mb-2 aspect-video overflow-hidden rounded-xl bg-black' : 'hidden'} />
        <div className="flex items-center gap-3">
          {mode === 'audio'
            ? <button type="button" onClick={() => setOpen(true)} aria-label={`Open player: ${current.title}`} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Cover src={current.cover} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{current.title}</span><span className="block truncate text-xs text-slate-500">{current.artist}</span></span></button>
            : <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{current.title}</p><p className="truncate text-xs text-slate-500">{current.artist}</p></div>}
          <button onClick={prev} aria-label="Previous" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><SkipPrev /></button>
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-11 w-11 place-items-center rounded-full bg-brand-600 text-white shadow-sm">{playing ? <Pause /> : <Play />}</button>
          <button onClick={next} aria-label="Next" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><SkipNext /></button>
          <a href={current.download ?? `/api/music/${current.id}/download`} download aria-label="Download this file free" className="grid h-9 w-9 place-items-center rounded-full text-slate-600 dark:text-slate-300"><Download /></a>
          <button onClick={stop} aria-label="Close player" className="grid h-9 w-9 place-items-center rounded-full text-slate-500"><Cross /></button>
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] tabular-nums text-slate-500">
          <span>{fmtTime(position)}</span>
          <input type="range" aria-label="Seek" min={0} max={Math.max(1, Math.floor(total))} step={1} value={Math.min(Math.floor(position), Math.max(1, Math.floor(total)))}
            onChange={(e) => seek(Number(e.target.value))} className="h-1 min-w-0 flex-1 accent-brand-600" />
          <span>{total ? fmtTime(total) : '--:--'}</span>
        </div>
        {(current.hasVideo || multi) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {current.hasVideo && (<span role="group" aria-label="Play as" className="flex gap-1"><button className={pill(mode === 'audio')} aria-pressed={mode === 'audio'} onClick={() => setMode('audio')}>Audio only</button><button className={pill(mode === 'video')} aria-pressed={mode === 'video'} onClick={() => setMode('video')}>Video</button></span>)}
            <button className={pill(repeat !== 'off')} onClick={cycleRepeat} aria-label={`Repeat: ${repeat}`}>Repeat {repeat === 'off' ? 'off' : repeat === 'all' ? 'all' : 'one'}</button>
          </div>
        )}
      </div>
      {open && mode === 'audio' && <NowPlaying onClose={() => setOpen(false)} />}
    </div>
  );
}
