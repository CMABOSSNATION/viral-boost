/** Official YouTube Data API v3 client for the Video Hub. No scraping, no stream extraction. The key lives in the YOUTUBE_API_KEY Worker secret and never reaches the browser. */
import type { Env } from '../env';
import { rateLimit } from '../lib/ratelimit';

export class VideoError extends Error {
  constructor(public status: number, public code: 'not_configured' | 'quota' | 'budget' | 'not_found' | 'bad_request' | 'upstream' | 'unavailable', message: string) { super(message); }
}

export interface Video {
  id: string; title: string; description: string; channelId: string; channelTitle: string; publishedAt: string; thumb: string;
  durationSec: number; views: number | null; likes: number | null; comments: number | null; categoryId: string; live: boolean; embeddable: boolean;
}
export interface Channel { id: string; title: string; description: string; thumb: string; subscribers: number | null; videoCount: number | null; views: number | null; country: string | null; customUrl: string | null }
export interface Page<T> { items: T[]; nextPageToken?: string }

/** Countries the hub prioritises. Uganda first, then the rest of East Africa and the biggest African audiences. */
export const AFRICA = ['UG', 'KE', 'TZ', 'RW', 'NG', 'GH', 'ZA', 'ET', 'EG'] as const;
export const REGIONS: Record<string, string> = { UG: 'Uganda', KE: 'Kenya', TZ: 'Tanzania', RW: 'Rwanda', NG: 'Nigeria', GH: 'Ghana', ZA: 'South Africa', ET: 'Ethiopia', EG: 'Egypt', US: 'United States', GB: 'United Kingdom', IN: 'India', BR: 'Brazil' };
export const DEFAULT_REGION = 'UG';

export interface CategoryDef { slug: string; label: string; ytId?: string; h1: string; title: string; description: string; intro: string }
export const CATEGORIES: CategoryDef[] = [
  { slug: 'trending', label: 'Trending', h1: 'Trending videos', title: 'Trending videos in Uganda and Africa', description: 'The most popular YouTube videos right now, starting with Uganda. Watch on VIRAL BOOST with the official YouTube player.', intro: 'What people are watching on YouTube right now, starting with Uganda. The list comes straight from YouTube\u2019s official most-popular chart and refreshes through the day.' },
  { slug: 'music', label: 'Music', ytId: '10', h1: 'Popular music videos', title: 'Popular music videos from Uganda and Africa', description: 'Popular music videos on YouTube from Uganda, East Africa and beyond. Watch with the official player, then discover more artists.', intro: 'The most popular music videos on YouTube, with Uganda and African artists first.' },
  { slug: 'entertainment', label: 'Entertainment', ytId: '24', h1: 'Entertainment videos', title: 'Popular entertainment videos', description: 'Popular entertainment videos on YouTube: shows, interviews, vlogs and more from Uganda and the world.', intro: 'Shows, interviews, vlogs and viral moments that are popular on YouTube right now.' },
  { slug: 'comedy', label: 'Comedy', ytId: '23', h1: 'Comedy videos', title: 'Popular comedy videos and skits', description: 'Popular comedy videos and skits on YouTube from Uganda, Africa and the world.', intro: 'Skits, stand-up and funny moments that are popular on YouTube right now.' },
  { slug: 'sports', label: 'Sports', ytId: '17', h1: 'Sports videos', title: 'Popular sports videos and highlights', description: 'Popular sports videos and match highlights on YouTube, with Uganda and African sport first.', intro: 'Match highlights and sports moments that are popular on YouTube right now.' },
  { slug: 'technology', label: 'Technology', ytId: '28', h1: 'Technology and programming videos', title: 'Popular technology and programming videos', description: 'Popular technology, science and programming videos on YouTube. Tutorials, reviews and explainers.', intro: 'Technology, science and programming videos that are popular on YouTube right now.' },
  { slug: 'education', label: 'Education', ytId: '27', h1: 'Education videos', title: 'Popular education videos and tutorials', description: 'Popular education videos and tutorials on YouTube. Learn new skills with the official player.', intro: 'Lessons, tutorials and explainers that are popular on YouTube right now.' },
  { slug: 'african-videos', label: 'African videos', h1: 'African videos', title: 'African videos: what Africa is watching on YouTube', description: 'What is popular on YouTube in Uganda, Kenya, Tanzania, Rwanda, Nigeria, Ghana, South Africa, Ethiopia and Egypt.', intro: 'A mix of the most popular YouTube videos in Uganda, Kenya, Tanzania, Rwanda, Nigeria, Ghana, South Africa, Ethiopia and Egypt.' },
];
export const categoryOf = (slug: string) => CATEGORIES.find((c) => c.slug === slug);
export const categoryByYtId = (id: string) => CATEGORIES.find((c) => c.ytId === id);

