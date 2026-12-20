import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { safePage } from '../lib/security';
import { GigError } from './service';
import { createReview, createService, getService, listServices, moderateService, myServices, orderPackage, providerProfile, removeReview, replyToReview, reportService, setServiceStatus, updateService } from './services';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const serviceRoutes = new Hono<Ctx>();
export const providerRoutes = new Hono<Ctx>();
export const reviewRoutes = new Hono<Ctx>();
export const adminServiceRoutes = new Hono<Ctx>();
const UUID = /^[0-9a-f-]{36}$/;
const fail = (c: any, e: unknown) => { if (e instanceof GigError) return c.json({ error: e.message }, e.status as 400); throw e; };
const nf = (c: any) => c.json({ error: 'Not found' }, 404);
const pkg = z.object({ name: z.string().max(60), description: z.string().max(600), priceUgx: z.number().int(), deliveryDays: z.number().int() });
const svc = z.object({ category: z.string().max(30), title: z.string().max(300), description: z.string().max(4000), location: z.string().max(200), phone: z.string().max(30), packages: z.array(pkg).min(1).max(3) });

serviceRoutes.get('/', async (c) => c.json(await listServices(c.env.DB, { category: c.req.query('category'), q: c.req.query('q'), location: c.req.query('location'), page: safePage(c.req.query('page')) })));
serviceRoutes.get('/mine', requireAuth, async (c) => c.json({ services: await myServices(c.env.DB, c.get('user')!.id) }));
serviceRoutes.post('/', requireAuth, requireVerified, async (c) => {
  const b = svc.safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Check the details' }, 400);
  try { return c.json({ id: await createService(c.env.DB, c.get('user')!.id, b.data) }, 201); } catch (e) { return fail(c, e); }
});
serviceRoutes.get('/:id', async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c); const s = await getService(c.env.DB, id, c.get('user')?.id ?? null); return s ? c.json(s) : nf(c); });
serviceRoutes.put('/:id', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = svc.safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Check the details' }, 400);
  try { await updateService(c.env.DB, id, c.get('user')!.id, b.data); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
serviceRoutes.post('/:id/status', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = z.object({ status: z.enum(['active', 'paused', 'removed']) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Invalid' }, 400);
  try { await setServiceStatus(c.env.DB, id, c.get('user')!.id, b.data.status); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
serviceRoutes.post('/:id/order', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = z.object({ position: z.number().int().min(1).max(3), note: z.string().max(600).optional() }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Choose a package' }, 400);
  try { return c.json(await orderPackage(c.env.DB, id, b.data.position, c.get('user')!.id, b.data.note), 201); } catch (e) { return fail(c, e); }
});
serviceRoutes.post('/:id/report', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = z.object({ reason: z.string().max(300).optional() }).safeParse(await c.req.json().catch(() => ({})));
  try { await reportService(c.env.DB, id, c.get('user')!.id, b.success ? b.data.reason : ''); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

providerRoutes.get('/:username', async (c) => { const p = await providerProfile(c.env.DB, c.req.param('username')!); return p ? c.json(p) : nf(c); });

reviewRoutes.post('/', requireAuth, requireVerified, async (c) => {
  const b = z.object({ orderId: z.string().regex(UUID), rating: z.number().int(), comment: z.string().max(600).optional() }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Choose 1 to 5 stars' }, 400);
  try { await createReview(c.env.DB, b.data.orderId, c.get('user')!.id, b.data); return c.json({ ok: true }, 201); } catch (e) { return fail(c, e); }
});
reviewRoutes.post('/:id/reply', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = z.object({ text: z.string().max(600) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Write your reply' }, 400);
  try { await replyToReview(c.env.DB, id, c.get('user')!.id, b.data.text); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

adminServiceRoutes.use('*', requireAuth, requireAdmin);
adminServiceRoutes.get('/', async (c) => {
  const status = ['hidden', 'active', 'removed'].includes(c.req.query('status') ?? '') ? c.req.query('status')! : 'hidden';
  const { results } = await c.env.DB.prepare(`SELECT s.id, s.title, s.description, s.location, s.report_count, s.created_at, u.username AS provider FROM services s JOIN users u ON u.id=s.user_id WHERE s.status=? ORDER BY s.report_count DESC, s.created_at DESC LIMIT 100`).bind(status).all();
  return c.json({ services: results });
});
adminServiceRoutes.post('/:id/status', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  const b = z.object({ status: z.enum(['active', 'hidden', 'removed']) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Invalid' }, 400);
  try { await moderateService(c.env.DB, id, b.data.status); await audit(c, `service.${b.data.status}`, 'service', id); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
adminServiceRoutes.post('/reviews/:id/remove', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return nf(c);
  try { await removeReview(c.env.DB, id); await audit(c, 'review.remove', 'review', id); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
async function audit(c: any, action: string, type: string, id: string) {
  await c.env.DB.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), c.get('user')!.id, action, type, id, '{}', new Date().toISOString()).run();
}
