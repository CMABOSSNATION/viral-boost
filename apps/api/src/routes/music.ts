import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { sniff } from './files';
import { marketSettings } from '../lib/money';
import { sendGift } from '../market/gifts';
import { notify } from '../lib/notify';
import { safePage } from '../lib/security';
import { artistKey, artistPrefix } from '../lib/artistKey';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const musicRoutes = new Hono<Ctx>();
export const adminMusicRoutes = new Hono<Ctx>();

export const GENRES = ['Afrobeat', 'Gospel', 'Hip hop', 'R&B', 'Dancehall', 'Reggae', 'Pop', 'Kadongo Kamu', 'Bongo Flava', 'Amapiano', 'Traditional', 'Other'] as const;
const MAX_AUDIO = 15 * 1024 * 1024;
const MAX_COVER = 2 * 1024 * 1024;
const MAX_TRACKS_PER_USER = 100;
const AUTO_HIDE_REPORTS = 3;
const iso = () => new Date().toISOString();

/** Identify audio from its bytes; the browser-supplied type is never trusted. */
function sniffAudio(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', ext: 'mp3' };
  if (at(0, 'OggS')) return { mime: 'audio/ogg', ext: 'ogg' };
  if (at(4, 'ftyp') && ['M4A ', 'M4B ', 'mp42', 'isom', 'iso2'].some((brand) => at(8, brand))) return { mime: 'audio/mp4', ext: 'm4a' };
  return null;
}

export const view = (r: any) => ({
  id: r.id, title: r.title, artist: r.artist_name, genre: r.genre, duration: r.duration_sec ?? null,
  plays: r.plays, downloads: r.downloads, createdAt: r.created_at, owner: r.owner_username ?? null,
  cover: r.cover_key ? `/api/music/${r.id}/cover` : r.album_cover_id ? `/api/albums/${r.album_cover_id}/cover` : null, albumId: r.album_id ?? null, trackNo: r.track_no ?? null, audio: `/api/music/${r.id}/audio`,
  artistKey: r.owner_id ? artistKey(r.artist_name, r.owner_id) : null,
});
export const SELECT = `SELECT t.*, u.username AS owner_username, (SELECT a.id FROM albums a WHERE a.id=t.album_id AND a.cover_key IS NOT NULL AND a.status='live') AS album_cover_id FROM tracks t JOIN users u ON u.id = t.owner_id`;
/** A short album card for lists: title, cover, artist and size. */
const albumBriefLite = (a: any) => ({ id: a.id, title: a.title, kind: a.kind, year: a.year ?? null, cover: a.cover_key ? `/api/albums/${a.id}/cover` : null, artist: a.artist_name || a.owner_username, artistKey: artistKey(a.artist_name || a.owner_username, a.owner_id), count: a.n });
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

// ── browse ──
musicRoutes.get('/genres', (c) => c.json({ genres: GENRES }));

