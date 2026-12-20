import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { verifyTurnstile } from '../lib/turnstile';
import { egoConfigured } from './egosms';
import { SMS_GUEST_MAX, SMS_MEMBER_MAX, SmsError, buildQuote, canSeeOrder, createOrder, orderView, payWithWallet, sendSmsOrder, smsSettings, type SmsOrder } from './orders';
import { DirectPayError, directView, planSms, refreshForViewer, startDirect, type DirectRow } from '../payments/direct';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const smsRoutes = new Hono<Ctx>();
export const adminSmsRoutes = new Hono<Ctx>();

const UUID = /^[0-9a-f-]{36}$/;
const compose = z.object({ recipients: z.string().min(1).max(400_000), message: z.string().min(1).max(2000), business: z.string().max(60), contact: z.string().max(30), optOut: z.boolean().default(true) });
const momo = z.object({ phoneNumber: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']), orderToken: z.string().max(100).optional(), turnstileToken: z.string().max(2048).optional() });
const idemKey = (v: string | undefined) => (v && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined);
// A signed-in but unverified account is treated like a visitor with no account.
const memberOf = (c: any) => { const u = c.get('user') as SessionUser | null; return u?.emailVerified ? u : null; };
const fail = (c: any, e: unknown) => {
  if (e instanceof SmsError || e instanceof DirectPayError) return c.json({ error: e.message }, e.status as 400);
  throw e;
};

smsRoutes.get('/config', async (c) => {
  const s = await smsSettings(c.env.DB); const m = memberOf(c);
  return c.json({ available: s.enabled && egoConfigured(c.env), reason: !s.enabled ? 'switched_off' : !egoConfigured(c.env) ? 'missing_egosms_secrets' : undefined, unitUgx: s.unitUgx, sender: s.sender, maxRecipients: m ? SMS_MEMBER_MAX : SMS_GUEST_MAX, member: !!m });
});

/** Price check. Writes nothing; limited so it cannot be used to hammer the database. */
smsRoutes.post('/quote', async (c) => {
  const b = compose.partial({ business: true, contact: true, optOut: true }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Check the message and numbers' }, 400);
  if (!(await rateLimit(c.env.DB, `sms:quote:${await ipHash(c)}`, 60, 600))) return c.json({ error: 'Too many price checks. Wait a moment.' }, 429);
  try {
    const q = await buildQuote(c.env.DB, { business: 'Business', contact: '0700000000', optOut: true, ...b.data, member: !!memberOf(c) });
    return c.json({ recipients: q.parsed.valid.length, invalid: q.parsed.invalidCount, invalidSamples: q.parsed.invalid, duplicates: q.parsed.duplicateCount, segments: q.seg.segments, encoding: q.seg.encoding, characters: q.seg.length, perPart: q.seg.perSegment, unitUgx: q.unitUgx, totalUgx: q.total, text: q.message });
  } catch (e) { return fail(c, e); }
});

smsRoutes.post('/orders', async (c) => {
  const b = compose.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Check the message and numbers' }, 400);
  const m = memberOf(c);
  try {
    const r = await createOrder(c.env, { ...b.data, userId: m?.id ?? null, member: !!m, ipHash: await ipHash(c), idempotencyKey: idemKey(c.req.header('Idempotency-Key')) });
    return c.json({ order: orderView(r.order), ...(r.guestToken ? { orderToken: r.guestToken } : {}) }, 201);
  } catch (e) { return fail(c, e); }
});

/** Pay with mobile money. Works for people with no account: they prove the order is theirs with the secret they got when it was made. */
smsRoutes.post('/orders/:id/pay-momo', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const b = momo.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const m = memberOf(c);
  if (!m && !(await verifyTurnstile(c.env, b.data.turnstileToken, c.req.header('CF-Connecting-IP')))) return c.json({ error: 'Please complete the security check' }, 400);
  if (!egoConfigured(c.env) || !(await smsSettings(c.env.DB)).enabled) return c.json({ error: 'Bulk SMS is not available right now. Please try again later.' }, 503);
  try {
    const plan = await planSms(c.env.DB, { orderId: id, userId: m?.id ?? null, token: b.data.orderToken });
    const r = await startDirect(c.env, { userId: m?.id ?? null, ipHash: await ipHash(c), phone: b.data.phoneNumber, network: b.data.network, idempotencyKey: idemKey(c.req.header('Idempotency-Key')) }, plan);
    return c.json({ payment: directView(r.payment), ...(r.guestToken ? { guestToken: r.guestToken } : {}), message: 'Approve the prompt on your phone to complete the payment.' }, 202);
  } catch (e) { return fail(c, e); }
});

smsRoutes.post('/orders/:id/pay-wallet', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const m = memberOf(c); if (!m) return c.json({ error: 'Verify your email first' }, 403);
  try {
    const o = await payWithWallet(c.env, id, m.id);
    c.executionCtx.waitUntil(sendSmsOrder(c.env, o.id).catch((e) => console.error('sms send failed', o.id, e)));
    return c.json({ order: orderView(o) });
  } catch (e) { return fail(c, e); }
});

/** Follow an order. Its owner (signed in) or the holder of its secret only. */
smsRoutes.get('/orders/:id', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  if (!(await rateLimit(c.env.DB, `sms:poll:${id}`, 400, 600))) return c.json({ error: 'Too many checks. Wait a moment.' }, 429);
  const o = await c.env.DB.prepare(`SELECT * FROM sms_orders WHERE id=?`).bind(id).first<SmsOrder>();
  if (!o || !(await canSeeOrder(o, { userId: memberOf(c)?.id ?? null, token: c.req.header('X-Order-Token') }))) return c.json({ error: 'Not found' }, 404);
  let cur = o;
  if (o.status === 'awaiting_payment') {                                       // a mobile money payment may have just been confirmed: look at it now
    const p = await c.env.DB.prepare(`SELECT * FROM direct_payments WHERE purpose='sms' AND target_id=? ORDER BY created_at DESC LIMIT 1`).bind(id).first<DirectRow>();
    if (p && p.status === 'pending') { await refreshForViewer(c.env, p); cur = (await c.env.DB.prepare(`SELECT * FROM sms_orders WHERE id=?`).bind(id).first<SmsOrder>()) ?? o; }
  }
  return c.json({ order: orderView(cur) });
});

