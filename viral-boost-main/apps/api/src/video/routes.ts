import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from '../env';
import { ipHash } from '../lib/request';
import { rateLimit } from '../lib/ratelimit';
import {
  CATEGORIES, REGIONS, VideoError, africaMix, categoryOf, channelUploads, chart, chartWithFallback, cleanOrder, cleanQuery, cleanRegion, creatorsOf, getChannels, getVideos,
  isChannelId, isPageToken, isVideoId, searchChannels, searchVideos, type Channel, type Video,
} from './youtube';
import { rememberChannels, rememberVideos, recentlyDiscovered } from './store';
import { classifyLink, downloadName, lookupAuthorised, MAX_FILE_BYTES, openFile, type SourceKind } from './sources';

type C = Context<{ Bindings: Env }>;
export const videoRoutes = new Hono<{ Bindings: Env }>();

const PUBLIC = (s: number) => ({ 'Cache-Control': `public, max-age=${s}` });
const guard = (fn: (c: C) => Promise<Response>) => async (c: C) => {
  try { return await fn(c); } catch (e) { if (e instanceof VideoError) return c.json({ error: e.message, code: e.code }, e.status as 400 | 404 | 429 | 502 | 503); throw e; }
};
/** A cheap limit that lives in the Worker's memory and writes nothing to the database. Used for cached read pages, so browsing never costs a D1 write. */
const soft = new Map<string, { n: number; until: number }>();
async function softLimit(c: C, kind: string, max: number, windowSec: number) {
  const key = `${kind}:${await ipHash(c)}`; const now = Date.now(); const e = soft.get(key);
  if (!e || e.until <= now) { if (soft.size > 5000) soft.clear(); soft.set(key, { n: 1, until: now + windowSec * 1000 }); return; }
  if (++e.n > max) throw new VideoError(429, 'quota', 'Too many requests. Please slow down for a moment.');
}
async function limit(c: C, kind: string, max: number, windowSec: number) {
  if (!(await rateLimit(c.env.DB, `vid:${kind}:${await ipHash(c)}`, max, windowSec))) throw new VideoError(429, 'quota', 'Too many requests. Please slow down for a moment.');
}
const keep = (p: Promise<unknown>) => p.catch((e) => console.error('video store', e));

/** Cache a finished answer for a few minutes so a busy home page costs YouTube quota once, not once per visitor. */
async function memo<T>(key: string, ttl: number, make: () => Promise<T>): Promise<T> {
  const cache: Cache | undefined = (globalThis as any).caches?.default; const req = new Request(`https://video-memo.internal/${key}`);
  const hit = cache ? await cache.match(req) : undefined; if (hit) return (await hit.json()) as T;
  const v = await make();
  if (cache) await cache.put(req, new Response(JSON.stringify(v), { headers: { 'Cache-Control': `public, max-age=${ttl}`, 'Content-Type': 'application/json' } }));
  return v;
}

const lite = (v: Video) => ({ id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, publishedAt: v.publishedAt, thumb: v.thumb, durationSec: v.durationSec, views: v.views });
const liteChannel = (c: Channel) => ({ id: c.id, title: c.title, thumb: c.thumb, subscribers: c.subscribers, videoCount: c.videoCount, description: c.description.slice(0, 160) });

export async function buildHome(env: Env) {
  const wanted = CATEGORIES.filter((c) => c.slug !== 'african-videos');
  const jobs = await Promise.allSettled([
    ...wanted.map(async (cat) => { const r = await chartWithFallback(env, cat.ytId, 12); return { slug: cat.slug, label: cat.label, region: r.region, videos: r.items }; }),
    africaMix(env, 8).then((v) => ({ slug: 'african-videos', label: 'African videos', region: 'AF', videos: v.slice(0, 12) })),
  ]);
  const ok = jobs.flatMap((j) => (j.status === 'fulfilled' && j.value.videos.length ? [j.value] : []));
  if (!ok.length) { const bad = jobs.find((j): j is PromiseRejectedResult => j.status === 'rejected'); throw bad?.reason instanceof VideoError ? bad.reason : new VideoError(502, 'upstream', 'YouTube could not answer. Please try again.'); }
  const all = ok.flatMap((s) => s.videos);
  const creators = await creatorsOf(env, all, 8).catch(() => [] as Channel[]);
  await keep(Promise.all(ok.map((s) => rememberVideos(env.DB, s.videos, s.slug))));
  await keep(rememberChannels(env.DB, creators));
  const recent = await recentlyDiscovered(env.DB, 12).catch(() => []);
  return {
    sections: ok.map((s) => ({ slug: s.slug, label: s.label, regionLabel: s.region === 'AF' ? 'Across Africa' : `Popular in ${REGIONS[s.region] ?? s.region}`, videos: s.videos.map(lite) })),
    creators: creators.map(liteChannel),
    recent: recent.map((r) => ({ id: r.id, title: r.title, channelId: r.channel_id, channelTitle: r.channel_title, publishedAt: r.published_at, thumb: r.thumb, durationSec: r.duration_sec, views: r.views })),
  };
}

