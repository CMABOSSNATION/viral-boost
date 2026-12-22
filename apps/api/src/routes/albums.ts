import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { artistKey } from '../lib/artistKey';
import { sniff } from './files';
import { SELECT, view } from './music';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
/** Albums, EPs and singles: an approved artist groups their songs in order, and anyone can play or save the whole thing. */
export const albumRoutes = new Hono<Ctx>();

const iso = () => new Date().toISOString();
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const MAX_COVER = 2 * 1024 * 1024; const MAX_ALBUMS = 30; const MAX_TRACKS = 40;
const bad = (c: any, m: string, s = 400) => c.json({ error: m }, s);

export const albumBrief = (a: any) => ({
  id: a.id, title: a.title, kind: a.kind, year: a.year ?? null, cover: a.cover_key ? `/api/albums/${a.id}/cover` : null,
  artist: a.artist_name || a.owner_username, artistKey: artistKey(a.artist_name || a.owner_username, a.owner_id), count: a.n ?? undefined, createdAt: a.created_at,
});
const ALBUM = `SELECT a.*, u.username AS owner_username, u.artist_name AS artist_name FROM albums a JOIN users u ON u.id=a.owner_id`;
const thisYear = () => new Date().getUTCFullYear();

/** The songs of an album, in track order. Only live songs are shown; the owner also sees hidden ones. */
async function albumTracks(db: D1Database, id: string, includeHidden: boolean) {
  const { results } = await db.prepare(`${SELECT} WHERE t.album_id=? AND t.status IN (${includeHidden ? `'live','hidden'` : `'live'`}) ORDER BY COALESCE(t.track_no, 9999), t.created_at`).bind(id).all();
  return results;
}

albumRoutes.get('/mine', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`${ALBUM.replace('SELECT a.*', 'SELECT a.*, (SELECT COUNT(*) FROM tracks t WHERE t.album_id=a.id AND t.status<>\'removed\') AS n')} WHERE a.owner_id=? AND a.status<>'removed' ORDER BY a.created_at DESC`).bind(c.get('user')!.id).all();
  return c.json({ albums: results.map(albumBrief) });
});

albumRoutes.get('/saved', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `${ALBUM.replace('SELECT a.*', 'SELECT a.*, (SELECT COUNT(*) FROM tracks t WHERE t.album_id=a.id AND t.status=\'live\') AS n')} JOIN album_saves s ON s.album_id=a.id WHERE s.user_id=? AND a.status='live' ORDER BY s.created_at DESC LIMIT 200`,
  ).bind(c.get('user')!.id).all();
  return c.json({ albums: results.filter((a: any) => a.n > 0).map(albumBrief) });
});