/** Home: this week's chart, new releases, most downloaded, genres, and a "picked for you" row from what this member has played. */
musicRoutes.get('/home', async (c) => {
  const db = c.env.DB; const me = c.get('user');
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [trending, newest, topDl, genres] = await Promise.all([
    db.prepare(`SELECT t.*, u.username AS owner_username, (SELECT a.id FROM albums a WHERE a.id=t.album_id AND a.cover_key IS NOT NULL AND a.status='live') AS album_cover_id, COUNT(p.id) AS wk FROM tracks t JOIN users u ON u.id=t.owner_id
                LEFT JOIN track_plays p ON p.track_id=t.id AND p.created_at >= ?1 WHERE t.status='live'
                GROUP BY t.id ORDER BY wk DESC, t.plays DESC, t.created_at DESC LIMIT 15`).bind(weekAgo).all(),
    db.prepare(`${SELECT} WHERE t.status='live' ORDER BY t.created_at DESC LIMIT 15`).all(),
    db.prepare(`${SELECT} WHERE t.status='live' AND t.downloads > 0 ORDER BY t.downloads DESC LIMIT 10`).all(),
    db.prepare(`SELECT genre, COUNT(*) n FROM tracks WHERE status='live' GROUP BY genre ORDER BY n DESC`).all<{ genre: string; n: number }>(),
  ]);
  let forYou: { genre: string; tracks: any[] } | null = null;
  if (me) {
    const top = await db.prepare(`SELECT t.genre FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE p.user_id=? GROUP BY t.genre ORDER BY COUNT(*) DESC LIMIT 1`).bind(me.id).first<{ genre: string }>();
    if (top) {
      const { results } = await db.prepare(`${SELECT} WHERE t.status='live' AND t.genre=?1 AND t.id NOT IN (SELECT track_id FROM track_plays WHERE user_id=?2) ORDER BY t.plays DESC LIMIT 10`).bind(top.genre, me.id).all();
      if (results.length) forYou = { genre: top.genre, tracks: results.map(view) };
    }
  }
  const newAlbums = await db.prepare(`SELECT a.*, u.username AS owner_username, u.artist_name AS artist_name, (SELECT COUNT(*) FROM tracks t WHERE t.album_id=a.id AND t.status='live') AS n FROM albums a JOIN users u ON u.id=a.owner_id WHERE a.status='live' ORDER BY a.created_at DESC LIMIT 20`).all<any>();
  const monthAgo = new Date(Date.now() - 30 * 86400_000).toISOString();
  const liked = await db.prepare(`SELECT t.*, u.username AS owner_username, COUNT(l.user_id) AS likes FROM tracks t JOIN users u ON u.id=t.owner_id JOIN track_likes l ON l.track_id=t.id
                                  WHERE t.status='live' AND l.created_at >= ?1 GROUP BY t.id ORDER BY likes DESC, t.plays DESC LIMIT 10`).bind(monthAgo).all();
  let recent: any[] = []; let fromFollowed: any[] = [];
  if (me) {
    const [r, f] = await Promise.all([
      db.prepare(`${SELECT} JOIN (SELECT track_id, MAX(created_at) last FROM track_plays WHERE user_id=? GROUP BY track_id ORDER BY last DESC LIMIT 10) r ON r.track_id=t.id WHERE t.status='live' ORDER BY r.last DESC`).bind(me.id).all(),
      db.prepare(`${SELECT} WHERE t.status='live' AND t.created_at >= ?2 AND EXISTS (SELECT 1 FROM artist_follows f WHERE f.user_id=?1 AND t.owner_id LIKE f.artist_key || '%') ORDER BY t.created_at DESC LIMIT 10`).bind(me.id, monthAgo).all(),
    ]);
    recent = r.results.map(view); fromFollowed = f.results.map(view);
  }
  return c.json({ trending: trending.results.map(view), newest: newest.results.map(view), topDownloads: topDl.results.map(view), mostLiked: liked.results.map(view), albums: newAlbums.results.filter((a) => a.n > 0).slice(0, 10).map(albumBriefLite), recent, fromFollowed, genres: genres.results, forYou });
});

musicRoutes.get('/', async (c) => {
  const genre = c.req.query('genre'); const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().slice(0, 60);
  const page = safePage(c.req.query('page'));
  const where: string[] = [`t.status='live'`]; const args: unknown[] = [];
  if (genre && (GENRES as readonly string[]).includes(genre)) { where.push(`t.genre=?${args.length + 1}`); args.push(genre); }
  if (q) { where.push(`(t.title LIKE ?${args.length + 1} OR t.artist_name LIKE ?${args.length + 1})`); args.push(`%${q}%`); }
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY t.plays DESC, t.created_at DESC LIMIT 30 OFFSET ${page * 30}`).bind(...args).all();
  return c.json({ tracks: results.map(view), hasMore: results.length === 30 });
});

/** One search box: songs, artists and public playlists that match. Artists are matched by their artist name or username. */
musicRoutes.get('/search', async (c) => {
  const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().slice(0, 60);
  if (q.length < 2) return c.json({ tracks: [], artists: [], playlists: [], albums: [] });
  if (!(await rateLimit(c.env.DB, `msearch:${await ipHash(c)}`, 120, 60))) return c.json({ error: 'Too many searches. Wait a moment.' }, 429);
  const like = `%${q}%`; const db = c.env.DB;
  const albumsQ = db.prepare(`SELECT a.*, u.username AS owner_username, u.artist_name AS artist_name, (SELECT COUNT(*) FROM tracks t WHERE t.album_id=a.id AND t.status='live') AS n FROM albums a JOIN users u ON u.id=a.owner_id WHERE a.status='live' AND (a.title LIKE ?1 OR u.artist_name LIKE ?1 OR u.username LIKE ?1) ORDER BY a.created_at DESC LIMIT 6`).bind(like).all<any>();
  const [tracks, artists, lists, albumRes] = await Promise.all([
    db.prepare(`${SELECT} WHERE t.status='live' AND (t.title LIKE ?1 OR t.artist_name LIKE ?1) ORDER BY t.plays DESC, t.created_at DESC LIMIT 20`).bind(like).all(),
    db.prepare(`SELECT u.id, u.username, u.artist_name, (SELECT COUNT(*) FROM tracks t WHERE t.owner_id=u.id AND t.status='live') AS songs
                  FROM users u WHERE u.artist_status='approved' AND u.status='active' AND (u.artist_name LIKE ?1 OR u.username LIKE ?1) ORDER BY songs DESC LIMIT 6`).bind(like).all<any>(),
    db.prepare(`SELECT p.id, p.name, u.username AS by_user, (SELECT COUNT(*) FROM playlist_tracks x WHERE x.playlist_id=p.id) AS n
                  FROM playlists p JOIN users u ON u.id=p.owner_id WHERE p.is_public=1 AND p.name LIKE ?1 ORDER BY n DESC LIMIT 6`).bind(like).all<any>(),
    albumsQ,
  ]);
  return c.json({
    tracks: tracks.results.map(view),
    artists: artists.results.filter((a) => a.songs > 0).map((a) => ({ key: artistKey(a.artist_name || a.username, a.id), name: a.artist_name || a.username, songs: a.songs })),
    playlists: lists.results.filter((p) => p.n > 0).map((p) => ({ id: p.id, name: p.name, by: p.by_user, count: p.n })),
    albums: albumRes.results.filter((a) => a.n > 0).map(albumBriefLite),
  });
});

musicRoutes.get('/mine', requireAuth, async (c) => {
  const me = c.get('user')!;
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE t.owner_id=? AND t.status<>'removed' ORDER BY t.created_at DESC`).bind(me.id).all();
  return c.json({ tracks: results.map((r: any) => ({ ...view(r), status: r.status, reports: r.report_count })) });
});