export const cachedHome = (env: Env) => memo('home-v1', 600, () => buildHome(env));
videoRoutes.get('/home', guard(async (c) => { await softLimit(c, 'read', 120, 60); return c.json(await cachedHome(c.env), 200, PUBLIC(300)); }));

/** One page of a category: YouTube's own most-popular chart for the country (Uganda by default), with a fallback when YouTube has no chart there. */
export async function categoryItems(env: Env, cat: { slug: string; ytId?: string }, region: string, pageToken?: string) {
  let items: Video[] = []; let used = region; let next: string | undefined;
  if (cat.slug === 'african-videos') { if (!pageToken) { items = (await africaMix(env, 8)).slice(0, 48); used = 'AF'; } }
  else {
    const p = await chart(env, { region, categoryId: cat.ytId, pageToken, max: 24 }); items = p.items; next = p.nextPageToken;
    if (!items.length && !pageToken) { const f = await chartWithFallback(env, cat.ytId, 24); items = f.items; used = f.region; }
  }
  return { items, region: used, regionLabel: used === 'AF' ? 'Across Africa' : REGIONS[used] ?? used, nextPageToken: next };
}

videoRoutes.get('/teaser', guard(async (c) => {
  await softLimit(c, 'read', 120, 60);
  const t = (await cachedHome(c.env)).sections.find((x) => x.slug === 'trending');
  return c.json({ label: t?.regionLabel ?? '', videos: (t?.videos ?? []).slice(0, 4) }, 200, PUBLIC(300));
}));

videoRoutes.get('/list/:slug', guard(async (c) => {
  await softLimit(c, 'read', 120, 60);
  const cat = categoryOf(c.req.param('slug') ?? ''); if (!cat) throw new VideoError(404, 'not_found', 'Unknown category');
  const tok = c.req.query('page'); const r = await categoryItems(c.env, cat, cleanRegion(c.req.query('region')), isPageToken(tok) ? tok : undefined);
  await keep(rememberVideos(c.env.DB, r.items, cat.slug));
  return c.json({ slug: cat.slug, label: cat.label, region: r.region, regionLabel: r.regionLabel, items: r.items.map(lite), nextPageToken: r.nextPageToken }, 200, PUBLIC(300));
}));

videoRoutes.get('/search', guard(async (c) => {
  await limit(c, 'search', 30, 600);
  const q = cleanQuery(c.req.query('q')); if (!q) throw new VideoError(400, 'bad_request', 'Type at least 2 characters to search.');
  const tok = c.req.query('page'); const pageToken = isPageToken(tok) ? tok : undefined;
  const region = c.req.query('region') === 'WW' ? undefined : cleanRegion(c.req.query('region'));
  if (c.req.query('type') === 'channel') {
    const r = await searchChannels(c.env, { q, region, pageToken }); await keep(rememberChannels(c.env.DB, r.items));
    return c.json({ q, type: 'channel', items: r.items.map(liteChannel), nextPageToken: r.nextPageToken }, 200, PUBLIC(300));
  }
  const cat = CATEGORIES.find((x) => x.slug === c.req.query('category') && x.ytId);
  const r = await searchVideos(c.env, { q, order: cleanOrder(c.req.query('order')), region, categoryId: cat?.ytId, pageToken });
  await keep(rememberVideos(c.env.DB, r.items));
  return c.json({ q, type: 'video', items: r.items.map(lite), nextPageToken: r.nextPageToken }, 200, PUBLIC(300));
}));

export async function buildWatch(env: Env, id: string) {
  const [video] = await getVideos(env, [id]);
  if (!video) throw new VideoError(404, 'not_found', 'This video is not available.');
  const cat = CATEGORIES.find((x) => x.ytId === video.categoryId);
  const [channel, more, popular] = await Promise.all([
    getChannels(env, [video.channelId]).then((r) => r[0] ?? null).catch(() => null),
    channelUploads(env, video.channelId).then((p) => p.items).catch(() => [] as Video[]),
    chart(env, { region: 'UG', categoryId: cat?.ytId, max: 12 }).then((p) => p.items).catch(() => [] as Video[]),
  ]);
  const seen = new Set([video.id]); const related: Video[] = [];
  for (const v of [...more.slice(0, 6), ...popular]) if (!seen.has(v.id)) { seen.add(v.id); related.push(v); }
  return { video, channel, related: related.slice(0, 12), category: cat?.slug ?? null };
}

