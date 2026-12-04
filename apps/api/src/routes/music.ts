import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { sniff } from './files';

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

const view = (r: any) => ({
  id: r.id, title: r.title, artist: r.artist_name, genre: r.genre, duration: r.duration_sec ?? null,
  plays: r.plays, downloads: r.downloads, createdAt: r.created_at, owner: r.owner_username ?? null,
  cover: r.cover_key ? `/api/music/${r.id}/cover` : null, audio: `/api/music/${r.id}/audio`,
});
const SELECT = `SELECT t.*, u.username AS owner_username FROM tracks t JOIN users u ON u.id = t.owner_id`;
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

// ── browse ──
musicRoutes.get('/genres', (c) => c.json({ genres: GENRES }));

/** Home: this week's chart, new releases, most downloaded, genres, and a "picked for you" row from what this member has played. */
musicRoutes.get('/home', async (c) => {
  const db = c.env.DB; const me = c.get('user');
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [trending, newest, topDl, genres] = await Promise.all([
    db.prepare(`SELECT t.*, u.username AS owner_username, COUNT(p.id) AS wk FROM tracks t JOIN users u ON u.id=t.owner_id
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
  return c.json({ trending: trending.results.map(view), newest: newest.results.map(view), topDownloads: topDl.results.map(view), genres: genres.results, forYou });
});

musicRoutes.get('/', async (c) => {
  const genre = c.req.query('genre'); const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().slice(0, 60);
  const page = Math.max(0, Number(c.req.query('page') ?? 0) || 0);
  const where: string[] = [`t.status='live'`]; const args: unknown[] = [];
  if (genre && (GENRES as readonly string[]).includes(genre)) { where.push(`t.genre=?${args.length + 1}`); args.push(genre); }
  if (q) { where.push(`(t.title LIKE ?${args.length + 1} OR t.artist_name LIKE ?${args.length + 1})`); args.push(`%${q}%`); }
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY t.plays DESC, t.created_at DESC LIMIT 30 OFFSET ${page * 30}`).bind(...args).all();
  return c.json({ tracks: results.map(view), hasMore: results.length === 30 });
});

musicRoutes.get('/mine', requireAuth, async (c) => {
  const me = c.get('user')!;
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE t.owner_id=? AND t.status<>'removed' ORDER BY t.created_at DESC`).bind(me.id).all();
  return c.json({ tracks: results.map((r: any) => ({ ...view(r), status: r.status, reports: r.report_count })) });
});

// ── upload ──
musicRoutes.post('/', requireAuth, requireVerified, async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Music uploads are not enabled yet' }, 503);
  const me = c.get('user')!; const db = c.env.DB;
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
  return c.json({ id }, 201);
});

// ── stream (supports Range so seeking and iPhone playback work) ──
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
