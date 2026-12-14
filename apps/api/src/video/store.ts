/** The small D1 record behind the sitemap and "recently discovered". Only videos and channels our pages really showed, refreshed or purged within 30 days. */
import { channelIndexable, videoIndexable, type Channel, type Video } from './youtube';

export const KEEP_DAYS = 25;

export async function rememberVideos(db: D1Database, videos: Video[], category?: string): Promise<void> {
  const now = new Date().toISOString();
  const st = videos.filter((v) => v.channelId).slice(0, 50).map((v) => db.prepare(
    `INSERT INTO video_pages (id,title,description,channel_id,channel_title,published_at,thumb,duration_sec,views,category,indexable,first_seen_at,fetched_at)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12)
     ON CONFLICT(id) DO UPDATE SET title=?2,description=?3,channel_title=?5,thumb=?7,duration_sec=?8,views=?9,category=COALESCE(?10,category),indexable=?11,fetched_at=?12`,
  ).bind(v.id, v.title, v.description.slice(0, 1500), v.channelId, v.channelTitle, v.publishedAt, v.thumb, v.durationSec, v.views, category ?? null, videoIndexable(v) ? 1 : 0, now));
  if (st.length) await db.batch(st);
}

export async function rememberChannels(db: D1Database, channels: Channel[]): Promise<void> {
  const now = new Date().toISOString();
  const st = channels.slice(0, 50).map((c) => db.prepare(
    `INSERT INTO video_channels (id,title,description,thumb,subscribers,video_count,indexable,fetched_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)
     ON CONFLICT(id) DO UPDATE SET title=?2,description=?3,thumb=?4,subscribers=?5,video_count=?6,indexable=?7,fetched_at=?8`,
  ).bind(c.id, c.title, c.description.slice(0, 1500), c.thumb, c.subscribers, c.videoCount, channelIndexable(c) ? 1 : 0, now));
  if (st.length) await db.batch(st);
}

export interface Seen { id: string; title: string; channel_id: string; channel_title: string; thumb: string; published_at: string; duration_sec: number; views: number | null; first_seen_at: string; description: string }
export async function recentlyDiscovered(db: D1Database, n = 12): Promise<Seen[]> {
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  return (await db.prepare(`SELECT id,title,channel_id,channel_title,thumb,published_at,duration_sec,views,first_seen_at,description FROM video_pages WHERE indexable=1 AND first_seen_at>? ORDER BY first_seen_at DESC LIMIT ?`).bind(since, n).all<Seen>()).results;
}
export async function sitemapVideos(db: D1Database): Promise<Seen[]> {
  const since = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
  return (await db.prepare(`SELECT id,title,channel_id,channel_title,thumb,published_at,duration_sec,views,first_seen_at,description FROM video_pages WHERE indexable=1 AND fetched_at>? ORDER BY fetched_at DESC LIMIT 2000`).bind(since).all<Seen>()).results;
}
export async function sitemapChannels(db: D1Database): Promise<{ id: string; fetched_at: string }[]> {
  const since = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
  return (await db.prepare(`SELECT id,fetched_at FROM video_channels WHERE indexable=1 AND fetched_at>? ORDER BY fetched_at DESC LIMIT 1000`).bind(since).all<{ id: string; fetched_at: string }>()).results;
}
export async function purgeVideoCache(db: D1Database): Promise<void> {
  const cut = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
  await db.batch([db.prepare(`DELETE FROM video_pages WHERE fetched_at<?`).bind(cut), db.prepare(`DELETE FROM video_channels WHERE fetched_at<?`).bind(cut)]);
}
