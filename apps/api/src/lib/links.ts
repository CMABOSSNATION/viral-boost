// Understands links to public content on the big platforms. Pure functions (no I/O) except resolveShortLink / isUrlFlagged.
// Nothing here needs any platform's permission: it only reads the URL and builds each platform's public embed address.

export type LinkInfo = {
  platform: 'tiktok' | 'youtube' | 'instagram' | 'facebook' | 'x' | 'spotify' | 'website';
  kind: 'content' | 'profile' | 'other';
  url: string;               // canonical form we store and open
  embedUrl: string | null;   // player URL on an allow-listed host
  handle: string | null;     // profile handle (follow / subscribe)
  short: boolean;            // a redirecting short link that must be resolved first
};

/** Hosts we are willing to embed. The web app's CSP frame-src must list the same hosts. */
export const EMBED_HOSTS = ['www.tiktok.com', 'www.youtube-nocookie.com', 'www.instagram.com', 'www.facebook.com', 'platform.twitter.com', 'open.spotify.com'];
export const isAllowedEmbed = (u: string | null | undefined) => {
  try { const x = new URL(u ?? ''); return x.protocol === 'https:' && EMBED_HOSTS.includes(x.hostname); } catch { return false; }
};

const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'is.gd', 'rebrand.ly', 'shorturl.at', 'ow.ly', 'buff.ly', 'tiny.cc', 'rb.gy', 'lnkd.in']);
export const isShortener = (host: string) => SHORTENERS.has(host.replace(/^www\./, ''));

const other = (url: string): LinkInfo => ({ platform: 'website', kind: 'other', url, embedUrl: null, handle: null, short: false });
const RESERVED_IG = new Set(['explore', 'accounts', 'p', 'reel', 'reels', 'tv', 'stories', 'direct', 'about', 'legal']);
const RESERVED_FB = new Set(['watch', 'reel', 'groups', 'events', 'marketplace', 'gaming', 'login', 'sharer', 'sharer.php', 'share', 'photo', 'photo.php', 'story.php', 'permalink.php', 'profile.php', 'pages', 'people', 'plugins', 'dialog']);
const RESERVED_X = new Set(['home', 'explore', 'i', 'search', 'settings', 'notifications', 'messages', 'compose', 'intent', 'share', 'hashtag']);

