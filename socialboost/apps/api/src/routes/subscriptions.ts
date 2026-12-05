import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { PaymentError, initiateSubscription, maskPhone } from '../payments/service';
import { getEntitlements } from '../lib/entitlements';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const subscriptionRoutes = new Hono<Ctx>();

// Public: plans with admin-set prices and the limits the app actually enforces.
subscriptionRoutes.get('/plans', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id,name,tier,price_ugx,interval,features,limits FROM subscription_plans WHERE is_active=1 ORDER BY price_ugx`).all<any>();
  return c.json({ plans: results.map((p) => ({ id: p.id, name: p.name, tier: p.tier, priceUgx: p.price_ugx, interval: p.interval, features: JSON.parse(p.features), limits: JSON.parse(p.limits) })) });
});

subscriptionRoutes.get('/subscriptions/me', requireAuth, async (c) => {
  const id = c.get('user')!.id;
  const ent = await getEntitlements(c.env.DB, id);
  const { results } = await c.env.DB.prepare(
    `SELECT s.status, s.current_period_start, s.current_period_end, sp.name FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id WHERE s.user_id=? ORDER BY s.created_at DESC LIMIT 10`,
  ).bind(id).all<any>();
  return c.json({ current: { plan: ent.name, tier: ent.tier, planId: ent.planId, expiresAt: ent.expiresAt, limits: ent.limits },
    history: results.map((r) => ({ plan: r.name, status: r.status, from: r.current_period_start, to: r.current_period_end })) });
});

const body = z.object({ planId: z.string().min(1).max(64), phoneNumber: z.string().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']) });
subscriptionRoutes.post('/subscriptions/subscribe', requireAuth, requireVerified, async (c) => {
  const p = body.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid request' }, 400);
  try {
    const pay = await initiateSubscription(c.env, { userId: c.get('user')!.id, planId: p.data.planId, phone: p.data.phoneNumber, network: p.data.network, idempotencyKey: c.req.header('Idempotency-Key')?.slice(0, 64) });
    // Same contract as coin purchases: the plan is activated only after LivePay verification, never from this response.
    return c.json({ payment: { id: pay.id, receiptRef: pay.reference, package: pay.package_name, kind: pay.kind, amountUgx: pay.amount_ugx, coins: 0, phone: maskPhone(pay.phone), status: pay.status, createdAt: pay.created_at },
      message: 'Approve the prompt on your phone to activate your plan.' }, 202);
  } catch (e) {
    if (e instanceof PaymentError) return c.json({ error: e.message }, e.status as 400);
    throw e;
  }
});