// ── artists: only approved artists can upload ──
musicRoutes.get('/artist/me', requireAuth, async (c) => {
  const me = c.get('user')!; const db = c.env.DB;
  const u = await db.prepare(`SELECT artist_status, artist_name, artist_bio, artist_link FROM users WHERE id=?`).bind(me.id).first<any>();
  // Gifts paid from a fan's wallet and gifts paid straight from mobile money (including by people with no account) are shown together.
  const [tot, recent] = await Promise.all([
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(a),0) s FROM (SELECT artist_amount_ugx a FROM gifts WHERE to_user_id=?1 AND status='paid' UNION ALL SELECT artist_amount_ugx FROM direct_payments WHERE to_user_id=?1 AND purpose='gift' AND credited_at IS NOT NULL)`).bind(me.id).first<{ n: number; s: number }>(),
    db.prepare(`SELECT amt, message, at, title, who FROM (
                  SELECT g.artist_amount_ugx amt, g.message message, g.created_at at, t.title title, f.username who FROM gifts g JOIN tracks t ON t.id=g.track_id JOIN users f ON f.id=g.from_user_id WHERE g.to_user_id=?1 AND g.status='paid'
                  UNION ALL
                  SELECT d.artist_amount_ugx, d.message, d.created_at, t.title, COALESCE(f.username, d.payer_name, 'A fan') FROM direct_payments d JOIN tracks t ON t.id=d.target_id LEFT JOIN users f ON f.id=d.user_id WHERE d.to_user_id=?1 AND d.purpose='gift' AND d.credited_at IS NOT NULL
                ) ORDER BY at DESC LIMIT 20`).bind(me.id).all<any>(),
  ]);
  return c.json({
    status: u?.artist_status ?? null, name: u?.artist_name ?? null, bio: u?.artist_bio ?? null, link: u?.artist_link ?? null,
    giftsCount: tot?.n ?? 0, giftsTotal: tot?.s ?? 0,
    gifts: recent.results.map((g: any) => ({ amount: g.amt, message: g.message, createdAt: g.at, track: g.title, from: g.who })),
  });
});

/** An artist's own numbers: plays by day, listeners, followers, likes and their top songs this week. Only for the artist themselves. */
musicRoutes.get('/artist/stats', requireAuth, async (c) => {
  const me = c.get('user')!; const db = c.env.DB;
  const day = 86400_000; const since14 = new Date(Date.now() - 14 * day).toISOString(); const since7 = new Date(Date.now() - 7 * day).toISOString(); const since30 = new Date(Date.now() - 30 * day).toISOString();
  const [series, week, month, listeners, fol, likes, top] = await Promise.all([
    db.prepare(`SELECT substr(p.created_at,1,10) d, COUNT(*) n FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE t.owner_id=?1 AND p.created_at>=?2 GROUP BY d ORDER BY d`).bind(me.id, since14).all<{ d: string; n: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE t.owner_id=?1 AND p.created_at>=?2`).bind(me.id, since7).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE t.owner_id=?1 AND p.created_at>=?2`).bind(me.id, since30).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(DISTINCT COALESCE(p.user_id, p.ip_hash)) n FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE t.owner_id=?1 AND p.created_at>=?2`).bind(me.id, since30).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM artist_follows WHERE artist_key=?`).bind(me.id.replace(/-/g, '').slice(0, 8)).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM track_likes l JOIN tracks t ON t.id=l.track_id WHERE t.owner_id=?`).bind(me.id).first<{ n: number }>(),
    db.prepare(`SELECT t.id, t.title, COUNT(p.id) wk, (SELECT COUNT(*) FROM track_likes l WHERE l.track_id=t.id) likes
                  FROM tracks t LEFT JOIN track_plays p ON p.track_id=t.id AND p.created_at>=?2 WHERE t.owner_id=?1 AND t.status='live' GROUP BY t.id ORDER BY wk DESC, t.plays DESC LIMIT 5`).bind(me.id, since7).all<any>(),
  ]);
  const byDay = new Map(series.results.map((r) => [r.d, r.n]));
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * day).toISOString().slice(0, 10); return { date: d, plays: byDay.get(d) ?? 0 }; });
  return c.json({ days, playsThisWeek: week?.n ?? 0, playsThisMonth: month?.n ?? 0, listenersThisMonth: listeners?.n ?? 0, followers: fol?.n ?? 0, likes: likes?.n ?? 0, topSongs: top.results.map((t) => ({ id: t.id, title: t.title, plays: t.wk, likes: t.likes })) });
});