// ───────────────────────── validation and parsing (pure) ─────────────────────────
export const isVideoId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{11}$/.test(s);
export const isChannelId = (s: unknown): s is string => typeof s === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(s);
export const isPageToken = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(s);
export const cleanRegion = (s: unknown): string => (typeof s === 'string' && REGIONS[s.toUpperCase()] ? s.toUpperCase() : DEFAULT_REGION);

/** A search phrase: control characters removed, spaces collapsed, 2 to 100 characters. null = not searchable. */
export function cleanQuery(q: unknown): string | null {
  if (typeof q !== 'string') return null;
  const s = q.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return s.length >= 2 ? s : null;
}

export const SEARCH_ORDERS = ['relevance', 'date', 'viewCount'] as const;
export type SearchOrder = (typeof SEARCH_ORDERS)[number];
export const cleanOrder = (s: unknown): SearchOrder => ((SEARCH_ORDERS as readonly string[]).includes(s as string) ? (s as SearchOrder) : 'relevance');

/** Video id from an ordinary YouTube link (watch, youtu.be, shorts, embed, live, music.youtube.com). Anything else: null. */
export function parseYouTubeLink(raw: string): { videoId?: string; channelId?: string } | null {
  let u: URL;
  try { u = new URL(raw.trim().startsWith('http') ? raw.trim() : `https://${raw.trim()}`); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') { const id = u.pathname.split('/')[1]; return isVideoId(id) ? { videoId: id } : null; }
  if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) return null;
  const v = u.searchParams.get('v'); if (isVideoId(v)) return { videoId: v };
  const m = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:[/?]|$)/.exec(u.pathname); if (m) return { videoId: m[1] };
  const c = /^\/channel\/(UC[A-Za-z0-9_-]{22})(?:\/|$)/.exec(u.pathname); if (c) return { channelId: c[1] };
  return null;
}

/** ISO 8601 duration (PT1H2M3S) to seconds. Live streams ("P0D") give 0. */
export function isoDuration(s: string | undefined): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s ?? '');
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0) : 0;
}

export const titleSlug = (t: string): string => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'video';
export const videoPath = (v: { id: string; title: string }) => `/video/${v.id}/${titleSlug(v.title)}`;
export const channelPath = (id: string) => `/video/channel/${id}`;

/** A watch page is worth indexing only when it has its own words: a real description, a playable embed, not a live stream. */
export const videoIndexable = (v: Pick<Video, 'title' | 'description' | 'embeddable' | 'live'>) => v.embeddable && !v.live && v.title.trim().length >= 5 && v.description.trim().length >= 100;
export const channelIndexable = (c: Pick<Channel, 'description' | 'videoCount'>) => c.description.trim().length >= 100 && (c.videoCount ?? 0) >= 5;

const num = (v: unknown): number | null => { const n = Number(v); return v === undefined || v === null || v === '' || !Number.isFinite(n) ? null : n; };
const bestThumb = (t: any): string => (t?.high ?? t?.medium ?? t?.standard ?? t?.default)?.url ?? '';

export function mapVideo(i: any): Video | null {
  if (!i || !isVideoId(i.id) || !i.snippet) return null;
  const s = i.snippet;
  return {
    id: i.id, title: String(s.title ?? '').slice(0, 200), description: String(s.description ?? '').slice(0, 5000), channelId: String(s.channelId ?? ''), channelTitle: String(s.channelTitle ?? ''),
    publishedAt: String(s.publishedAt ?? ''), thumb: bestThumb(s.thumbnails) || `https://i.ytimg.com/vi/${i.id}/hqdefault.jpg`,
    durationSec: isoDuration(i.contentDetails?.duration), views: num(i.statistics?.viewCount), likes: num(i.statistics?.likeCount), comments: num(i.statistics?.commentCount),
    categoryId: String(s.categoryId ?? ''), live: s.liveBroadcastContent === 'live' || s.liveBroadcastContent === 'upcoming', embeddable: i.status?.embeddable !== false,
  };
}
export function mapChannel(i: any): Channel | null {
  if (!i || !isChannelId(i.id) || !i.snippet) return null;
  const st = i.statistics ?? {};
  return { id: i.id, title: String(i.snippet.title ?? ''), description: String(i.snippet.description ?? '').slice(0, 3000), thumb: bestThumb(i.snippet.thumbnails), subscribers: st.hiddenSubscriberCount ? null : num(st.subscriberCount), videoCount: num(st.videoCount), views: num(st.viewCount), country: i.snippet.country ?? null, customUrl: i.snippet.customUrl ?? null };
}

