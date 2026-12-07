import { Hono } from 'hono';
import { z } from 'zod';
import { cancelOrderForPayment } from '../market/orders';
import type { PaymentEnv } from './gateway';
import { PaymentError, initiatePurchase, refreshPayment, processWebhook, maskPhone, type PaymentRow } from './service';
// Assumed from your auth layer: sets c.get('user') = { id, role }
import { requireAuth, requireVerified, requireAdmin } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';

type Ctx = { Bindings: PaymentEnv; Variables: { user: { id: string; role: string } } };

const view = (p: PaymentRow) => ({
  id: p.id, receiptRef: p.reference, kind: p.kind, package: p.package_name, amountUgx: p.amount_ugx, coins: p.coins,
  network: p.provider_network ?? p.network, phone: maskPhone(p.phone), status: p.status,
  failureReason: p.status === 'failed' ? 'Payment was not completed' : undefined,
  createdAt: p.created_at, creditedAt: p.credited_at,
});

const purchaseSchema = z.object({
  packageId: z.string().min(1).max(64),
  phoneNumber: z.string().min(9).max(20),
  network: z.enum(['MTN', 'AIRTEL']),
});

// ── user: /api/payments ──
export const paymentRoutes = new Hono<Ctx>();
paymentRoutes.use('*', requireAuth, requireVerified);

paymentRoutes.post('/purchase', async (c) => {
  const parsed = purchaseSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
  try {
    const p = await initiatePurchase(c.env, {
      userId: c.get('user').id, packageId: parsed.data.packageId, phone: parsed.data.phoneNumber,
      network: parsed.data.network, idempotencyKey: c.req.header('Idempotency-Key')?.slice(0, 64),
    });
    // Status here is ALWAYS pending at best. The UI must poll GET /:id; coins arrive only after verification.
    return c.json({ payment: view(p), message: 'Approve the prompt on your phone to complete payment.' }, 202);
  } catch (e) {
    if (e instanceof PaymentError) return c.json({ error: e.message }, e.status as 400);
    throw e;
  }
});

paymentRoutes.get('/', async (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 20), 50);
  const before = c.req.query('before');   // created_at cursor
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM payments WHERE user_id=?1 AND (?2 IS NULL OR created_at < ?2) ORDER BY created_at DESC LIMIT ?3`,
  ).bind(c.get('user').id, before ?? null, limit).all<PaymentRow>();
  return c.json({ payments: results.map(view), nextCursor: results.length === limit ? results[limit - 1].created_at : null });
});

/** The member cancelled on our side. This stops us waiting for it; if a prompt is still on their phone they can simply ignore or cancel it there. */
paymentRoutes.post('/:id/cancel', async (c) => {
  const id = c.req.param('id')!;
  const r = await c.env.DB.prepare(`UPDATE payments SET status='cancelled', failure_reason='cancelled by member', updated_at=? WHERE id=? AND user_id=? AND status='pending'`)
    .bind(new Date().toISOString(), id, c.get('user').id).run();
  if (r.meta.changes === 1) await cancelOrderForPayment(c.env.DB, id);
  return c.json({ ok: true });
});

paymentRoutes.get('/:id', async (c) => {
  const own = await c.env.DB.prepare(`SELECT * FROM payments WHERE id=? AND user_id=?`)
    .bind(c.req.param('id'), c.get('user').id).first<PaymentRow>();
  if (!own) return c.json({ error: 'Not found' }, 404);
  // Poll fallback: if still pending and not checked in the last 10s, ask LivePay.
  const stale = !own.last_checked_at || Date.now() - Date.parse(own.last_checked_at) > 10_000;
  // LivePay allows only 50 status lookups per 15 minutes for the whole site: viewers share a budget so nobody can use it all up by polling.
  const allowed = own.status === 'pending' && stale && (await rateLimit(c.env.DB, 'lp:status:viewers', 20, 900));
  const p = allowed ? (await refreshPayment(c.env, own.id)) ?? own : own;
  return c.json({ payment: view(p) });
});

// ── public webhook: mount at /api/webhooks/livepay (NO auth middleware) ──
export const webhookRoutes = new Hono<Ctx>();
webhookRoutes.post('/livepay', async (c) => {
  const raw = await c.req.text();           // raw body, parsed only after verification
  if (raw.length > 64_000) return c.json({ error: 'too large' }, 413);
  const r = await processWebhook(c.env, raw, c.req.raw.headers);
  return c.json(r.body, r.status as 200);
});

// ── admin: /api/admin/payments ──
export const adminPaymentRoutes = new Hono<Ctx>();
adminPaymentRoutes.use('*', requireAuth, requireAdmin);

adminPaymentRoutes.get('/', async (c) => {
  const status = c.req.query('status') ?? null;
  const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim();
  const review = c.req.query('needsReview') === '1' ? 1 : null;
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 100);
  const offset = Math.max(Number(c.req.query('offset') ?? 0), 0);
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM payments
     WHERE (?1 IS NULL OR status=?1) AND (?2 IS NULL OR needs_review=?2)
       AND (?3='' OR reference LIKE ?3||'%' OR phone LIKE '%'||?3 OR user_id=?3 OR provider_ref=?3)
     ORDER BY created_at DESC LIMIT ?4 OFFSET ?5`,
  ).bind(status, review, q, limit, offset).all<PaymentRow>();
  return c.json({ payments: results });   // admin sees full rows incl. phone
});

adminPaymentRoutes.get('/:id', async (c) => {
  const p = await c.env.DB.prepare(`SELECT * FROM payments WHERE id=?`).bind(c.req.param('id')).first<PaymentRow>();
  if (!p) return c.json({ error: 'Not found' }, 404);
  const { results: events } = await c.env.DB.prepare(
    `SELECT id, outcome, provider_status, timestamp, received_at FROM payment_webhook_events WHERE reference=? ORDER BY received_at`,
  ).bind(p.reference).all();
  return c.json({ payment: p, webhookEvents: events });
});

// Re-verify with LivePay and (if verified successful) credit. Idempotent.
adminPaymentRoutes.post('/:id/reconcile', async (c) => {
  const p = await refreshPayment(c.env, c.req.param('id'));
  if (!p) return c.json({ error: 'Not found' }, 404);
  await c.env.DB.prepare(
    `INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`,
  ).bind(crypto.randomUUID(), c.get('user').id, 'payment.reconcile', 'payment', p.id,
         JSON.stringify({ status: p.status, credited: !!p.ledger_tx_id }), new Date().toISOString()).run();
  return c.json({ payment: p });
});
