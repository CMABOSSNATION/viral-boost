import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';

export interface Track {
  id: string; title: string; artist: string; genre: string; duration: number | null; plays: number; downloads: number;
  createdAt: string; owner: string | null; cover: string | null; audio: string; status?: string; reports?: number; artistKey?: string | null; weekPlays?: number; rank?: number;
  /** Not one of our songs (a free-to-share file): no play count is sent, and `download` is its own download link. */
  external?: boolean; hasVideo?: boolean; download?: string; albumId?: string | null; trackNo?: number | null;
}
export type PlayMode = 'audio' | 'video';
export type Repeat = 'off' | 'all' | 'one';

interface PlayerValue {
  current: Track | null; playing: boolean; position: number; duration: number; mode: PlayMode; repeat: Repeat;
  play: (t: Track, queue?: Track[], mode?: PlayMode) => void; toggle: () => void; pause: () => void; next: () => void; prev: () => void; seek: (s: number) => void;
  setMode: (m: PlayMode) => void; cycleRepeat: () => void; stop: () => void; attachVideo: (el: HTMLElement | null) => void;
  queue: Track[]; index: number; shuffle: boolean; sleepEndsAt: number | null;
  toggleShuffle: () => void; playNext: (t: Track) => void; addToQueue: (t: Track) => void; removeFromQueue: (i: number) => void; jumpTo: (i: number) => void; setSleep: (minutes: number | null) => void;
}
const Ctx = createContext<PlayerValue | null>(null);
export const usePlayer = () => { const v = useContext(Ctx); if (!v) throw new Error('usePlayer outside PlayerProvider'); return v; };

