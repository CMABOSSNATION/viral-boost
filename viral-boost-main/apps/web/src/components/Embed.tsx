import { useState } from 'react';

// Only these hosts may be framed. Must match frame-src in public/_headers.
const HOSTS = ['www.tiktok.com', 'www.youtube-nocookie.com', 'www.instagram.com', 'www.facebook.com', 'platform.twitter.com', 'open.spotify.com'];
const ok = (u?: string | null) => { try { const x = new URL(u ?? ''); return x.protocol === 'https:' && HOSTS.includes(x.hostname); } catch { return false; } };

/** The platform's own public player, so members can watch the real content inside VIRAL BOOST. Liking, following and commenting still happen on the platform. */
export function Embed({ url, platform, title }: { url?: string | null; platform: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  if (!ok(url)) return null;
  const tall = platform === 'tiktok' || platform === 'instagram';
  const compact = platform === 'spotify' && /\/embed\/(track|episode)\//.test(url ?? '');   // Spotify's slim one-song player
  const tallSpotify = platform === 'spotify' && !compact;
  return (
    <div className={`relative overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 ${tall ? 'mx-auto h-[560px] w-full max-w-[340px]' : compact ? 'h-[152px] w-full' : tallSpotify ? 'h-[352px] w-full' : 'aspect-video w-full'}`}>
      {!loaded && <p className="absolute inset-0 grid place-items-center text-xs text-slate-500">Loading preview…</p>}
      <iframe src={url!} title={`Preview: ${title}`} loading="lazy" onLoad={() => setLoaded(true)} className="h-full w-full border-0"
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation" />
    </div>
  );
}
