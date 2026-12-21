import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { artistKey, artistPrefix } from '../lib/artistKey';
import { SELECT, view } from './music';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
/** A person's music library: liked songs, playlists, recently played and the artists they follow. */
export const libraryRoutes = new Hono<Ctx>();

const iso = () => new Date().toISOString();
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const MAX_PLAYLISTS = 50; const MAX_PLAYLIST_TRACKS = 500; const MAX_FOLLOWS = 500;
const bad = (c: any, m: string, s = 400) => c.json({ error: m }, s);
const nameSchema = z.string().trim().min(1).max(60);

// ── liked songs ──
libraryRoutes.get('/likes/ids', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT track_id FROM track_likes WHERE user_id=? ORDER BY created_at DESC LIMIT 3000`).bind(c.get('user')!.id).all<{ track_id: string }>();
  return c.json({ ids: results.map((r) => r.track_id) });
});
libraryRoutes.get('/likes', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`${SELECT} JOIN track_likes l ON l.track_id=t.id WHERE l.user_id=? AND t.status='live' ORDER BY l.created_at DESC LIMIT 500`).bind(c.get('user')!.id).all();
  return c.json({ tracks: results.map(view) });
});
libraryRoutes.put('/likes/:trackId', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('trackId')!; if (!isId(id)) return bad(c, 'Not found', 404);
  if (!(await rateLimit(c.env.DB, `like:${me.id}`, 120, 60))) return bad(c, 'Slow down a little.', 429);
  const t = await c.env.DB.prepare(`SELECT id FROM tracks WHERE id=? AND status='live'`).bind(id).first();
  if (!t) return bad(c, 'Song not found', 404);
  await c.env.DB.prepare(`INSERT OR IGNORE INTO track_likes (user_id, track_id, created_at) VALUES (?,?,?)`).bind(me.id, id, iso()).run();
  return c.json({ liked: true });
});
libraryRoutes.delete('/likes/:trackId', requireAuth, async (c) => {
  const id = c.req.param('trackId')!; if (!isId(id)) return bad(c, 'Not found', 404);
  await c.env.DB.prepare(`DELETE FROM track_likes WHERE user_id=? AND track_id=?`).bind(c.get('user')!.id, id).run();
  return c.json({ liked: false });
});

// ── recently played (distinct songs, newest first) ──
libraryRoutes.get('/recent', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `${SELECT} JOIN (SELECT track_id, MAX(created_at) last FROM track_plays WHERE user_id=? GROUP BY track_id ORDER BY last DESC LIMIT 30) r ON r.track_id=t.id WHERE t.status='live' ORDER BY r.last DESC`,
  ).bind(c.get('user')!.id).all();
  return c.json({ tracks: results.map(view) });
});

// ── playlists ──
libraryRoutes.get('/playlists', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.is_public, p.updated_at,
            (SELECT COUNT(*) FROM playlist_tracks x JOIN tracks t ON t.id=x.track_id WHERE x.playlist_id=p.id AND t.status='live') AS n,
            (SELECT t.id FROM playlist_tracks x JOIN tracks t ON t.id=x.track_id WHERE x.playlist_id=p.id AND t.status='live' AND t.cover_key IS NOT NULL ORDER BY x.position LIMIT 1) AS cover_track
       FROM playlists p WHERE p.owner_id=? ORDER BY p.updated_at DESC`,
  ).bind(c.get('user')!.id).all<any>();
  return c.json({ playlists: results.map((r) => ({ id: r.id, name: r.name, isPublic: !!r.is_public, count: r.n, cover: r.cover_track ? `/api/music/${r.cover_track}/cover` : null, updatedAt: r.updated_at })) });
});
libraryRoutes.post('/playlists', requireAuth, async (c) => {
  const me = c.get('user')!; const b = z.object({ name: nameSchema }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return bad(c, 'Give the playlist a name (up to 60 letters).');
  const n = await c.env.DB.prepare(`SELECT COUNT(*) n FROM playlists WHERE owner_id=?`).bind(me.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PLAYLISTS) return bad(c, `You can have up to ${MAX_PLAYLISTS} playlists.`);
  const id = crypto.randomUUID(); const now = iso();
  await c.env.DB.prepare(`INSERT INTO playlists (id, owner_id, name, is_public, created_at, updated_at) VALUES (?,?,?,0,?,?)`).bind(id, me.id, b.data.name, now, now).run();
  return c.json({ id, name: b.data.name }, 201);
});
libraryRoutes.get('/playlists/:id', async (c) => {
  const me = c.get('user'); const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const p = await c.env.DB.prepare(`SELECT p.*, u.username AS owner_username FROM playlists p JOIN users u ON u.id=p.owner_id WHERE p.id=?`).bind(id).first<any>();
  if (!p || (!p.is_public && p.owner_id !== me?.id)) return bad(c, 'Playlist not found', 404);
  const { results } = await c.env.DB.prepare(`${SELECT} JOIN playlist_tracks x ON x.track_id=t.id WHERE x.playlist_id=? AND t.status='live' ORDER BY x.position`).bind(id).all();
  return c.json({ id: p.id, name: p.name, isPublic: !!p.is_public, mine: p.owner_id === me?.id, by: p.owner_username, tracks: results.map(view) });
});
libraryRoutes.patch('/playlists/:id', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const b = z.object({ name: nameSchema.optional(), isPublic: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return bad(c, 'Check the name.');
  const r = await c.env.DB.prepare(`UPDATE playlists SET name=COALESCE(?3,name), is_public=COALESCE(?4,is_public), updated_at=?5 WHERE id=?1 AND owner_id=?2`).bind(id, me.id, b.data.name ?? null, b.data.isPublic === undefined ? null : b.data.isPublic ? 1 : 0, iso()).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, 'Playlist not found', 404);
});
libraryRoutes.delete('/playlists/:id', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  await c.env.DB.prepare(`DELETE FROM playlists WHERE id=? AND owner_id=?`).bind(id, c.get('user')!.id).run();
  return c.json({ ok: true });
});
libraryRoutes.post('/playlists/:id/tracks', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; if (!isId(id)) return bad(c, 'Not found', 404);
  const b = z.object({ trackId: z.string().regex(/^[0-9a-f-]{36}$/) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Choose a song');
  const p = await c.env.DB.prepare(`SELECT id FROM playlists WHERE id=? AND owner_id=?`).bind(id, me.id).first(); if (!p) return bad(c, 'Playlist not found', 404);
  const t = await c.env.DB.prepare(`SELECT id FROM tracks WHERE id=? AND status='live'`).bind(b.data.trackId).first(); if (!t) return bad(c, 'Song not found', 404);
  const n = await c.env.DB.prepare(`SELECT COUNT(*) n, COALESCE(MAX(position),0) m FROM playlist_tracks WHERE playlist_id=?`).bind(id).first<{ n: number; m: number }>();
  if ((n?.n ?? 0) >= MAX_PLAYLIST_TRACKS) return bad(c, `A playlist can hold ${MAX_PLAYLIST_TRACKS} songs.`);
  const r = await c.env.DB.prepare(`INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?,?,?,?)`).bind(id, b.data.trackId, (n?.m ?? 0) + 1, iso()).run();
  await c.env.DB.prepare(`UPDATE playlists SET updated_at=? WHERE id=?`).bind(iso(), id).run();
  return c.json({ added: !!r.meta.changes });
});
libraryRoutes.delete('/playlists/:id/tracks/:trackId', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; const tid = c.req.param('trackId')!; if (!isId(id) || !isId(tid)) return bad(c, 'Not found', 404);
  const p = await c.env.DB.prepare(`SELECT id FROM playlists WHERE id=? AND owner_id=?`).bind(id, me.id).first(); if (!p) return bad(c, 'Playlist not found', 404);
  await c.env.DB.prepare(`DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?`).bind(id, tid).run();
  await c.env.DB.prepare(`UPDATE playlists SET updated_at=? WHERE id=?`).bind(iso(), id).run();
  return c.json({ ok: true });
});