/** Public artist page: approved artists only. The address ends in the first 8 characters of the artist's id. */
musicRoutes.get('/artist/:key', async (c) => {
  const prefix = artistPrefix(c.req.param('key')!);
  if (!prefix) return c.json({ error: 'Artist not found' }, 404);
  const db = c.env.DB;
  const a = await db.prepare(`SELECT id, username, artist_name, artist_bio, artist_link, created_at FROM users WHERE id LIKE ?1 AND artist_status='approved' AND status='active' LIMIT 1`).bind(prefix + '%').first<any>();
  if (!a) return c.json({ error: 'Artist not found' }, 404);
  const [songs, tot] = await Promise.all([
    db.prepare(`${SELECT} WHERE t.owner_id=? AND t.status='live' ORDER BY t.plays DESC, t.created_at DESC LIMIT 50`).bind(a.id).all(),
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(plays),0) plays, COALESCE(SUM(downloads),0) downloads FROM tracks WHERE owner_id=? AND status='live'`).bind(a.id).first<{ n: number; plays: number; downloads: number }>(),
  ]);
  const name = a.artist_name || a.username;
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const wk = await db.prepare(`SELECT COUNT(*) n FROM track_plays p JOIN tracks t ON t.id=p.track_id WHERE t.owner_id=? AND p.created_at>?`).bind(a.id, weekAgo).first<{ n: number }>();
  const albumRows = await db.prepare(`SELECT a.*, ?2 AS owner_username, ?3 AS artist_name, (SELECT COUNT(*) FROM tracks t WHERE t.album_id=a.id AND t.status='live') AS n FROM albums a WHERE a.owner_id=?1 AND a.status='live' ORDER BY COALESCE(a.year,0) DESC, a.created_at DESC LIMIT 30`).bind(a.id, a.username, a.artist_name).all<any>();
  const fol = await db.prepare(`SELECT COUNT(*) n FROM artist_follows WHERE artist_key=?`).bind(prefix).first<{ n: number }>();
  const me = c.get('user'); const amFollowing = me ? await db.prepare(`SELECT 1 x FROM artist_follows WHERE user_id=? AND artist_key=?`).bind(me.id, prefix).first() : null;
  return c.json({ albums: albumRows.results.filter((x) => x.n > 0).map((x) => ({ id: x.id, title: x.title, kind: x.kind, year: x.year ?? null, cover: x.cover_key ? `/api/albums/${x.id}/cover` : null, count: x.n })), followers: fol?.n ?? 0, following: !!amFollowing, key: artistKey(name, a.id), name, bio: a.artist_bio ?? null, link: /^https?:\/\//i.test(a.artist_link ?? '') ? a.artist_link : null, since: a.created_at, songs: songs.results.map(view), totals: { songs: tot?.n ?? 0, plays: tot?.plays ?? 0, downloads: tot?.downloads ?? 0, playsThisWeek: wk?.n ?? 0 } });
});

/** Public weekly chart: the most-played songs and artists of the last 7 days. */
musicRoutes.get('/charts', async (c) => {
  const db = c.env.DB; const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [songs, artists] = await Promise.all([
    db.prepare(`SELECT t.*, u.username AS owner_username, COUNT(p.id) AS week_plays FROM track_plays p JOIN tracks t ON t.id=p.track_id JOIN users u ON u.id=t.owner_id WHERE p.created_at>? AND t.status='live' GROUP BY t.id ORDER BY week_plays DESC, t.plays DESC LIMIT 20`).bind(weekAgo).all<any>(),
    db.prepare(`SELECT u.id, u.username, u.artist_name, COUNT(p.id) AS week_plays, COUNT(DISTINCT t.id) AS songs FROM track_plays p JOIN tracks t ON t.id=p.track_id JOIN users u ON u.id=t.owner_id WHERE p.created_at>? AND t.status='live' AND u.artist_status='approved' GROUP BY u.id ORDER BY week_plays DESC LIMIT 10`).bind(weekAgo).all<any>(),
  ]);
  return c.json({
    since: weekAgo,
    songs: songs.results.map((r: any, i: number) => ({ ...view(r), rank: i + 1, weekPlays: r.week_plays })),
    artists: artists.results.map((r: any, i: number) => ({ rank: i + 1, name: r.artist_name || r.username, key: artistKey(r.artist_name || r.username, r.id), weekPlays: r.week_plays, songs: r.songs })),
  });
});

musicRoutes.post('/artist/apply', requireAuth, requireVerified, async (c) => {
  const me = c.get('user')!; const db = c.env.DB;
  const b = z.object({
    name: z.string().trim().min(2, 'Enter your artist or stage name').max(60),
    bio: z.string().trim().min(10, 'Tell us a little about your music (at least 10 characters)').max(300),
    link: z.string().trim().max(300).refine((v) => v === '' || /^https?:\/\//i.test(v), 'The link must start with https://').optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: b.error.issues[0]?.message ?? 'Check your details' }, 400);
  if (!(await rateLimit(db, `artist:apply:${me.id}`, 3, 86400))) return c.json({ error: 'You can apply 3 times a day.' }, 429);
  const r = await db.prepare(`UPDATE users SET artist_status='pending', artist_name=?2, artist_bio=?3, artist_link=?4, artist_applied_at=?5, updated_at=?5 WHERE id=?1 AND COALESCE(artist_status,'') <> 'approved'`)
    .bind(me.id, b.data.name, b.data.bio, b.data.link || null, iso()).run();
  if (r.meta.changes !== 1) return c.json({ error: 'You are already an approved artist.' }, 409);
  return c.json({ ok: true });
});

// ── gift an artist money from your wallet ──
musicRoutes.post('/:id/gift', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; const me = c.get('user')!; const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const b = z.object({ amount: z.number().int().min(500, 'The smallest gift is UGX 500').max(500_000, 'The largest gift is UGX 500,000'), message: z.string().trim().max(120).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: b.error.issues[0]?.message ?? 'Choose an amount' }, 400);
  if (!(await rateLimit(db, `gift:${me.id}`, 20, 86400))) return c.json({ error: 'You can send 20 gifts a day.' }, 429);
  const r = await sendGift(db, { trackId: id, fromUserId: me.id, amount: b.data.amount, message: b.data.message, commissionPercent: (await marketSettings(db)).giftCommissionPercent });
  if (r.ok) return c.json({ ok: true, artistReceives: r.artistAmount }, 201);
  if (r.code === 'insufficient') return c.json({ error: 'Not enough money in your wallet. Add money in the Shop, then try again.', code: 'insufficient' }, 402);
  if (r.code === 'own') return c.json({ error: 'You cannot gift your own song.' }, 400);
  if (r.code === 'too_small') return c.json({ error: 'That gift is too small after fees. Try a larger amount.' }, 400);
  return c.json({ error: 'Song not found' }, 404);
});

// ── upload ──
musicRoutes.post('/', requireAuth, requireVerified, async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Music uploads are not enabled yet' }, 503);
  const me = c.get('user')!; const db = c.env.DB;
  const who = await db.prepare(`SELECT artist_status FROM users WHERE id=?`).bind(me.id).first<{ artist_status: string | null }>();
  if (who?.artist_status !== 'approved') return c.json({ error: 'Only approved artists can upload music. Apply to become an artist first.', code: 'not_artist' }, 403);
  if (!(await rateLimit(db, `music:up:${me.id}`, 10, 86400))) return c.json({ error: 'You can upload 10 songs a day. Try again tomorrow.' }, 429);
  const own = await db.prepare(`SELECT COUNT(*) n FROM tracks WHERE owner_id=? AND status<>'removed'`).bind(me.id).first<{ n: number }>();
  if ((own?.n ?? 0) >= MAX_TRACKS_PER_USER) return c.json({ error: 'You have reached the limit of 100 songs.' }, 400);

  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: 'Invalid upload' }, 400);
  const meta = z.object({
    title: z.string().trim().min(2, 'Enter the song title').max(80),
    artist: z.string().trim().min(2, 'Enter the artist name').max(60),
    genre: z.enum(GENRES),
    rights: z.string().refine((v) => v === 'true', 'Please confirm you own the rights to this song'),
    duration: z.coerce.number().int().min(1).max(1800).optional(),
  }).safeParse({ title: form.get('title') ?? '', artist: form.get('artist') ?? '', genre: form.get('genre') ?? '', rights: form.get('rights') ?? '', duration: form.get('duration') || undefined });
  if (!meta.success) return c.json({ error: meta.error.issues[0]?.message ?? 'Check the song details' }, 400);

  const file = form.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'Choose an audio file (MP3, M4A or OGG)' }, 400);
  const f = file as File;
  if (f.size === 0 || f.size > MAX_AUDIO) return c.json({ error: 'The song must be under 15 MB' }, 413);
  const bytes = new Uint8Array(await f.arrayBuffer());
  const kind = sniffAudio(bytes);
  if (!kind) return c.json({ error: 'Only MP3, M4A or OGG audio files are allowed' }, 415);
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (await db.prepare(`SELECT 1 FROM tracks WHERE audio_sha256=? AND status IN ('live','hidden')`).bind(sha).first()) return c.json({ error: 'This song has already been uploaded.' }, 409);

  let cover: { bytes: Uint8Array; mime: string; ext: string } | null = null;
  const cf = form.get('cover');
  if (cf && typeof cf !== 'string' && (cf as File).size > 0) {
    if ((cf as File).size > MAX_COVER) return c.json({ error: 'Cover art must be under 2 MB' }, 413);
    const cb = new Uint8Array(await (cf as File).arrayBuffer()); const ck = sniff(cb);
    if (!ck || ck.video) return c.json({ error: 'Cover art must be a JPG, PNG or WEBP image' }, 415);
    cover = { bytes: cb, mime: ck.mime, ext: ck.ext };
  }

  const id = crypto.randomUUID(); const audioKey = `music/${id}.${kind.ext}`; const coverKey = cover ? `music/${id}-cover.${cover.ext}` : null;
  await c.env.FILES.put(audioKey, bytes, { httpMetadata: { contentType: kind.mime } });
  if (cover && coverKey) await c.env.FILES.put(coverKey, cover.bytes, { httpMetadata: { contentType: cover.mime } });
  const now = iso();
  await db.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,audio_sha256,cover_key,cover_mime,duration_sec,created_at,updated_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, me.id, meta.data.title, meta.data.artist, meta.data.genre, audioKey, kind.mime, bytes.length, sha, coverKey, cover?.mime ?? null, meta.data.duration ?? null, now, now).run();
  const albumId = String(form.get('albumId') ?? '');
  if (/^[0-9a-f-]{36}$/.test(albumId)) {            // put the new song at the end of one of the artist's own albums
    const alb = await db.prepare(`SELECT id FROM albums WHERE id=? AND owner_id=? AND status<>'removed'`).bind(albumId, me.id).first();
    const m = await db.prepare(`SELECT COALESCE(MAX(track_no),0) m, COUNT(*) n FROM tracks WHERE album_id=?`).bind(albumId).first<{ m: number; n: number }>();
    if (alb && (m?.n ?? 0) < 40) await db.prepare(`UPDATE tracks SET album_id=?, track_no=? WHERE id=?`).bind(albumId, (m?.m ?? 0) + 1, id).run();
  }
  return c.json({ id }, 201);
});

// ── stream (supports Range so seeking and iPhone playback work) ──
musicRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')!;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const r = await c.env.DB.prepare(`${SELECT} WHERE t.id=? AND t.status='live'`).bind(id).first();
  return r ? c.json({ track: view(r) }) : c.json({ error: 'Not found' }, 404);
});

musicRoutes.get('/:id/audio', async (c) => {
  const id = c.req.param('id')!;
  if (!c.env.FILES || !isId(id)) return c.json({ error: 'Not found' }, 404);
  const t = await c.env.DB.prepare(`SELECT audio_key, audio_mime, audio_bytes, status FROM tracks WHERE id=?`).bind(id).first<any>();
  if (!t || t.status !== 'live') return c.json({ error: 'Not found' }, 404);
  const size: number = t.audio_bytes; const head = {
    'Content-Type': t.audio_mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff',
  };
  const range = c.req.header('Range'); const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (m && (m[1] !== '' || m[2] !== '')) {
    let start: number, end: number;
    if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
    else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const obj = await c.env.FILES.get(t.audio_key, { range: { offset: start, length: end - start + 1 } });
    if (!obj) return c.json({ error: 'Not found' }, 404);
    return new Response(obj.body, { status: 206, headers: { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  const obj = await c.env.FILES.get(t.audio_key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  return new Response(obj.body, { status: 200, headers: { ...head, 'Content-Length': String(size) } });
});

musicRoutes.get('/:id/cover', async (c) => {
  const id = c.req.param('id')!;
  if (!c.env.FILES || !isId(id)) return c.json({ error: 'Not found' }, 404);
  const t = await c.env.DB.prepare(`SELECT cover_key, cover_mime, status FROM tracks WHERE id=?`).bind(id).first<any>();
  if (!t || !t.cover_key || t.status !== 'live') return c.json({ error: 'Not found' }, 404);
  const obj = await c.env.FILES.get(t.cover_key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  return new Response(obj.body, { headers: { 'Content-Type': t.cover_mime, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
});

// ── free download ──
musicRoutes.get('/:id/download', async (c) => {
  const id = c.req.param('id')!;
  if (!c.env.FILES || !isId(id)) return c.json({ error: 'Not found' }, 404);
  if (!(await rateLimit(c.env.DB, `music:dl:${await ipHash(c)}`, 60, 3600))) return c.json({ error: 'Too many downloads. Try again later.' }, 429);
  const t = await c.env.DB.prepare(`SELECT title, artist_name, audio_key, audio_mime, audio_bytes, status FROM tracks WHERE id=?`).bind(id).first<any>();
  if (!t || t.status !== 'live') return c.json({ error: 'Not found' }, 404);
  const obj = await c.env.FILES.get(t.audio_key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  await c.env.DB.prepare(`UPDATE tracks SET downloads = downloads + 1 WHERE id=?`).bind(id).run();
  const ext = t.audio_key.split('.').pop();
  const name = `${t.artist_name} - ${t.title}`.replace(/[^A-Za-z0-9 ._-]/g, '').trim().slice(0, 100) || 'song';
  return new Response(obj.body, { headers: { 'Content-Type': t.audio_mime, 'Content-Length': String(t.audio_bytes), 'Content-Disposition': `attachment; filename="${name}.${ext}"`, 'X-Content-Type-Options': 'nosniff' } });
});

// ── a counted listen: the player calls this after 30 s of real playback ──
musicRoutes.post('/:id/play', async (c) => {
  const id = c.req.param('id')!; const me = c.get('user'); const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const t = await db.prepare(`SELECT owner_id, status FROM tracks WHERE id=?`).bind(id).first<{ owner_id: string; status: string }>();
  if (!t || t.status !== 'live') return c.json({ error: 'Not found' }, 404);
  if (me?.id === t.owner_id) return c.json({ counted: false });                       // artists cannot inflate their own plays
  const ih = await ipHash(c);
  if (!(await rateLimit(db, `music:play:${id}:${me?.id ?? ih}`, 1, 1800))) return c.json({ counted: false });   // one listen per song per 30 min
  if (!(await rateLimit(db, `music:playip:${ih}`, 200, 3600))) return c.json({ counted: false });
  await db.batch([
    db.prepare(`INSERT INTO track_plays (id,track_id,user_id,ip_hash,created_at) VALUES (?,?,?,?,?)`).bind(crypto.randomUUID(), id, me?.id ?? null, ih, iso()),
    db.prepare(`UPDATE tracks SET plays = plays + 1 WHERE id=?`).bind(id),
  ]);
  return c.json({ counted: true });
});

// ── reports & removal ──
musicRoutes.post('/:id/report', requireAuth, async (c) => {
  const id = c.req.param('id')!; const me = c.get('user')!; const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  if (!(await rateLimit(db, `music:rep:${me.id}`, 20, 86400))) return c.json({ error: 'Too many reports today' }, 429);
  const body = z.object({ reason: z.string().trim().max(200).optional() }).safeParse(await c.req.json().catch(() => ({})));
  await db.prepare(`INSERT OR IGNORE INTO track_reports (track_id,user_id,reason,created_at) VALUES (?,?,?,?)`).bind(id, me.id, body.success ? body.data.reason ?? null : null, iso()).run();
  await db.prepare(`UPDATE tracks SET report_count=(SELECT COUNT(*) FROM track_reports WHERE track_id=?1),
                      status=CASE WHEN status='live' AND (SELECT COUNT(*) FROM track_reports WHERE track_id=?1) >= ?2 THEN 'hidden' ELSE status END, updated_at=?3 WHERE id=?1`)
    .bind(id, AUTO_HIDE_REPORTS, iso()).run();
  return c.json({ ok: true });
});

async function removeTrack(env: Env, id: string) {
  const t = await env.DB.prepare(`SELECT audio_key, cover_key FROM tracks WHERE id=?`).bind(id).first<{ audio_key: string; cover_key: string | null }>();
  await env.DB.prepare(`UPDATE tracks SET status='removed', updated_at=? WHERE id=?`).bind(iso(), id).run();
  if (t && env.FILES) { await env.FILES.delete(t.audio_key).catch(() => {}); if (t.cover_key) await env.FILES.delete(t.cover_key).catch(() => {}); }
}

musicRoutes.delete('/:id', requireAuth, async (c) => {
  const id = c.req.param('id')!; const me = c.get('user')!;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const t = await c.env.DB.prepare(`SELECT owner_id FROM tracks WHERE id=?`).bind(id).first<{ owner_id: string }>();
  if (!t || (t.owner_id !== me.id && me.role !== 'admin')) return c.json({ error: 'Not found' }, 404);
  await removeTrack(c.env, id);
  return c.json({ ok: true });
});

// ── admin moderation ──
adminMusicRoutes.use('*', requireAuth, requireAdmin);
adminMusicRoutes.get('/music', async (c) => {
  const status = ['live', 'hidden', 'removed'].includes(c.req.query('status') ?? '') ? c.req.query('status')! : 'hidden';
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE t.status=? ORDER BY t.report_count DESC, t.created_at DESC LIMIT 50`).bind(status).all();
  return c.json({ tracks: results.map((r: any) => ({ ...view(r), status: r.status, reports: r.report_count })) });
});
adminMusicRoutes.post('/music/:id/status', async (c) => {
  const id = c.req.param('id')!;
  const b = z.object({ status: z.enum(['live', 'hidden', 'removed']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  if (b.data.status === 'removed') await removeTrack(c.env, id);
  else await c.env.DB.prepare(`UPDATE tracks SET status=?1, report_count=CASE WHEN ?1='live' THEN 0 ELSE report_count END, updated_at=?2 WHERE id=?3 AND status<>'removed'`).bind(b.data.status, iso(), id).run();
  if (b.data.status === 'live') await c.env.DB.prepare(`DELETE FROM track_reports WHERE track_id=?`).bind(id).run();
  return c.json({ ok: true });
});

adminMusicRoutes.get('/artists', async (c) => {
  const st = c.req.query('status') ?? ''; const status = ['pending', 'approved', 'rejected'].includes(st) ? st : 'pending';
  const { results } = await c.env.DB.prepare(`SELECT id, username, full_name, email, artist_name, artist_bio, artist_link, artist_applied_at FROM users WHERE artist_status=? ORDER BY artist_applied_at DESC LIMIT 50`).bind(status).all<any>();
  return c.json({ artists: results.map((u) => ({ id: u.id, username: u.username, fullName: u.full_name, email: u.email, name: u.artist_name, bio: u.artist_bio, link: u.artist_link, appliedAt: u.artist_applied_at })) });
});
adminMusicRoutes.post('/artists/:id', async (c) => {
  const id = c.req.param('id')!;
  const b = z.object({ action: z.enum(['approve', 'reject']), note: z.string().trim().max(200).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  const to = b.data.action === 'approve' ? 'approved' : 'rejected';
  const r = await c.env.DB.prepare(`UPDATE users SET artist_status=?2, updated_at=?3 WHERE id=?1 AND artist_status IS NOT NULL`).bind(id, to, iso()).run();
  if (r.meta.changes !== 1) return c.json({ error: 'No application found' }, 404);
  await notify(c.env.DB, id, 'artist_update', to === 'approved' ? 'You are now an artist' : 'Artist application not approved',
    to === 'approved' ? 'Your artist application was approved. You can now upload music and receive gifts.' : `Your artist application was not approved.${b.data.note ? ' ' + b.data.note : ''}`);
  return c.json({ ok: true });
});
