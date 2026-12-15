// Shared helpers for the Video Hub: types, formatting, recent searches and the download-with-progress helper.

export interface VideoLite { id: string; title: string; channelId: string; channelTitle: string; publishedAt: string; thumb: string; durationSec: number; views: number | null }
export interface ChannelLite { id: string; title: string; thumb: string; subscribers: number | null; videoCount: number | null; description: string }
export interface VideoFull extends VideoLite { description: string; likes: number | null; comments: number | null; categoryId: string; live: boolean; embeddable: boolean }
export interface ChannelFull extends ChannelLite { views: number | null; country: string | null; customUrl: string | null }
export interface ListPage<T> { items: T[]; nextPageToken?: string }
export interface AuthorisedFile { name: string; format: string; ext: string; size: number | null; height: number | null; kind: 'video' | 'audio' }
export interface AuthorisedItem { source: 'archive' | 'commons'; id: string; title: string; creator: string | null; license: string; licenseUrl: string | null; pageUrl: string; thumb: string | null; files: AuthorisedFile[] }

export const CATS = [
  { slug: 'trending', label: 'Trending', tint: 'from-vid-600 to-orange-500' }, { slug: 'music', label: 'Music', tint: 'from-fuchsia-600 to-purple-700' }, { slug: 'entertainment', label: 'Entertainment', tint: 'from-amber-500 to-red-600' },
  { slug: 'comedy', label: 'Comedy', tint: 'from-yellow-500 to-orange-600' }, { slug: 'sports', label: 'Sports', tint: 'from-green-600 to-emerald-800' }, { slug: 'technology', label: 'Technology', tint: 'from-sky-600 to-blue-800' },
  { slug: 'education', label: 'Education', tint: 'from-indigo-600 to-blue-900' }, { slug: 'african-videos', label: 'African videos', tint: 'from-teal-600 to-green-800' },
] as const;
export const REGIONS: [string, string][] = [['UG', 'Uganda'], ['KE', 'Kenya'], ['TZ', 'Tanzania'], ['RW', 'Rwanda'], ['NG', 'Nigeria'], ['GH', 'Ghana'], ['ZA', 'South Africa'], ['ET', 'Ethiopia'], ['EG', 'Egypt'], ['US', 'United States'], ['GB', 'United Kingdom'], ['IN', 'India'], ['BR', 'Brazil']];
export const isVideoId = (s: string | undefined): s is string => !!s && /^[A-Za-z0-9_-]{11}$/.test(s);

export const titleSlug = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'video';
export const videoHref = (v: { id: string; title: string }) => `/video/${v.id}/${titleSlug(v.title)}`;

export const fmtCount = (n: number | null) => (n === null ? '' : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n)).replace('.0', '');
export const fmtDuration = (s: number) => { if (!s) return ''; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`; };
export function ago(iso: string): string {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
  const d = Math.max(0, Math.floor((Date.now() - t) / 1000)); const u: [number, string][] = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [sec, name] of u) if (d >= sec) { const n = Math.floor(d / sec); return `${n} ${name}${n === 1 ? '' : 's'} ago`; }
  return 'just now';
}
export const fmtBytes = (n: number | null) => (n === null ? 'size unknown' : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// ── recent searches: kept on this device only ──
const KEY = 'vbv.recent';
export function getRecent(): string[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : []; } catch { return []; } }
export function addRecent(q: string) { try { const list = [q, ...getRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8); localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable: recent searches are optional */ } }
export function clearRecent() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

// ── downloads ──
export const fileHref = (item: Pick<AuthorisedItem, 'source' | 'id'>, f: Pick<AuthorisedFile, 'name'>) => `/api/video/file/${item.source}/${encodeURIComponent(item.id)}?name=${encodeURIComponent(f.name)}`;
export const streamHref = (item: Pick<AuthorisedItem, 'source' | 'id'>, f: Pick<AuthorisedFile, 'name'>) => `/api/video/stream/${item.source}/${encodeURIComponent(item.id)}?name=${encodeURIComponent(f.name)}`;
export const downloadName = (item: AuthorisedItem, f: AuthorisedFile) => `${titleSlug(item.title)}${f.height ? `-${f.height}p` : ''}.${f.ext}`;
const IN_MEMORY_LIMIT = 250 * 1024 * 1024;

/** Download with a progress bar. Files over 250 MB are handed to the browser's own download manager (which shows its own progress) so a phone never has to hold them in memory. */
export async function downloadFile(item: AuthorisedItem, f: AuthorisedFile, onProgress: (done: number, total: number | null) => void, signal?: AbortSignal): Promise<'saved' | 'handed-over'> {
  const url = fileHref(item, f);
  const save = (href: string) => { const a = document.createElement('a'); a.href = href; a.download = downloadName(item, f); a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); };
  if ((f.size ?? 0) > IN_MEMORY_LIMIT) { save(url); return 'handed-over'; }
  const res = await fetch(url, { signal, credentials: 'same-origin' });
  if (!res.ok) { const j = await res.json().catch(() => null); throw new Error(j?.error ?? 'The download could not start. Please try again.'); }
  const total = Number(res.headers.get('Content-Length')) || f.size || null;
  if (!res.body) { save(url); return 'handed-over'; }
  const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let done = 0;
  for (;;) { const r = await reader.read(); if (r.done) break; chunks.push(r.value); done += r.value.length; onProgress(done, total); }
  const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('Content-Type') ?? 'application/octet-stream' });
  const href = URL.createObjectURL(blob); save(href); setTimeout(() => URL.revokeObjectURL(href), 30_000);
  return 'saved';
}
