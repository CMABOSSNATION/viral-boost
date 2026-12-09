import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';

export interface Track {
  id: string; title: string; artist: string; genre: string; duration: number | null; plays: number; downloads: number;
  createdAt: string; owner: string | null; cover: string | null; audio: string; status?: string; reports?: number; artistKey?: string | null; weekPlays?: number; rank?: number;
}

interface PlayerValue {
  current: Track | null; playing: boolean; position: number; duration: number;
  play: (t: Track, queue?: Track[]) => void; toggle: () => void; next: () => void; prev: () => void; seek: (s: number) => void;
}
const Ctx = createContext<PlayerValue | null>(null);
export const usePlayer = () => { const v = useContext(Ctx); if (!v) throw new Error('usePlayer outside PlayerProvider'); return v; };

/** One audio element for the whole app, so a song keeps playing while the member moves between pages. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]); const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false); const [position, setPosition] = useState(0); const [duration, setDuration] = useState(0);
  const current = index >= 0 ? queue[index] ?? null : null;
  const queueRef = useRef(queue); queueRef.current = queue;
  const indexRef = useRef(index); indexRef.current = index;
  const curRef = useRef<Track | null>(null); curRef.current = current;
  const listened = useRef(0), last = useRef(0), counted = useRef(false);

  useEffect(() => {
    const a = new Audio(); a.preload = 'metadata'; audio.current = a;
    a.onplay = () => setPlaying(true);
    a.onpause = () => setPlaying(false);
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration)) setDuration(a.duration); };
    a.ontimeupdate = () => {
      setPosition(a.currentTime);
      const d = a.currentTime - last.current; last.current = a.currentTime;
      if (d > 0 && d < 1.5) listened.current += d;                       // real playback only, not seeking
      const t = curRef.current;
      if (t && !counted.current && listened.current >= Math.min(30, (Number.isFinite(a.duration) ? a.duration : 60) * 0.5)) {
        counted.current = true; api(`/music/${t.id}/play`, { method: 'POST', body: {} }).catch(() => {});
      }
    };
    a.onended = () => { if (indexRef.current + 1 < queueRef.current.length) setIndex(indexRef.current + 1); else setPlaying(false); };
    return () => { a.pause(); a.removeAttribute('src'); audio.current = null; };
  }, []);

  useEffect(() => {
    const a = audio.current; if (!a || !current) return;
    a.src = current.audio; listened.current = 0; last.current = 0; counted.current = false;
    setPosition(0); setDuration(current.duration ?? 0);
    a.play().catch(() => setPlaying(false));
  }, [current?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const play = useCallback((t: Track, q?: Track[]) => {
    if (curRef.current?.id === t.id) { const a = audio.current; if (a) { if (a.paused) void a.play(); else a.pause(); } return; }
    const list = q && q.some((x) => x.id === t.id) ? q : [t];
    setQueue(list); setIndex(list.findIndex((x) => x.id === t.id));
  }, []);
  const toggle = useCallback(() => { const a = audio.current; if (a && curRef.current) { if (a.paused) void a.play(); else a.pause(); } }, []);
  const next = useCallback(() => setIndex((i) => (i + 1 < queueRef.current.length ? i + 1 : i)), []);
  const prev = useCallback(() => {
    const a = audio.current;
    if (a && a.currentTime > 5) { a.currentTime = 0; return; }
    setIndex((i) => (i > 0 ? i - 1 : i));
  }, []);
  const seek = useCallback((s: number) => { const a = audio.current; if (a) a.currentTime = s; }, []);

  // Lock-screen / notification controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: current.artist, artwork: current.cover ? [{ src: current.cover, sizes: '512x512' }] : [] });
    navigator.mediaSession.setActionHandler('play', toggle); navigator.mediaSession.setActionHandler('pause', toggle);
    navigator.mediaSession.setActionHandler('nexttrack', next); navigator.mediaSession.setActionHandler('previoustrack', prev);
  }, [current, toggle, next, prev]);

  const value = useMemo(() => ({ current, playing, position, duration, play, toggle, next, prev, seek }), [current, playing, position, duration, play, toggle, next, prev, seek]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const fmtTime = (s: number) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
export const fmtCount = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