videoRoutes.get('/watch/:id', guard(async (c) => {
  await softLimit(c, 'read', 120, 60);
  const id = c.req.param('id'); if (!isVideoId(id)) throw new VideoError(400, 'bad_request', 'Not a video id');
  const w = await buildWatch(c.env, id);
  await keep(rememberVideos(c.env.DB, [w.video, ...w.related], undefined)); if (w.channel) await keep(rememberChannels(c.env.DB, [w.channel]));
  return c.json({
    video: w.video, channel: w.channel ? { ...w.channel } : null, related: w.related.map(lite), category: w.category,
    download: { available: false, reason: 'This video is shared by its owner on YouTube. We offer official viewing only; YouTube videos are never downloaded or extracted here.' },
  }, 200, PUBLIC(300));
}));

videoRoutes.get('/channel/:id', guard(async (c) => {
  await softLimit(c, 'read', 120, 60);
  const id = c.req.param('id'); if (!isChannelId(id)) throw new VideoError(400, 'bad_request', 'Not a channel id');
  const tok = c.req.query('page'); const pageToken = isPageToken(tok) ? tok : undefined;
  const [channel] = await getChannels(c.env, [id]); if (!channel) throw new VideoError(404, 'not_found', 'This channel is not available.');
  const up = await channelUploads(c.env, id, pageToken);
  await keep(rememberChannels(c.env.DB, [channel])); await keep(rememberVideos(c.env.DB, up.items));
  return c.json({ channel, items: up.items.map(lite), nextPageToken: up.nextPageToken }, 200, PUBLIC(300));
}));

/** The paste-a-link box. YouTube links open the official watch page; only free-to-share sources offer files. */
videoRoutes.get('/resolve', guard(async (c) => {
  await limit(c, 'resolve', 30, 600);
  const r = classifyLink(c.req.query('url') ?? '');
  if (r.kind === 'youtube') return c.json({ kind: 'youtube', videoId: r.videoId, path: `/video/${r.videoId}`, message: 'This is a YouTube video. You can watch it here with the official YouTube player. YouTube videos cannot be downloaded from VIRAL BOOST.' });
  if (r.kind === 'youtube-channel') return c.json({ kind: 'youtube-channel', path: `/video/channel/${r.channelId}`, message: 'Opening this YouTube channel.' });
  if (r.kind === 'unsupported') return c.json({ kind: 'unsupported', message: r.message });
  const found = await lookupAuthorised(r.source, r.id);
  if (!found) return c.json({ kind: 'unsupported', message: 'We could not find that item. Check the link and try again.' });
  if ('refused' in found) return c.json({ kind: 'refused', message: found.refused });
  return c.json({ kind: 'authorised', item: found.item }, 200, PUBLIC(300));
}));

/** Stream an authorised file. The file name must be one the source itself listed, and the host must be on the allow-list. */
const serveFile = (inline: boolean) => guard(async (c) => {
  const range = c.req.header('Range');                             // a player asks for many pieces of one file: only the first piece counts against the limit
  if (!(inline && range && !/^bytes=0-/.test(range))) await limit(c, inline ? 'stream' : 'file', inline ? 60 : 15, 3600);
  const source = c.req.param('source') as SourceKind; if (source !== 'archive' && source !== 'commons') throw new VideoError(404, 'not_found', 'Unknown source');
  const name = c.req.query('name') ?? ''; if (!name || name.length > 300) throw new VideoError(400, 'bad_request', 'Missing file name');
  const found = await lookupAuthorised(source, c.req.param('id') ?? '');
  if (!found || 'refused' in found) throw new VideoError(404, 'not_found', 'This file is not available for download.');
  const file = found.item.files.find((f) => f.name === name); if (!file) throw new VideoError(404, 'not_found', 'This file is not available for download.');
  const up = await openFile(found.item, file, c.req.header('Range') ?? null);
  if (!up.ok && up.status !== 206) throw new VideoError(502, 'upstream', 'The source could not send this file. Please try again later.');
  const len = Number(up.headers.get('Content-Length')); if (Number.isFinite(len) && len > MAX_FILE_BYTES) throw new VideoError(502, 'upstream', 'This file is too large to download here.');
  const type = up.headers.get('Content-Type') ?? ''; const okType = /^(video|audio)\//.test(type) || type === 'application/ogg' || type === 'application/octet-stream';
  const fname = downloadName(found.item, file);
  const h = new Headers({ 'Content-Type': okType ? type : file.kind === 'audio' ? 'audio/mpeg' : 'video/mp4', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${fname}"; filename*=UTF-8''${encodeURIComponent(fname)}`, 'Cache-Control': inline ? 'private, max-age=600' : 'no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Access-Control-Expose-Headers': 'Content-Length' });
  for (const k of ['Content-Length', 'Content-Range']) { const v = up.headers.get(k); if (v) h.set(k, v); }
  return new Response(up.body, { status: up.status, headers: h });
});
videoRoutes.get('/file/:source/:id{.+}', serveFile(false));     // download: attachment, 15 an hour
videoRoutes.get('/stream/:source/:id{.+}', serveFile(true));    // play in the site player: inline, range requests allowed

