import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { isOptedOut, sendDigestNow, setOptOut, verifyUnsub } from './tasks';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const reminderRoutes = new Hono<Ctx>();
export const adminReminderRoutes = new Hono<Ctx>();

reminderRoutes.get('/me', requireAuth, async (c) => c.json({ enabled: !(await isOptedOut(c.env.DB, c.get('user')!.id)) }));
reminderRoutes.post('/me', requireAuth, async (c) => {
  const b = z.object({ enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  await setOptOut(c.env.DB, c.get('user')!.id, !b.data.enabled);
  return c.json({ enabled: b.data.enabled });
});

/** Works for the link in the email (the page asks to confirm, then posts here) and for the mail app's own one-click "Unsubscribe" button (which posts to the URL in the List-Unsubscribe header). */
reminderRoutes.post('/unsubscribe', async (c) => {
  if (!(await rateLimit(c.env.DB, `unsub:${await ipHash(c)}`, 30, 900))) return c.json({ error: 'Too many requests' }, 429);
  const body = await c.req.json().catch(() => null) as { u?: string; t?: string } | null;
  const u = String(body?.u ?? c.req.query('u') ?? ''); const t = String(body?.t ?? c.req.query('t') ?? '');
  if (!(await verifyUnsub(c.env, u, t))) return c.json({ error: 'This link is not valid.' }, 400);
  await setOptOut(c.env.DB, u, true);
  return c.json({ ok: true });
});

adminReminderRoutes.use('*', requireAuth, requireAdmin);
/** Send yourself the reminder email right now, to see exactly what members get. */
adminReminderRoutes.post('/test', async (c) => {
  const r = await sendDigestNow(c.env, c.get('user')!.id);
  return c.json(r ?? { sent: false, tasks: 0 });
});