// ───────────────────────── the API call: cached, budgeted, quota-aware ─────────────────────────
const store = (): Cache | undefined => (globalThis as any).caches?.default;
const QUOTA_FLAG = 'https://yt-cache.internal/quota-exhausted';

type Params = Record<string, string | number | boolean | undefined>;
async function yt<T = any>(env: Env, path: string, params: Params, ttl: number, budget?: { key: string; max: number }): Promise<T> {
  if (!env.YOUTUBE_API_KEY) throw new VideoError(503, 'not_configured', 'Video search is not set up yet.');
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  url.searchParams.sort();
  const cache = store(); const cacheKey = new Request(url.toString());          // the key is added after this line, so it is never part of a cache key
  const hit = cache ? await cache.match(cacheKey) : undefined;
  if (hit) return (await hit.json()) as T;
  if (cache && (await cache.match(QUOTA_FLAG))) throw new VideoError(429, 'quota', 'YouTube is busy right now. Please try again later.');
  if (budget && !(await rateLimit(env.DB, budget.key, budget.max, 86400))) throw new VideoError(429, 'budget', 'Search is resting for today to protect our YouTube allowance. Browse trending videos or try again tomorrow.');
  url.searchParams.set('key', env.YOUTUBE_API_KEY);
  let res: Response;
  try { res = await fetch(url.toString(), { headers: { Accept: 'application/json' } }); } catch { throw new VideoError(502, 'upstream', 'Could not reach YouTube. Please try again.'); }
  if (!res.ok) {
    const body: any = await res.json().catch(() => null); const reason: string = body?.error?.errors?.[0]?.reason ?? '';
    if (['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(reason)) {
      if (cache) await cache.put(QUOTA_FLAG, new Response('1', { headers: { 'Cache-Control': 'public, max-age=1800' } }));
      throw new VideoError(429, 'quota', 'YouTube is busy right now. Please try again later.');
    }
    if (res.status === 404 || reason === 'videoChartNotFound' || reason === 'notFound') throw new VideoError(404, 'not_found', 'Not found');
    if (res.status === 400 || res.status === 403) console.error('youtube api rejected request', path, res.status, reason);   // never log the key
    throw new VideoError(502, 'upstream', 'YouTube could not answer. Please try again.');
  }
  const json = (await res.json()) as T;
  if (cache) await cache.put(cacheKey, new Response(JSON.stringify(json), { headers: { 'Cache-Control': `public, max-age=${ttl}`, 'Content-Type': 'application/json' } }));
  return json;
}

const PLAYABLE = (v: Video | null): v is Video => !!v && v.embeddable;
const VIDEO_PARTS = 'snippet,contentDetails,statistics,status';

/** Full details for up to 50 videos (1 quota unit). Ids YouTube does not return are simply missing. */
export async function getVideos(env: Env, ids: string[]): Promise<Video[]> {
  const list = [...new Set(ids.filter(isVideoId))].slice(0, 50); if (!list.length) return [];
  const r = await yt(env, 'videos', { part: VIDEO_PARTS, id: list.join(',') }, 3600);
  const byId = new Map((r.items ?? []).map((i: any) => [i.id, mapVideo(i)]));
  return list.map((id) => byId.get(id)).filter((v): v is Video => !!v);
}

/** YouTube's own most-popular chart (1 unit). Some country and category pairs have no chart: that is an empty result, not an error. */
export async function chart(env: Env, o: { region: string; categoryId?: string; pageToken?: string; max?: number }): Promise<Page<Video>> {
  try {
    const r = await yt(env, 'videos', { part: VIDEO_PARTS, chart: 'mostPopular', regionCode: o.region, videoCategoryId: o.categoryId, maxResults: o.max ?? 24, pageToken: o.pageToken }, 1800);
    return { items: (r.items ?? []).map(mapVideo).filter(PLAYABLE), nextPageToken: r.nextPageToken };
  } catch (e) { if (e instanceof VideoError && e.code === 'not_found') return { items: [] }; throw e; }
}

/** Uganda first; when YouTube has no chart for that category there, try the next African country, then the world. */
export async function chartWithFallback(env: Env, categoryId: string | undefined, max = 12): Promise<{ region: string; items: Video[] }> {
  for (const region of [...AFRICA.slice(0, 3), 'ZA', 'US']) {
    const p = await chart(env, { region, categoryId, max });
    if (p.items.length >= 4) return { region, items: p.items };
  }
  return { region: DEFAULT_REGION, items: [] };
}

/** Popular in several African countries, interleaved so no single country fills the list. */
export async function africaMix(env: Env, perCountry = 8): Promise<Video[]> {
  const lists = await Promise.all(AFRICA.map((region) => chart(env, { region, max: perCountry }).then((p) => p.items).catch((e) => { if (e instanceof VideoError && e.code === 'quota') throw e; return [] as Video[]; })));
  const seen = new Set<string>(); const out: Video[] = [];
  for (let i = 0; i < perCountry; i++) for (const l of lists) { const v = l[i]; if (v && !seen.has(v.id)) { seen.add(v.id); out.push(v); } }
  return out;
}

export interface SearchOpts { q: string; order: SearchOrder; region?: string; categoryId?: string; pageToken?: string }
/** Video search: 100 units for the search plus 1 for the details, so it is cached for an hour and capped per day (YT_SEARCH_DAILY_BUDGET, default 60 live searches). */
export async function searchVideos(env: Env, o: SearchOpts): Promise<Page<Video>> {
  const max = Math.max(1, Math.min(200, Number(env.YT_SEARCH_DAILY_BUDGET) || 60));
  const r = await yt(env, 'search', { part: 'snippet', type: 'video', q: o.q, order: o.order, maxResults: 24, regionCode: o.region, videoCategoryId: o.categoryId, pageToken: o.pageToken, videoEmbeddable: 'true', safeSearch: 'moderate' }, 3600, { key: `yt-search:${new Date().toISOString().slice(0, 10)}`, max });
  const ids = (r.items ?? []).map((i: any) => i.id?.videoId).filter(isVideoId);
  const items = (await getVideos(env, ids)).filter((v) => v.embeddable);
  return { items, nextPageToken: r.nextPageToken };
}
export async function searchChannels(env: Env, o: { q: string; region?: string; pageToken?: string }): Promise<Page<Channel>> {
  const max = Math.max(1, Math.min(200, Number(env.YT_SEARCH_DAILY_BUDGET) || 60));
  const r = await yt(env, 'search', { part: 'snippet', type: 'channel', q: o.q, maxResults: 12, regionCode: o.region, pageToken: o.pageToken, safeSearch: 'moderate' }, 3600, { key: `yt-search:${new Date().toISOString().slice(0, 10)}`, max });
  const ids = (r.items ?? []).map((i: any) => i.id?.channelId).filter(isChannelId);
  return { items: await getChannels(env, ids), nextPageToken: r.nextPageToken };
}

export async function getChannels(env: Env, ids: string[]): Promise<Channel[]> {
  const list = [...new Set(ids.filter(isChannelId))].slice(0, 50); if (!list.length) return [];
  const r = await yt(env, 'channels', { part: 'snippet,statistics', id: list.join(',') }, 21600);
  const byId = new Map((r.items ?? []).map((i: any) => [i.id, mapChannel(i)]));
  return list.map((id) => byId.get(id)).filter((c): c is Channel => !!c);
}

/** A channel's recent uploads through its uploads playlist (1 unit + 1 for details). Channel id UCxxxx maps to the playlist UUxxxx. */
export async function channelUploads(env: Env, channelId: string, pageToken?: string): Promise<Page<Video>> {
  try {
    const r = await yt(env, 'playlistItems', { part: 'contentDetails', playlistId: 'UU' + channelId.slice(2), maxResults: 24, pageToken }, 3600);
    const ids = (r.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(isVideoId);
    return { items: (await getVideos(env, ids)).filter((v) => v.embeddable), nextPageToken: r.nextPageToken };
  } catch (e) { if (e instanceof VideoError && e.code === 'not_found') return { items: [] }; throw e; }
}

/** The popular creators behind a set of videos: the channels that appear most, with their public details. */
export async function creatorsOf(env: Env, videos: Video[], n = 8): Promise<Channel[]> {
  const count = new Map<string, number>(); for (const v of videos) if (isChannelId(v.channelId)) count.set(v.channelId, (count.get(v.channelId) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => id);
  return getChannels(env, top);
}
