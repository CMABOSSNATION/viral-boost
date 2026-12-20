import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAdmin, requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { safePage } from '../lib/security';
import { audit } from '../lib/audit';
import { adminCardList, cancelCard, cardConfig, cardStats, cardView, refreshCard, reverseCard, startCardCheckout, type CardRow } from './service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const cardRoutes = new Hono<Ctx>();
const UUID = /^[0-9a-f-]{36}$/;

// What can be bought: the USD packages and what each adds to the wallet. Public so the page can show it. Nothing else about the setup is revealed.
cardRoutes.get('/config', async (c) => {
  const cfg = await cardConfig(c.env.DB);
  return c.json({ enabled: cfg.enabled, packages: cfg.enabled ? cfg.packages : [], firstMaxUsd: cfg.firstMaxUsd, dailyMaxUsd: cfg.dailyMaxUsd, lockWithdrawals: cfg.lockWithdrawals }, 200, { 'Cache-Control': 'no-store' });
});

cardRoutes.use('*', requireAuth, requireVerified);

cardRoutes.post('/checkout', async (c) => {
  const me = c.get('user')!;
  if (!(await rateLimit(c.env.DB, `cardco:${me.id}`, 10, 3600))) return c.json({ error: 'Too many attempts. Please try again in a while.' }, 429);
  const b = z.object({ usd: z.number().int().min(1).max(1000) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Choose an amount.' }, 400);
  const r = await startCardCheckout(c.env, me.id, b.data.usd, await ipHash(c));
  return r.ok ? c.json({ payment: cardView(r.payment), checkoutUrl: r.checkoutUrl }, 201) : c.json({ error: r.message }, r.status as 400);
});
cardRoutes.get('/', async (c) => { const { results } = await c.env.DB.prepare(`SELECT * FROM card_payments WHERE user_id=? ORDER BY created_at DESC LIMIT 20`).bind(c.get('user')!.id).all<CardRow>(); return c.json({ payments: results.map(cardView) }); });
cardRoutes.get('/:id', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return c.json({ error: 'Payment not found' }, 404);
  const own = await c.env.DB.prepare(`SELECT 1 FROM card_payments WHERE id=? AND user_id=?`).bind(id, c.get('user')!.id).first(); if (!own) return c.json({ error: 'Payment not found' }, 404);
  const p = await refreshCard(c.env, id); return p ? c.json({ payment: cardView(p) }) : c.json({ error: 'Payment not found' }, 404);
});
cardRoutes.post('/:id/cancel', async (c) => { const id = c.req.param('id') ?? ''; return UUID.test(id) && (await cancelCard(c.env.DB, c.get('user')!.id, id)) ? c.json({ ok: true }) : c.json({ error: 'Payment not found' }, 404); });

// ───────── administration (mounted at /api/admin/cards) ─────────
export const adminCardRoutes = new Hono<Ctx>();
adminCardRoutes.use('*', requireAuth, requireAdmin);
adminCardRoutes.get('/stats', async (c) => { const cfg = await cardConfig(c.env.DB); return c.json({ ...(await cardStats(c.env.DB)), enabled: cfg.enabled, switchedOn: cfg.path !== '' , rate: cfg.rate }); });
adminCardRoutes.get('/payments', async (c) => c.json(await adminCardList(c.env.DB, { status: c.req.query('status'), page: safePage(c.req.query('page'), 500) })));
/** Ask the provider again about one payment (for example one stuck in review or a late payment). */
adminCardRoutes.post('/payments/:id/check', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return c.json({ error: 'Payment not found' }, 404);
  const p = await refreshCard(c.env, id); if (!p) return c.json({ error: 'Payment not found' }, 404);
  await audit(c.env.DB, (c.get('user') as SessionUser).id, 'card.check', 'card_payment', id, { status: p.status });
  return c.json({ status: p.status, credited: !!p.credited_at });
});
/** A bank disputed or refunded this payment: take the credit back as far as the wallet still holds it. The reply says how much could not be recovered. */
adminCardRoutes.post('/payments/:id/reverse', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return c.json({ error: 'Payment not found' }, 404);
  const b = z.object({ note: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Give a short reason (3 to 200 characters)' }, 400);
  const r = await reverseCard(c.env.DB, id, b.data.note);
  if ('error' in r) return c.json({ error: r.error === 'missing' ? 'Payment not found' : r.error === 'not_credited' ? 'This payment was never credited' : 'Everything was already taken back' }, r.error === 'missing' ? 404 : 409);
  await audit(c.env.DB, (c.get('user') as SessionUser).id, 'card.reverse', 'card_payment', id, { note: b.data.note, reversedUgx: r.reversedUgx, shortfallUgx: r.shortfallUgx });
  return c.json(r);
});