/**
 * One player for the whole app, mounted above the router, so what is playing keeps playing while the visitor moves between pages.
 * Audio mode uses a plain audio element (it keeps going with the screen off and shows lock-screen controls); video mode swaps the same position into a video element.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null); const video = useRef<HTMLVideoElement | null>(null); const host = useRef<HTMLElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]); const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false); const [position, setPosition] = useState(0); const [duration, setDuration] = useState(0);
  const [mode, setModeState] = useState<PlayMode>('audio'); const [repeat, setRepeat] = useState<Repeat>('off');
  const current = index >= 0 ? queue[index] ?? null : null;
  const queueRef = useRef(queue); queueRef.current = queue;
  const indexRef = useRef(index); indexRef.current = index;
  const curRef = useRef<Track | null>(null); curRef.current = current;
  const modeRef = useRef<PlayMode>('audio'); const repeatRef = useRef<Repeat>('off'); repeatRef.current = repeat;
  const listened = useRef(0), last = useRef(0), counted = useRef(false), lastSec = useRef(-1);
  const [shuffle, setShuffle] = useState(false); const shuffleRef = useRef(false); shuffleRef.current = shuffle;
  const played = useRef<Set<string>>(new Set()); const trail = useRef<number[]>([]); const prevIdx = useRef(-1); const skipTrail = useRef(false);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null); const sleepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Which queue position comes next: in order, or a random song not yet heard when shuffle is on. -1 means the queue is finished. */
  const pickNext = useCallback((): number => {
    const q = queueRef.current, i = indexRef.current, len = q.length;
    if (len === 0) return -1;
    if (shuffleRef.current && len > 1) {
      const fresh = q.map((_, k) => k).filter((k) => k !== i && !played.current.has(q[k]!.id));
      if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)]!;
      if (repeatRef.current === 'all') { played.current = new Set(); const others = q.map((_, k) => k).filter((k) => k !== i); return others[Math.floor(Math.random() * others.length)]!; }
      return -1;
    }
    if (i + 1 < len) return i + 1;
    return repeatRef.current === 'all' ? 0 : -1;
  }, []);

  const active = useCallback((): HTMLMediaElement | null => (modeRef.current === 'video' && video.current ? video.current : audio.current), []);

  const bind = useCallback((m: HTMLMediaElement) => {
    const on = (fn: () => void) => () => { if (m === active()) fn(); };                  // only the element in use may change the state
    m.onplay = on(() => setPlaying(true));
    m.onpause = on(() => setPlaying(false));
    m.onloadedmetadata = on(() => { if (Number.isFinite(m.duration)) setDuration(m.duration); });
    m.ontimeupdate = on(() => {
      setPosition(m.currentTime);
      const d = m.currentTime - last.current; last.current = m.currentTime;
      if (d > 0 && d < 1.5) listened.current += d;                                       // real playback only, not seeking
      const t = curRef.current;
      if (t && !t.external && !counted.current && listened.current >= Math.min(30, (Number.isFinite(m.duration) ? m.duration : 60) * 0.5)) {
        counted.current = true; api(`/music/${t.id}/play`, { method: 'POST', body: {} }).catch(() => {});
      }
      const sec = Math.floor(m.currentTime);
      if (sec !== lastSec.current && 'mediaSession' in navigator && Number.isFinite(m.duration) && m.duration > 0) {
        lastSec.current = sec;
        try { navigator.mediaSession.setPositionState({ duration: m.duration, position: Math.min(m.currentTime, m.duration), playbackRate: m.playbackRate || 1 }); } catch { /* not supported */ }
      }
    });
    m.onended = on(() => {
      const i = indexRef.current;
      if (repeatRef.current === 'one') { m.currentTime = 0; void m.play(); return; }
      const k = pickNext();
      if (k < 0) setPlaying(false);
      else if (k === i) { m.currentTime = 0; void m.play(); }
      else setIndex(k);
    });
  }, [active, pickNext]);

  useEffect(() => {
    const a = new Audio(); a.preload = 'metadata'; audio.current = a; bind(a);
    return () => { a.pause(); a.removeAttribute('src'); audio.current = null; video.current?.pause(); };
  }, [bind]);

  const ensureVideo = useCallback(() => {
    if (!video.current) { const v = document.createElement('video'); v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'metadata'; v.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000'; bind(v); video.current = v; }
    if (host.current && video.current.parentElement !== host.current) host.current.appendChild(video.current);
    return video.current;
  }, [bind]);

  useEffect(() => {
    const t = curRef.current; if (!t) return;
    if (modeRef.current === 'video' && !t.hasVideo) { modeRef.current = 'audio'; setModeState('audio'); }
    if (modeRef.current === 'video') ensureVideo();
    const a = active(); if (!a) return;
    const other = a === audio.current ? video.current : audio.current; if (other) { other.pause(); other.removeAttribute('src'); other.load(); }
    played.current.add(t.id);
    if (prevIdx.current >= 0 && prevIdx.current !== indexRef.current && !skipTrail.current) trail.current.push(prevIdx.current);
    skipTrail.current = false; prevIdx.current = indexRef.current;
    a.src = t.audio; listened.current = 0; last.current = 0; counted.current = false; lastSec.current = -1;
    setPosition(0); setDuration(t.duration ?? 0);
    a.play().catch(() => setPlaying(false));
  }, [current?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const setMode = useCallback((next: PlayMode) => {
    const t = curRef.current; if (!t || next === modeRef.current || (next === 'video' && !t.hasVideo)) return;
    const from = active(); if (!from) return;
    const wasPlaying = !from.paused, at = from.currentTime;
    if (next === 'video') ensureVideo();
    modeRef.current = next; setModeState(next);
    const to = active(); if (!to) return;
    from.pause(); from.removeAttribute('src'); from.load();
    to.src = t.audio;
    to.addEventListener('loadedmetadata', () => { to.currentTime = at; if (wasPlaying) to.play().catch(() => setPlaying(false)); }, { once: true });
  }, [active, ensureVideo]);

  const play = useCallback((t: Track, q?: Track[], m?: PlayMode) => {
    if (curRef.current?.id === t.id) {
      if (m && t.hasVideo) { setMode(m); const a = active(); if (a?.paused) void a.play(); return; }
      const a = active(); if (a) { if (a.paused) void a.play(); else a.pause(); } return;
    }
    modeRef.current = t.hasVideo && m === 'video' ? 'video' : 'audio'; setModeState(modeRef.current);
    const list = q && q.some((x) => x.id === t.id) ? q : [t];
    played.current = new Set(); trail.current = []; prevIdx.current = -1;
    setQueue(list); setIndex(list.findIndex((x) => x.id === t.id));
  }, [active, setMode]);
  const toggle = useCallback(() => { const a = active(); if (a && curRef.current) { if (a.paused) void a.play(); else a.pause(); } }, [active]);
  const pause = useCallback(() => { active()?.pause(); }, [active]);
  const next = useCallback(() => {
    const k = pickNext(); if (k < 0) return;
    if (k === indexRef.current) { const a = active(); if (a) { a.currentTime = 0; void a.play(); } } else setIndex(k);
  }, [active, pickNext]);
  const prev = useCallback(() => {
    const a = active();
    if (a && a.currentTime > 5) { a.currentTime = 0; return; }
    if (shuffleRef.current) { const j = trail.current.pop(); if (j !== undefined && queueRef.current[j]) { skipTrail.current = true; setIndex(j); } else if (a) a.currentTime = 0; return; }
    setIndex((i) => (i > 0 ? i - 1 : i));
  }, [active]);
  const seek = useCallback((s: number) => { const a = active(); if (a) a.currentTime = s; }, [active]);
  const cycleRepeat = useCallback(() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')), []);
  const stop = useCallback(() => {
    for (const m of [audio.current, video.current]) if (m) { m.pause(); m.removeAttribute('src'); m.load(); }
    modeRef.current = 'audio'; setModeState('audio'); setQueue([]); setIndex(-1); setPlaying(false); setPosition(0); setDuration(0);
  }, []);
  const toggleShuffle = useCallback(() => { played.current = new Set(curRef.current ? [curRef.current.id] : []); setShuffle((v) => !v); }, []);
  const playNext = useCallback((t: Track) => {
    const cur = curRef.current; if (!cur) { play(t); return; } if (t.id === cur.id) return;
    const q = queueRef.current.filter((x) => x.id !== t.id); const i = q.findIndex((x) => x.id === cur.id);
    q.splice(i + 1, 0, t); setQueue(q); setIndex(i);
  }, [play]);
  const addToQueue = useCallback((t: Track) => { if (!curRef.current) { play(t); return; } if (!queueRef.current.some((x) => x.id === t.id)) setQueue([...queueRef.current, t]); }, [play]);
  const removeFromQueue = useCallback((k: number) => {
    const i = indexRef.current; if (k === i || k < 0 || k >= queueRef.current.length) return;     // the song that is playing stays
    setQueue(queueRef.current.filter((_, n) => n !== k)); if (k < i) setIndex(i - 1);
  }, []);
  const jumpTo = useCallback((k: number) => { if (k >= 0 && k < queueRef.current.length && k !== indexRef.current) setIndex(k); }, []);
  const setSleep = useCallback((minutes: number | null) => {
    if (sleepTimer.current) { clearTimeout(sleepTimer.current); sleepTimer.current = null; }
    if (!minutes) { setSleepEndsAt(null); return; }
    setSleepEndsAt(Date.now() + minutes * 60_000);
    sleepTimer.current = setTimeout(() => { active()?.pause(); setSleepEndsAt(null); sleepTimer.current = null; }, minutes * 60_000);
  }, [active]);
  useEffect(() => () => { if (sleepTimer.current) clearTimeout(sleepTimer.current); }, []);
  const attachVideo = useCallback((el: HTMLElement | null) => { host.current = el; if (el && video.current) el.appendChild(video.current); }, []);

  // Lock-screen / notification / headset controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: current.title, artist: current.artist, artwork: current.cover ? [{ src: current.cover, sizes: '512x512' }] : [] });
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => { try { ms.setActionHandler(a, h); } catch { /* action not supported here */ } };
    set('play', () => { void active()?.play(); }); set('pause', () => pause()); set('stop', () => stop());
    set('nexttrack', queue.length > 1 ? next : null); set('previoustrack', queue.length > 1 ? prev : null);
    set('seekto', (d) => { if (d.seekTime !== undefined) seek(d.seekTime); });
    set('seekbackward', (d) => seek(Math.max(0, (active()?.currentTime ?? 0) - (d.seekOffset ?? 10))));
    set('seekforward', (d) => seek((active()?.currentTime ?? 0) + (d.seekOffset ?? 10)));
  }, [current, queue.length, active, pause, stop, next, prev, seek]);
  useEffect(() => { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = current ? (playing ? 'playing' : 'paused') : 'none'; }, [playing, current]);

  const value = useMemo(() => ({ current, playing, position, duration, mode, repeat, play, toggle, pause, next, prev, seek, setMode, cycleRepeat, stop, attachVideo, queue, index, shuffle, sleepEndsAt, toggleShuffle, playNext, addToQueue, removeFromQueue, jumpTo, setSleep }),
    [current, playing, position, duration, mode, repeat, play, toggle, pause, next, prev, seek, setMode, cycleRepeat, stop, attachVideo, queue, index, shuffle, sleepEndsAt, toggleShuffle, playNext, addToQueue, removeFromQueue, jumpTo, setSleep]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const fmtTime = (s: number) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
export const fmtCount = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