albumRoutes.post('/', requireAuth, requireVerified, async (c) => {
  if (!c.env.FILES) return bad(c, 'Uploads are not enabled yet', 503);
  const me = c.get('user')!; const db = c.env.DB;
  const who = await db.prepare(`SELECT artist_status FROM users WHERE id=?`).bind(me.id).first<{ artist_status: string | null }>();
  if (who?.artist_status !== 'approved') return bad(c, 'Only approved artists can make albums.', 403);
  if (!(await rateLimit(db, `album:new:${me.id}`, 10, 86400))) return bad(c, 'You can create 10 albums a day. Try again tomorrow.', 429);
  const n = await db.prepare(`SELECT COUNT(*) n FROM albums WHERE owner_id=? AND status<>'removed'`).bind(me.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_ALBUMS) return bad(c, `You can have up to ${MAX_ALBUMS} albums.`);
  const form = await c.req.formData().catch(() => null); if (!form) return bad(c, 'Invalid request');
  const m = z.object({ title: z.string().trim().min(2, 'Enter the album title').max(80), kind: z.enum(['album', 'ep', 'single']).default('album'), year: z.coerce.number().int().min(1960).max(thisYear() + 1).optional() })
    .safeParse({ title: form.get('title') ?? '', kind: form.get('kind') || undefined, year: form.get('year') || undefined });
  if (!m.success) return bad(c, m.error.issues[0]?.message ?? 'Check the album details');
  const id = crypto.randomUUID(); let coverKey: string | null = null; let coverMime: string | null = null;
  const cf = form.get('cover');
  if (cf && typeof cf !== 'string' && (cf as File).size > 0) {
    if ((cf as File).size > MAX_COVER) return bad(c, 'Cover art must be under 2 MB', 413);
    const cb = new Uint8Array(await (cf as File).arrayBuffer()); const ck = sniff(cb);
    if (!ck || ck.video) return bad(c, 'Cover art must be a JPG, PNG or WEBP image', 415);
    coverKey = `music/album-${id}.${ck.ext}`; coverMime = ck.mime; await c.env.FILES.put(coverKey, cb, { httpMetadata: { contentType: ck.mime } });
  }
  const now = iso();
  await db.prepare(`INSERT INTO albums (id,owner_id,title,kind,year,cover_key,cover_mime,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).bind(id, me.id, m.data.title, m.data.kind, m.data.year ?? null, coverKey, coverMime, now, now).run();
  return c.json({ id }, 201);
});

albumRoutes.get('/:id/cover', async (c) => {
  const id = c.req.param('id')!;
  if (!c.env.FILES || !isId(id)) return bad(c, 'Not found', 404);
  const a = await c.env.DB.prepare(`SELECT cover_key, cover_mime, status FROM albums WHERE id=?`).bind(id).first<any>();
  if (!a || !a.cover_key || a.status !== 'live') return bad(c, 'Not found', 404);
  const obj = await c.env.FILES.get(a.cover_key); if (!obj) return bad(c, 'Not found', 404);
  return new Response(obj.body, { headers: { 'Content-Type': a.cover_mime, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
});

albumRoutes.get('/:id', async (c) => {
  const me = c.get('user'); const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Album not found', 404);
  const a = await c.env.DB.prepare(`${ALBUM} WHERE a.id=?`).bind(id).first<any>();
  const mine = !!a && a.owner_id === me?.id;
  if (!a || a.status === 'removed' || (a.status === 'hidden' && !mine)) return bad(c, 'Album not found', 404);
  const tracks = await albumTracks(c.env.DB, id, mine);
  if (!mine && tracks.length === 0) return bad(c, 'Album not found', 404);
  const saved = me ? await c.env.DB.prepare(`SELECT 1 x FROM album_saves WHERE user_id=? AND album_id=?`).bind(me.id, id).first() : null;
  const saves = await c.env.DB.prepare(`SELECT COUNT(*) n FROM album_saves WHERE album_id=?`).bind(id).first<{ n: number }>();
  return c.json({ ...albumBrief({ ...a, n: tracks.length }), mine, saved: !!saved, saves: saves?.n ?? 0, tracks: tracks.map(view) });
});

albumRoutes.patch('/:id', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const b = z.object({ title: z.string().trim().min(2).max(80).optional(), kind: z.enum(['album', 'ep', 'single']).optional(), year: z.number().int().min(1960).max(thisYear() + 1).nullable().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return bad(c, 'Check the album details');
  const r = await c.env.DB.prepare(`UPDATE albums SET title=COALESCE(?3,title), kind=COALESCE(?4,kind), year=CASE WHEN ?5=1 THEN ?6 ELSE year END, updated_at=?7 WHERE id=?1 AND owner_id=?2 AND status<>'removed'`)
    .bind(id, me.id, b.data.title ?? null, b.data.kind ?? null, b.data.year === undefined ? 0 : 1, b.data.year ?? null, iso()).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, 'Album not found', 404);
});

/** A new cover for an album the artist owns. */
albumRoutes.post('/:id/cover', requireAuth, async (c) => {
  if (!c.env.FILES) return bad(c, 'Uploads are not enabled yet', 503);
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const a = await c.env.DB.prepare(`SELECT id, cover_key FROM albums WHERE id=? AND owner_id=? AND status<>'removed'`).bind(id, me.id).first<{ id: string; cover_key: string | null }>(); if (!a) return bad(c, 'Album not found', 404);
  const form = await c.req.formData().catch(() => null); const cf = form?.get('cover');
  if (!cf || typeof cf === 'string' || (cf as File).size === 0) return bad(c, 'Choose a cover image');
  if ((cf as File).size > MAX_COVER) return bad(c, 'Cover art must be under 2 MB', 413);
  const cb = new Uint8Array(await (cf as File).arrayBuffer()); const ck = sniff(cb);
  if (!ck || ck.video) return bad(c, 'Cover art must be a JPG, PNG or WEBP image', 415);
  const key = `music/album-${id}-${Date.now()}.${ck.ext}`;
  await c.env.FILES.put(key, cb, { httpMetadata: { contentType: ck.mime } });
  await c.env.DB.prepare(`UPDATE albums SET cover_key=?, cover_mime=?, updated_at=? WHERE id=?`).bind(key, ck.mime, iso(), id).run();
  if (a.cover_key) await c.env.FILES.delete(a.cover_key).catch(() => {});
  return c.json({ ok: true });
});

albumRoutes.delete('/:id', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const a = await c.env.DB.prepare(`SELECT cover_key FROM albums WHERE id=? AND owner_id=?`).bind(id, me.id).first<{ cover_key: string | null }>(); if (!a) return bad(c, 'Album not found', 404);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE tracks SET album_id=NULL, track_no=NULL WHERE album_id=?`).bind(id),   // the songs stay, as singles
    c.env.DB.prepare(`DELETE FROM albums WHERE id=? AND owner_id=?`).bind(id, me.id),
  ]);
  if (a.cover_key) await c.env.FILES?.delete(a.cover_key).catch(() => {});
  return c.json({ ok: true });
});