// ── following artists (stored by the stable 8-character artist id prefix, so a renamed artist stays followed) ──
libraryRoutes.get('/following/ids', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT artist_key FROM artist_follows WHERE user_id=?`).bind(c.get('user')!.id).all<{ artist_key: string }>();
  return c.json({ ids: results.map((r) => r.artist_key) });
});
libraryRoutes.get('/following', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.username, u.artist_name, (SELECT COUNT(*) FROM tracks t WHERE t.owner_id=u.id AND t.status='live') AS songs
       FROM artist_follows f JOIN users u ON u.id LIKE f.artist_key || '%' WHERE f.user_id=? AND u.artist_status='approved' AND u.status='active' ORDER BY f.created_at DESC LIMIT 200`,
  ).bind(c.get('user')!.id).all<any>();
  return c.json({ artists: results.map((a) => { const name = a.artist_name || a.username; return { key: artistKey(name, a.id), name, songs: a.songs }; }) });
});
libraryRoutes.put('/follow/:key', requireAuth, async (c) => {
  const me = c.get('user')!; const prefix = artistPrefix(c.req.param('key')!); if (!prefix) return bad(c, 'Artist not found', 404);
  if (!(await rateLimit(c.env.DB, `follow:${me.id}`, 60, 60))) return bad(c, 'Slow down a little.', 429);
  const a = await c.env.DB.prepare(`SELECT id FROM users WHERE id LIKE ?1 AND artist_status='approved' AND status='active' LIMIT 1`).bind(prefix + '%').first<{ id: string }>();
  if (!a) return bad(c, 'Artist not found', 404);
  if (a.id === me.id) return bad(c, 'You cannot follow yourself.');
  const n = await c.env.DB.prepare(`SELECT COUNT(*) n FROM artist_follows WHERE user_id=?`).bind(me.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_FOLLOWS) return bad(c, `You can follow up to ${MAX_FOLLOWS} artists.`);
  await c.env.DB.prepare(`INSERT OR IGNORE INTO artist_follows (user_id, artist_key, created_at) VALUES (?,?,?)`).bind(me.id, prefix, iso()).run();
  return c.json({ following: true });
});
libraryRoutes.delete('/follow/:key', requireAuth, async (c) => {
  const prefix = artistPrefix(c.req.param('key')!); if (!prefix) return bad(c, 'Artist not found', 404);
  await c.env.DB.prepare(`DELETE FROM artist_follows WHERE user_id=? AND artist_key=?`).bind(c.get('user')!.id, prefix).run();
  return c.json({ following: false });
});
