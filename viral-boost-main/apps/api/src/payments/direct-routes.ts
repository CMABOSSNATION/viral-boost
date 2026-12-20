import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { verifyTurnstile } from '../lib/turnstile';
import { marketSettings } from '../lib/money';
import {
  DirectPayError, GIFT_MAX_GUEST, GIFT_MAX_MEMBER, GIFT_MIN, canSeeDirect, directView, planBoost, planCampaign, planGift, planReceipt, refreshDirect, refreshForViewer, startDirect,
  type DirectRow,
} from './direct';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const directPayRoutes = new Hono<Ctx>();
export const adminDirectPayRoutes = new Hono<Ctx>();

const UUID = /^[0-9a-f-]{36}$/;
const pay = { phoneNumber: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']) };
const giftSchema = z.object({
  trackId: z.string().regex(UUID), amount: z.number().int().min(GIFT_MIN).max(GIFT_MAX_MEMBER),
  message: z.string().max(300).optional(), name: z.string().max(60).optional(), turnstileToken: z.string().max(2048).optional(), ...pay,
});
const campaignSchema = z.object({ campaignId: z.string().regex(UUID), ...pay });
const boostSchema = z.object({ listingId: z.string().regex(UUID), ...pay });
const receiptSchema = z.object({ orderId: z.string().regex(UUID), ...pay });

const idemKey = (v: string | undefined) => (v && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined);
const fail = (c: any, e: unknown) => {
  if (e instanceof DirectPayError) return c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status as 400);
  throw e;
};
const started = (c: any, r: { payment: DirectRow; guestToken?: string }) =>
  c.json({ payment: directView(r.payment), ...(r.guestToken ? { guestToken: r.guestToken } : {}), message: 'Approve the prompt on your phone to complete the payment.' }, 202);

// ── public: what the gift form needs to know ──
directPayRoutes.get('/config', async (c) => {
  const me = c.get('user');
  const s = await marketSettings(c.env.DB);
  return c.json({ turnstile: !!c.env.TURNSTILE_SECRET && !me?.emailVerified, giftMin: GIFT_MIN, giftMax: me?.emailVerified ? GIFT_MAX_MEMBER : GIFT_MAX_GUEST, commissionPercent: s.giftCommissionPercent, boostUgx: s.boostUgx });
});

// ── gift an artist straight from mobile money. No account needed. ──
directPayRoutes.post('/gift', async (c) => {
  const p = giftSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? 'Check the gift details' }, 400);
  const me = c.get('user'); const member = me?.emailVerified ? me : null;           // a signed-in but unverified account is treated like a guest
  if (!member && !(await verifyTurnstile(c.env, p.data.turnstileToken, c.req.header('CF-Connecting-IP')))) return c.json({ error: 'Please complete the security check' }, 400);
  try {
    const plan = await planGift(c.env.DB, { trackId: p.data.trackId, amount: p.data.amount, message: p.data.message, name: p.data.name, userId: member?.id ?? null });
    return started(c, await startDirect(c.env, { userId: member?.id ?? null, ipHash: await ipHash(c), phone: p.data.phoneNumber, network: p.data.network, idempotencyKey: idemKey(c.req.header('Idempotency-Key')) }, plan));
  } catch (e) { return fail(c, e); }
});

// ── members: pay for a campaign's budget, or an item boost, straight from mobile money ──
directPayRoutes.post('/campaign', requireAuth, requireVerified, async (c) => {
  const p = campaignSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid request' }, 400);
  const me = c.get('user')!;
  try {
    const plan = await planCampaign(c.env.DB, { campaignId: p.data.campaignId, userId: me.id });
    return started(c, await startDirect(c.env, { userId: me.id, ipHash: await ipHash(c), phone: p.data.phoneNumber, network: p.data.network, idempotencyKey: idemKey(c.req.header('Idempotency-Key')) }, plan));
  } catch (e) { return fail(c, e); }
});

directPayRoutes.post('/boost', requireAuth, requireVerified, async (c) => {
  const p = boostSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid request' }, 400);
  const me = c.get('user')!;
  try {
    const plan = await planBoost(c.env.DB, { listingId: p.data.listingId, userId: me.id });
    return started(c, await startDirect(c.env, { userId: me.id, ipHash: await ipHash(c), phone: p.data.phoneNumber, network: p.data.network, idempotencyKey: idemKey(c.req.header('Idempotency-Key')) }, plan));
  } catch (e) { return fail(c, e); }
});

// ── members: pay for one receipt straight from mobile money ──
directPayRoutes.post('/receipt', requireAuth, requireVerified, async (c) => {
  const p = receiptSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid request' }, 400);
  const me = c.get('user')!;
  try {
    const plan = await planReceipt(c.env.DB, { orderId: p.data.orderId, userId: me.id });
    return started(c, await startDirect(c.env, { userId: me.id, ipHash: await ipHash(c), phone: p.data.phoneNumber, network: p.data.network, idempotencyKey: idemKey(c.req.header('Idempotency-Key')) }, plan));
  } catch (e) { return fail(c, e); }
});

// ── follow a payment. The payer (signed in) or the holder of the guest secret only. Anyone else gets "not found". ──
directPayRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')!;
  if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  if (!(await rateLimit(c.env.DB, `dp:poll:${id}`, 400, 600))) return c.json({ error: 'Too many checks. Wait a moment.' }, 429);
  const row = await c.env.DB.prepare(`SELECT * FROM direct_payments WHERE id=?`).bind(id).first<DirectRow>();
  if (!row || !(await canSeeDirect(row, { userId: c.get('user')?.id ?? null, token: c.req.header('X-Pay-Token') }))) return c.json({ error: 'Not found' }, 404);
  return c.json({ payment: directView(await refreshForViewer(c.env, row)) });
});

// ── admin ──
adminDirectPayRoutes.use('*', requireAuth, requireAdmin);

adminDirectPayRoutes.get('/', async (c) => {
  const status = c.req.query('status') ?? null; const review = c.req.query('needsReview') === '1' ? 1 : null;
  const { results } = await c.env.DB.prepare(
    `SELECT id,purpose,user_id,target_id,to_user_id,amount_ugx,commission_ugx,artist_amount_ugx,phone,network,provider_network,status,provider_status,needs_review,review_note,credited_at,action_done_at,action_note,reference,created_at
     FROM direct_payments WHERE (?1 IS NULL OR status=?1) AND (?2 IS NULL OR needs_review=?2) ORDER BY created_at DESC LIMIT 100`,
  ).bind(status, review).all();
  return c.json({ payments: results });
});

adminDirectPayRoutes.post('/:id/reconcile', async (c) => {
  const id = c.req.param('id')!;
  if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const p = await refreshDirect(c.env, id);
  if (!p) return c.json({ error: 'Not found' }, 404);
  await c.env.DB.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), c.get('user')!.id, 'direct_payment.reconcile', 'direct_payment', p.id, JSON.stringify({ status: p.status, credited: !!p.credited_at }), new Date().toISOString()).run();
  return c.json({ payment: directView(p) });
});
