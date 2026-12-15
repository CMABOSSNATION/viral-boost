import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlayer } from './player';
import { Cross, Pause, Play } from '../components/Icons';

/**
 * One YouTube player for the whole site. On a watch page it sits in the page's player slot; when the visitor moves to another page
 * while it is playing, the same player shrinks into a mini player at the corner and keeps playing without reloading.
 * It is always YouTube's own visible player (never audio-only, never hidden), as the YouTube API terms require.
 */
const ORIGIN = 'https://www.youtube-nocookie.com';
const CHROME = 44;
export interface YtVideo { id: string; title: string; channel: string; path: string }
interface Api { video: YtVideo | null; playing: boolean; attach: (v: YtVideo, el: HTMLElement) => void; release: (el: HTMLElement) => void; toggle: () => void; close: () => void }
const Ctx = createContext<Api | null>(null);
export const useYouTubeDock = () => { const v = useContext(Ctx); if (!v) throw new Error('useYouTubeDock outside YouTubeDockProvider'); return v; };

export function YouTubeDockProvider({ children }: { children: ReactNode }) {
  const player = usePlayer(); const nav = useNavigate();
  const [video, setVideo] = useState<YtVideo | null>(null); const [slot, setSlot] = useState<HTMLElement | null>(null); const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null); const box = useRef<HTMLDivElement>(null); const playingRef = useRef(false); playingRef.current = playing; const videoRef = useRef<YtVideo | null>(null);
  const cmd = useCallback((func: string) => { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: '' }), ORIGIN); }, []);

  const attach = useCallback((v: YtVideo, el: HTMLElement) => { if (videoRef.current?.id !== v.id) setPlaying(false); videoRef.current = v; setVideo(v); setSlot(el); }, []);
  const release = useCallback((el: HTMLElement) => { setSlot((s) => (s === el ? null : s)); if (!playingRef.current) { videoRef.current = null; setVideo(null); } }, []);
  const toggle = useCallback(() => cmd(playingRef.current ? 'pauseVideo' : 'playVideo'), [cmd]);
  const close = useCallback(() => { cmd('pauseVideo'); videoRef.current = null; setVideo(null); setPlaying(false); }, [cmd]);

  // What the player tells us: 1 = playing, 3 = buffering, 2 = paused, 0 = ended.
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== frame.current?.contentWindow) return;
      let d: any; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      const st = d?.event === 'onStateChange' ? d.info : d?.event === 'infoDelivery' ? d.info?.playerState : undefined;
      if (typeof st === 'number') setPlaying(st === 1 || st === 3);
    };
    window.addEventListener('message', h); return () => window.removeEventListener('message', h);
  }, []);

  // Only one thing plays at a time: starting YouTube pauses our player, and starting a song pauses YouTube.
  useEffect(() => { if (playing && player.playing) player.pause(); }, [playing]);                       // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (player.playing && playingRef.current) cmd('pauseVideo'); }, [player.playing, cmd]);

  // Place the player: over the watch page's slot, or in the corner.
  useEffect(() => {
    const b = box.current; if (!video || !b) return;
    const put = (l: number, t: number, w: number, h: number) => { b.style.left = `${l}px`; b.style.top = `${t}px`; b.style.width = `${w}px`; b.style.height = `${h}px`; };
    if (slot) {
      let raf = 0; const tick = () => { if (!slot.isConnected) return; const r = slot.getBoundingClientRect(); put(r.left, r.top, r.width, r.height); raf = requestAnimationFrame(tick); };
      tick(); return () => cancelAnimationFrame(raf);
    }
    const place = () => {
      const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vb-bar-h')) || 0;
      const w = Math.min(300, window.innerWidth * 0.72), total = (w * 9) / 16 + CHROME;
      put(window.innerWidth - w - 12, window.innerHeight - total - 16 - bar, w, total);
    };
    place(); window.addEventListener('resize', place); window.addEventListener('vb:bar', place);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('vb:bar', place); };
  }, [video, slot]);

  const value = useMemo(() => ({ video, playing, attach, release, toggle, close }), [video, playing, attach, release, toggle, close]);
  const docked = !slot;
  return (
    <Ctx.Provider value={value}>
      {children}
      {video && (
        <div ref={box} className="fixed z-30 flex flex-col overflow-hidden rounded-2xl bg-black shadow-lift" style={{ left: 0, top: 0, width: 0, height: 0 }} role={docked ? 'region' : undefined} aria-label={docked ? 'Mini video player' : undefined}>
          {docked && (
            <div className="flex shrink-0 items-center gap-1 bg-navy-900 px-2 text-white" style={{ height: CHROME }}>
              <button onClick={() => nav(video.path)} className="min-w-0 flex-1 truncate text-left text-xs font-semibold" aria-label={`Open ${video.title}`}>{video.title}</button>
              <button onClick={toggle} aria-label={playing ? 'Pause video' : 'Play video'} className="grid h-9 w-9 place-items-center rounded-full bg-white/15">{playing ? <Pause /> : <Play />}</button>
              <button onClick={close} aria-label="Close video" className="grid h-9 w-9 place-items-center rounded-full"><Cross /></button>
            </div>
          )}
          <iframe ref={frame} title={`YouTube video player: ${video.title}`} className="min-h-0 w-full flex-1 border-0" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
            src={`${ORIGIN}/embed/${video.id}?rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
            onLoad={() => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ORIGIN)} />
        </div>
      )}
    </Ctx.Provider>
  );
}

/** The empty frame on a watch page that the shared player sits over. */
export function YouTubeSlot({ video }: { video: YtVideo }) {
  const yt = useYouTubeDock(); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; yt.attach(video, el); return () => yt.release(el); }, [video.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} role="region" aria-label="Video player" className="aspect-video w-full rounded-2xl bg-black" />;
}