/** Set which of the artist's own songs are in the album, and in what order. One call handles adding, removing and reordering. */
albumRoutes.put('/:id/tracks', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const b = z.object({ trackIds: z.array(z.string().regex(/^[0-9a-f-]{36}$/)).max(MAX_TRACKS) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || new Set(b.data.trackIds).size !== b.data.trackIds.length) return bad(c, `Choose up to ${MAX_TRACKS} different songs.`);
  const a = await c.env.DB.prepare(`SELECT id FROM albums WHERE id=? AND owner_id=? AND status<>'removed'`).bind(id, me.id).first(); if (!a) return bad(c, 'Album not found', 404);
  const ids = b.data.trackIds;
  if (ids.length) {
    const own = await c.env.DB.prepare(`SELECT COUNT(*) n FROM tracks WHERE owner_id=? AND status<>'removed' AND id IN (${ids.map(() => '?').join(',')})`).bind(me.id, ...ids).first<{ n: number }>();
    if ((own?.n ?? 0) !== ids.length) return bad(c, 'You can only add your own songs.');
  }
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE tracks SET album_id=NULL, track_no=NULL WHERE album_id=?1 AND owner_id=?2`).bind(id, me.id),
    ...ids.map((tid, i) => c.env.DB.prepare(`UPDATE tracks SET album_id=?1, track_no=?2 WHERE id=?3 AND owner_id=?4`).bind(id, i + 1, tid, me.id)),
    c.env.DB.prepare(`UPDATE albums SET updated_at=? WHERE id=?`).bind(iso(), id),
  ]);
  return c.json({ ok: true, count: ids.length });
});

albumRoutes.put('/:id/save', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  if (!(await rateLimit(c.env.DB, `asave:${me.id}`, 120, 60))) return bad(c, 'Slow down a little.', 429);
  const a = await c.env.DB.prepare(`SELECT id FROM albums WHERE id=? AND status='live'`).bind(id).first(); if (!a) return bad(c, 'Album not found', 404);
  await c.env.DB.prepare(`INSERT OR IGNORE INTO album_saves (user_id, album_id, created_at) VALUES (?,?,?)`).bind(me.id, id, iso()).run();
  return c.json({ saved: true });
});
albumRoutes.delete('/:id/save', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  await c.env.DB.prepare(`DELETE FROM album_saves WHERE user_id=? AND album_id=?`).bind(c.get('user')!.id, id).run();
  return c.json({ saved: false });
});
