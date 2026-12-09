import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { safePage } from '../lib/security';
import { CastingError, KINDS, KIND_LABEL, apply, closePost, createPost, getPublicPost, listPosts, minePosts, moderate, postView, report, type PostRow } from './service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const castingRoutes = new Hono<Ctx>();
export const adminCastingRoutes = new Hono<Ctx>();
const UUID = /^[0-9a-f-]{36}$/;
const fail = (c: any, e: unknown) => { if (e instanceof CastingError) return c.json({ error: e.message }, e.status as 400); throw e; };

castingRoutes.get('/meta', (c) => c.json({ kinds: KINDS.map((k) => ({ id: k, label: KIND_LABEL[k] })) }));

castingRoutes.get('/', async (c) => c.json(await listPosts(c.env.DB, { kind: c.req.query('kind'), q: c.req.query('q'), location: c.req.query('location'), page: safePage(c.req.query('page')) })));

castingRoutes.get('/mine', requireAuth, async (c) => c.json({ posts: await minePosts(c.env.DB, c.get('user')!.id) }));

castingRoutes.post('/', requireAuth, requireVerified, async (c) => {
  const b = z.object({ kind: z.string().max(20), title: z.string().max(200), description: z.string().max(3000), location: z.string().max(200), payType: z.string().max(20), payUgx: z.number().int().nullable().optional(), deadline: z.string().max(10).nullable().optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Check the details' }, 400);
  try { const p = await createPost(c.env.DB, c.get('user')!.id, b.data); return c.json({ post: postView(p), live: p.status === 'live' }, 201); } catch (e) { return fail(c, e); }
});

castingRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const p = await getPublicPost(c.env.DB, id, c.get('user')?.id ?? null);
  return p ? c.json(p) : c.json({ error: 'Not found' }, 404);
});

castingRoutes.post('/:id/apply', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const b = z.object({ message: z.string().max(2000), phone: z.string().max(30) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Check your application' }, 400);
  try { await apply(c.env.DB, id, c.get('user')!.id, b.data); return c.json({ ok: true }, 201); } catch (e) { return fail(c, e); }
});

castingRoutes.post('/:id/close', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  try { await closePost(c.env.DB, id, c.get('user')!.id); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

castingRoutes.post('/:id/report', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const b = z.object({ reason: z.string().max(300).optional() }).safeParse(await c.req.json().catch(() => ({})));
  try { await report(c.env.DB, id, c.get('user')!.id, b.success ? b.data.reason : ''); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

// ── admin ──
adminCastingRoutes.use('*', requireAuth, requireAdmin);
adminCastingRoutes.get('/', async (c) => {
  const status = ['pending', 'live', 'hidden', 'rejected'].includes(c.req.query('status') ?? '') ? c.req.query('status')! : 'pending';
  const { results } = await c.env.DB.prepare(`SELECT p.*, u.username AS poster, u.artist_name FROM casting_posts p JOIN users u ON u.id=p.user_id WHERE p.status=? ORDER BY p.created_at DESC LIMIT 100`).bind(status).all<PostRow & { poster: string; artist_name: string | null }>();
  return c.json({ posts: results.map((p) => ({ ...postView(p), reports: p.report_count })) });
});
adminCastingRoutes.post('/:id/status', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const b = z.object({ status: z.enum(['live', 'rejected', 'hidden']), reason: z.string().max(200).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  try {
    await moderate(c.env.DB, id, b.data.status, b.data.reason);
    await c.env.DB.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), c.get('user')!.id, `casting.${b.data.status}`, 'casting_post', id, JSON.stringify({ reason: b.data.reason ?? null }), new Date().toISOString()).run();
    return c.json({ ok: true });
  } catch (e) { return fail(c, e); }
});