smsRoutes.get('/mine', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM sms_orders WHERE user_id=? AND status<>'expired' ORDER BY created_at DESC LIMIT 30`).bind(c.get('user')!.id).all<SmsOrder>();
  return c.json({ orders: results.map(orderView) });
});

// ── admin: things that need a person ──
adminSmsRoutes.use('*', requireAuth, requireAdmin);
adminSmsRoutes.get('/', async (c) => {
  const attention = c.req.query('all') === '1' ? 0 : 1;
  const { results } = await c.env.DB.prepare(
    `SELECT id,user_id,status,sender_id,segments,recipient_count,total_ugx,provider_cost,refund_ugx,refund_done_at,failure_reason,pay_method,created_at,sent_at FROM sms_orders
     WHERE (?1=0 OR status IN ('review','partial','failed') OR (refund_ugx>0 AND refund_done_at IS NULL)) AND status<>'awaiting_payment' ORDER BY created_at DESC LIMIT 100`).bind(attention).all();
  return c.json({ orders: results });
});
/** After paying a guest back by mobile money by hand. */
adminSmsRoutes.post('/:id/refunded', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
  const r = await c.env.DB.prepare(`UPDATE sms_orders SET refund_done_at=?, updated_at=? WHERE id=? AND refund_ugx>0 AND refund_done_at IS NULL`).bind(new Date().toISOString(), new Date().toISOString(), id).run();
  if (r.meta.changes !== 1) return c.json({ error: 'Nothing to mark' }, 409);
  await c.env.DB.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), c.get('user')!.id, 'sms.refund_paid', 'sms_order', id, '{}', new Date().toISOString()).run();
  return c.json({ ok: true });
});
