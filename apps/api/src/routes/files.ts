import { Hono } from 'hono';
import type { Env } from '../env';
import { requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const fileRoutes = new Hono<Ctx>();

const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_VIDEO = 20 * 1024 * 1024;

/** Identify the type from the bytes themselves; the client-supplied Content-Type is never trusted. */
export function sniff(b: Uint8Array): { mime: string; ext: string; video: boolean } | null {
  const at = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg', video: false };
  if (b[0] === 0x89 && at(1, 'PNG')) return { mime: 'image/png', ext: 'png', video: false };
  if (at(0, 'GIF8')) return { mime: 'image/gif', ext: 'gif', video: false };
  if (at(0, 'RIFF') && at(8, 'WEBP')) return { mime: 'image/webp', ext: 'webp', video: false };
  if (at(4, 'ftyp')) return { mime: 'video/mp4', ext: 'mp4', video: true };
  return null;
}

fileRoutes.post('/', requireAuth, requireVerified, async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Uploads are not enabled yet' }, 503);
  const me = c.get('user')!;
  if (!(await rateLimit(c.env.DB, `upload:${me.id}`, 20, 3600))) return c.json({ error: 'Too many uploads. Try again later.' }, 429);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'No file' }, 400);
  const f = file as File;
  if (f.size === 0 || f.size > MAX_VIDEO) return c.json({ error: 'File is empty or too large' }, 400);
  const bytes = new Uint8Array(await f.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return c.json({ error: 'Only JPG, PNG, WEBP, GIF or MP4 files are allowed' }, 415);
  if (!kind.video && bytes.length > MAX_IMAGE) return c.json({ error: 'Images must be under 5 MB' }, 413);

  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const id = crypto.randomUUID(); const key = `u/${me.id}/${id}.${kind.ext}`;
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: kind.mime } });
  await c.env.DB.prepare(`INSERT INTO uploaded_files (id,owner_id,r2_key,filename,mime_type,size_bytes,purpose,created_at,sha256) VALUES (?,?,?,?,?,?,?,?,?)`)
    .bind(id, me.id, key, (f.name || 'upload').slice(0, 100), kind.mime, bytes.length, 'campaign_media', new Date().toISOString(), sha).run();
  return c.json({ id, url: `/api/files/${id}` }, 201);
});

// Public read by unguessable id (campaign media is shown to everyone browsing the marketplace).
fileRoutes.get('/:id', async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Not found' }, 404);
  const id = c.req.param('id');
  if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ error: 'Not found' }, 404);
  const row = await c.env.DB.prepare(`SELECT r2_key, mime_type FROM uploaded_files WHERE id=?`).bind(id).first<{ r2_key: string; mime_type: string }>();
  if (!row) return c.json({ error: 'Not found' }, 404);
  const obj = await c.env.FILES.get(row.r2_key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  return new Response(obj.body, { headers: { 'Content-Type': row.mime_type, 'Cache-Control': 'public, max-age=86400, immutable', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } });
});
