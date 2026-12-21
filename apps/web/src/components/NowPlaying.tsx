import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { fmtTime, usePlayer } from '../lib/player';
import { ChevronDown, Cross, Download, Pause, Play, Queue, Repeat, Shuffle, SkipNext, SkipPrev } from './Icons';
import { Cover } from './PlayerBar';

const SLEEP = [{ v: 0, l: 'Off' }, { v: 15, l: '15 min' }, { v: 30, l: '30 min' }, { v: 45, l: '45 min' }, { v: 60, l: '1 hour' }];
const round = (on: boolean) => `grid h-11 w-11 place-items-center rounded-full ${on ? 'text-brand-700 dark:text-brand-400' : 'text-slate-600 dark:text-slate-300'}`;

/** The full-screen player: big cover, controls, shuffle and repeat, a sleep timer and the queue. Opens from the small bar. */
export function NowPlaying({ onClose }: { onClose: () => void }) {
  const { current, playing, position, duration, repeat, shuffle, queue, index, sleepEndsAt, toggle, next, prev, seek, cycleRepeat, toggleShuffle, jumpTo, removeFromQueue, setSleep } = usePlayer();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc); document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [onClose]);
  if (!current) return null;
  const total = duration || current.duration || 0; const left = sleepEndsAt ? Math.max(1, Math.ceil((sleepEndsAt - Date.now()) / 60_000)) : 0;
  const upNext = queue.map((t, k) => ({ t, k })).filter(({ k }) => k !== index);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Now playing" className="fixed inset-0 z-50 overflow-y-auto bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] dark:bg-ink">
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-4 px-5 py-4">
        <div className="flex items-center justify-between">
          <button onClick={onClose} aria-label="Close player" className="grid h-11 w-11 place-items-center rounded-full text-slate-700 dark:text-slate-200"><ChevronDown width="1.6em" height="1.6em" /></button>
          <p className="text-sm font-semibold">Now playing</p>
          <span className="h-11 w-11" aria-hidden="true" />
        </div>
        <div className="mx-auto w-full max-w-xs"><Cover src={current.cover} size={320} /></div>
        <div><p className="truncate text-xl font-bold">{current.title}</p><p className="truncate text-slate-600 dark:text-slate-300">{current.artist}</p></div>
        <div>
          <input type="range" aria-label="Seek" min={0} max={Math.max(1, Math.floor(total))} step={1} value={Math.min(Math.floor(position), Math.max(1, Math.floor(total)))} onChange={(e) => seek(Number(e.target.value))} className="h-1.5 w-full accent-brand-600" />
          <div className="mt-1 flex justify-between text-xs tabular-nums text-slate-500"><span>{fmtTime(position)}</span><span>{total ? fmtTime(total) : '--:--'}</span></div>
        </div>
        <div className="flex items-center justify-between">
          <button onClick={toggleShuffle} aria-label="Shuffle" aria-pressed={shuffle} className={round(shuffle)}><Shuffle width="1.4em" height="1.4em" /></button>
          <button onClick={prev} aria-label="Previous" className={round(false)}><SkipPrev width="1.6em" height="1.6em" /></button>
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-16 w-16 place-items-center rounded-full bg-brand-600 text-white">{playing ? <Pause width="1.8em" height="1.8em" /> : <Play width="1.8em" height="1.8em" />}</button>
          <button onClick={next} aria-label="Next" className={round(false)}><SkipNext width="1.6em" height="1.6em" /></button>
          <button onClick={cycleRepeat} aria-label={`Repeat: ${repeat}`} aria-pressed={repeat !== 'off'} className={`${round(repeat !== 'off')} relative`}><Repeat width="1.4em" height="1.4em" />{repeat === 'one' && <span className="absolute text-[10px] font-bold">1</span>}</button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
          <label className="flex items-center gap-2"><span className="text-slate-600 dark:text-slate-300">Sleep timer</span>
            <select value={sleepEndsAt ? '' : '0'} onChange={(e) => setSleep(Number(e.target.value) || null)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-white/20 dark:bg-ink-800">
              {sleepEndsAt && <option value="">Stops in {left} min</option>}{SLEEP.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select></label>
          <a href={current.download ?? `/api/music/${current.id}/download`} download className="inline-flex items-center gap-1.5 font-semibold text-brand-700 dark:text-brand-400"><Download />Download free</a>
        </div>
        <section aria-label="Queue">
          <h2 className="mb-2 flex items-center gap-2 text-base font-bold"><Queue />Up next</h2>
          {upNext.length === 0 ? <p className="text-sm text-slate-500">Nothing else is queued. Play a song from a list and the rest of the list is added here.</p> : (
            <ul className="divide-y divide-slate-200 dark:divide-white/10">
              {upNext.map(({ t, k }) => (
                <li key={`${t.id}-${k}`} className="flex items-center gap-3 py-2">
                  <button onClick={() => jumpTo(k)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Cover src={t.cover} size={40} /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{t.title}</span><span className="block truncate text-xs text-slate-500">{t.artist}</span></span></button>
                  <button onClick={() => removeFromQueue(k)} aria-label={`Remove ${t.title} from the queue`} className="grid h-9 w-9 place-items-center rounded-full text-slate-500"><Cross /></button>
                </li>))}
            </ul>)}
        </section>
      </div>
    </div>,
    document.body,
  );
}