export function parseLink(raw: string): LinkInfo {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return other(raw); }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|web|vm|vt)\./, (m) => (m === 'vm.' || m === 'vt.' ? m : ''));
  const parts = u.pathname.split('/').filter(Boolean);
  const clean = (s: string) => decodeURIComponent(s).replace(/^@/, '');

  // ── TikTok ──
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com' || parts[0] === 't')
      return { platform: 'tiktok', kind: 'content', url: u.toString(), embedUrl: null, handle: null, short: true };
    const at = parts.findIndex((p) => p.startsWith('@'));
    if (at >= 0) {
      const user = clean(parts[at]);
      if (!/^[A-Za-z0-9._]{2,40}$/.test(user)) return other(raw);
      if (parts[at + 1] === 'video' && /^\d{8,25}$/.test(parts[at + 2] ?? ''))
        return { platform: 'tiktok', kind: 'content', url: `https://www.tiktok.com/@${user}/video/${parts[at + 2]}`, embedUrl: `https://www.tiktok.com/embed/v2/${parts[at + 2]}`, handle: user, short: false };
      if (parts[at + 1] === 'photo' && /^\d{8,25}$/.test(parts[at + 2] ?? ''))
        return { platform: 'tiktok', kind: 'content', url: `https://www.tiktok.com/@${user}/photo/${parts[at + 2]}`, embedUrl: null, handle: user, short: false };
      if (parts.length === at + 1) return { platform: 'tiktok', kind: 'profile', url: `https://www.tiktok.com/@${user}`, embedUrl: null, handle: user, short: false };
    }
    return { platform: 'tiktok', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  // ── Spotify (tracks, albums, playlists, podcasts play in Spotify's own embed; artists can be followed) ──
  if (host === 'open.spotify.com') {
    const i = parts.findIndex((x) => ['track', 'album', 'playlist', 'episode', 'show', 'artist'].includes(x));
    const type = i >= 0 ? parts[i] : ''; const id = parts[i + 1] ?? '';
    if (type && /^[A-Za-z0-9]{22}$/.test(id)) {
      const url = `https://open.spotify.com/${type}/${id}`; const embedUrl = `https://open.spotify.com/embed/${type}/${id}`;
      return type === 'artist'
        ? { platform: 'spotify', kind: 'profile', url, embedUrl, handle: id, short: false }
        : { platform: 'spotify', kind: 'content', url, embedUrl, handle: null, short: false };
    }
    return { platform: 'spotify', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  // ── YouTube ──
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'music.youtube.com') {
    let id: string | null = null;
    if (host === 'youtu.be') id = parts[0] ?? null;
    else if (parts[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1] ?? null;
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id))
      return { platform: 'youtube', kind: 'content', url: `https://www.youtube.com/watch?v=${id}`, embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, handle: null, short: false };
    if (parts[0]?.startsWith('@') && parts.length === 1) return { platform: 'youtube', kind: 'profile', url: `https://www.youtube.com/@${clean(parts[0])}`, embedUrl: null, handle: clean(parts[0]), short: false };
    if (['channel', 'c', 'user'].includes(parts[0]) && parts[1] && parts.length === 2)
      return { platform: 'youtube', kind: 'profile', url: `https://www.youtube.com/${parts[0]}/${parts[1]}`, embedUrl: null, handle: parts[1], short: false };
    return { platform: 'youtube', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  // ── Instagram ──
  if (host === 'instagram.com') {
    if (['p', 'reel', 'tv'].includes(parts[0]) && /^[A-Za-z0-9_-]{5,20}$/.test(parts[1] ?? '')) {
      const t = parts[0] === 'tv' ? 'p' : parts[0];
      return { platform: 'instagram', kind: 'content', url: `https://www.instagram.com/${parts[0]}/${parts[1]}/`, embedUrl: `https://www.instagram.com/${t}/${parts[1]}/embed`, handle: null, short: false };
    }
    if (parts.length === 1 && !RESERVED_IG.has(parts[0]) && /^[A-Za-z0-9._]{1,30}$/.test(parts[0]))
      return { platform: 'instagram', kind: 'profile', url: `https://www.instagram.com/${parts[0]}/`, embedUrl: null, handle: parts[0], short: false };
    return { platform: 'instagram', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  // ── Facebook ──
  if (host === 'facebook.com' || host === 'fb.com' || host === 'fb.watch') {
    const full = `https://www.facebook.com${u.pathname}${u.search}`;
    if (host === 'fb.watch') return { platform: 'facebook', kind: 'content', url: u.toString(), embedUrl: null, handle: null, short: false };
    const isVideo = parts.includes('videos') || parts[0] === 'reel' || (parts[0] === 'watch' && !!u.searchParams.get('v'));
    const isPost = parts.includes('posts') || parts[0] === 'permalink.php' || parts[0] === 'story.php';
    if (isVideo) return { platform: 'facebook', kind: 'content', url: full, embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(full)}&show_text=false`, handle: null, short: false };
    if (isPost) return { platform: 'facebook', kind: 'content', url: full, embedUrl: `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(full)}`, handle: null, short: false };
    if (parts.length === 1 && !RESERVED_FB.has(parts[0]))
      return { platform: 'facebook', kind: 'profile', url: `https://www.facebook.com/${parts[0]}`, embedUrl: null, handle: parts[0], short: false };
    return { platform: 'facebook', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  // ── X / Twitter ──
  if (host === 'x.com' || host === 'twitter.com') {
    if (parts[1] === 'status' && /^\d{5,25}$/.test(parts[2] ?? '') && /^[A-Za-z0-9_]{1,15}$/.test(parts[0]))
      return { platform: 'x', kind: 'content', url: `https://x.com/${parts[0]}/status/${parts[2]}`, embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${parts[2]}`, handle: parts[0], short: false };
    if (parts.length === 1 && !RESERVED_X.has(parts[0].toLowerCase()) && /^[A-Za-z0-9_]{1,15}$/.test(parts[0]))
      return { platform: 'x', kind: 'profile', url: `https://x.com/${parts[0]}`, embedUrl: null, handle: parts[0], short: false };
    return { platform: 'x', kind: 'other', url: u.toString(), embedUrl: null, handle: null, short: false };
  }

  return other(u.toString());
}

/**
 * TikTok share links (vm.tiktok.com/XXXX, tiktok.com/t/XXXX) redirect to the real video. Follow at most 3 redirects, and only
 * while the target stays on a TikTok host, so this can never be steered at another server. Returns the final URL or null.
 */
export async function resolveShortLink(url: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  let cur = url;
  for (let i = 0; i < 3; i++) {
    let host = '';
    try { host = new URL(cur).hostname.toLowerCase(); } catch { return null; }
    if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) return null;
    try {
      const res = await fetcher(cur, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VIRAL BOOST link check)' } });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) { cur = new URL(loc, cur).toString(); const p = parseLink(cur); if (!p.short && p.kind !== 'other') return p.url; continue; }
      const p = parseLink(cur);
      return !p.short && p.kind !== 'other' ? p.url : null;
    } catch { return null; }
  }
  return null;
}

/** Optional Google Safe Browsing check for links to ordinary websites. Fails open (returns false) if the key is missing or the call fails. */
export async function isUrlFlagged(apiKey: string | undefined, url: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!apiKey) return false;
  try {
    const r = await fetcher(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'socialboost', clientVersion: '1.0' },
        threatInfo: { threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'], platformTypes: ['ANY_PLATFORM'], threatEntryTypes: ['URL'], threatEntries: [{ url }] },
      }),
    });
    if (!r.ok) return false;
    const j = (await r.json()) as { matches?: unknown[] };
    return Array.isArray(j.matches) && j.matches.length > 0;
  } catch { return false; }
}
