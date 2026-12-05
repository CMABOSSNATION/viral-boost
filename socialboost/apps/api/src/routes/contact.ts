import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { sendEmail } from '../lib/email';
import { verifyTurnstile } from '../lib/turnstile';
import { audit } from '../lib/audit';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const contactRoutes = new Hono<Ctx>();

const schema = z.object({
  name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email().max(254),
  topic: z.enum(['general', 'support', 'business', 'partnership', 'press', 'privacy']),
  message: z.string().trim().min(10).max(2000),
  website: z.string().max(200).optional(),                 // honeypot: real people never see or fill this field
  turnstileToken: z.string().optional(),
});

contactRoutes.post('/contact', async (c) => {
  const p = schema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? 'Please check the form' }, 400);
  const d = p.data; const ih = await ipHash(c);
  if (d.website) return c.json({ ok: true });                // bot: pretend success, store nothing
  if (!(await rateLimit(c.env.DB, `contact:ip:${ih}`, 5, 3600)) || !(await rateLimit(c.env.DB, `contact:em:${d.email}`, 3, 86400)))
    return c.json({ error: 'Too many messages. Please try again later.' }, 429);
  if (!(await verifyTurnstile(c.env, d.turnstileToken, c.req.header('CF-Connecting-IP')))) return c.json({ error: 'Please complete the security check' }, 400);

  const id = crypto.randomUUID();
  await c.env.DB.prepare(`INSERT INTO contact_messages (id,name,email,topic,message,ip_hash,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(id, d.name, d.email, d.topic, d.message, ih, new Date().toISOString()).run();
  if (c.env.SUPPORT_EMAIL) c.executionCtx.waitUntil(sendEmail(c.env, { to: c.env.SUPPORT_EMAIL, subject: `[VIRAL BOOST ${d.topic}] from ${d.name}`.replace(/[\r\n]/g, ' '), text: `From: ${d.name} <${d.email}>\nTopic: ${d.topic}\n\n${d.message}` }));
  return c.json({ ok: true });
});

export const adminContactRoutes = new Hono<Ctx>();
adminContactRoutes.use('*', requireAuth, requireAdmin);
adminContactRoutes.get('/contact', async (c) => {
  const status = c.req.query('status') ?? 'open';
  const { results } = await c.env.DB.prepare(`SELECT id,name,email,topic,message,status,created_at FROM contact_messages WHERE status=? ORDER BY created_at DESC LIMIT 100`).bind(status).all();
  return c.json({ messages: results });
});
adminContactRoutes.post('/contact/:id/resolve', async (c) => {
  const b = z.object({ status: z.enum(['handled', 'spam']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const actor = (c.get('user') as SessionUser).id;
  const r = await c.env.DB.prepare(`UPDATE contact_messages SET status=?, handled_by=?, handled_at=? WHERE id=? AND status='open'`).bind(b.data.status, actor, new Date().toISOString(), c.req.param('id')).run();
  if (!r.meta.changes) return c.json({ error: 'Not found or already resolved' }, 404);
  await audit(c.env.DB, actor, `contact.${b.data.status}`, 'contact_message', c.req.param('id'));
  return c.json({ ok: true });
});
