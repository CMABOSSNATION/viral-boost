import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { applyMoney, marketSettings, moneyBalance, withdrawableUgx } from '../lib/money';
import { cardLockedUgx } from '../cards/service';
import { creditStatements } from '../lib/wallet';
import { notify } from '../lib/notify';
import { PaymentError, initiateOrderPayment, refreshPayment, normalizeUgPhone } from '../payments/service';
import { releaseOrder, refundOrder } from '../market/orders';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const orderRoutes = new Hono<Ctx>();
export const moneyRoutes = new Hono<Ctx>();
export const adminOrderRoutes = new Hono<Ctx>();

const iso = () => new Date().toISOString();
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const FULL = `SELECT o.*, ub.username AS buyer_username, us.username AS seller_username, l.phone AS seller_phone
                FROM orders o JOIN users ub ON ub.id=o.buyer_id JOIN users us ON us.id=o.seller_id JOIN listings l ON l.id=o.listing_id`;

/** What each side may see. Contact details are only shared once the buyer has paid. */
function orderView(o: any, me: string) {
  const buyer = o.buyer_id === me; const paidStates = ['paid', 'completed', 'disputed'].includes(o.status);
  return {
    id: o.id, listingId: o.listing_id, title: o.title, price: o.price_ugx, status: o.status, role: buyer ? 'buyer' : 'seller',
    cover: `/api/market/${o.listing_id}/photo/0`, createdAt: o.created_at, paidAt: o.paid_at, autoReleaseAt: o.auto_release_at,
    sellerMarkedAt: o.seller_marked_at, completedAt: o.completed_at, disputeReason: o.dispute_reason, resolutionNote: o.resolution_note,
    counterpart: buyer ? o.seller_username : o.buyer_username,
    contactPhone: paidStates ? (buyer ? o.seller_phone : o.buyer_phone) : null,
    deliveryNote: paidStates || buyer ? o.delivery_note : null,
    commission: buyer ? undefined : o.commission_ugx, sellerAmount: buyer ? undefined : o.seller_amount_ugx,
  };
}

// ── buy ──
orderRoutes.post('/', requireAuth, requireVerified, async (c) => {
  const me = c.get('user')!; const db = c.env.DB;
  const b = z.object({
    listingId: z.string().regex(/^[0-9a-f-]{36}$/),
    phone: z.string().trim().min(9).max(20),
    network: z.enum(['MTN', 'AIRTEL']),
    note: z.string().trim().min(3, 'Tell the seller where to deliver (area, landmark)').max(300),
  }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: b.error.issues[0]?.message ?? 'Check your details' }, 400);
  if (!(await rateLimit(db, `order:new:${me.id}`, 10, 3600))) return c.json({ error: 'Too many attempts. Try again in a while.' }, 429);

  const l = await db.prepare(`SELECT id, owner_id, title, price_ugx, status FROM listings WHERE id=?`).bind(b.data.listingId).first<any>();
  if (!l || l.status !== 'active') return c.json({ error: 'This item is no longer available.' }, 409);
  if (l.owner_id === me.id) return c.json({ error: 'You cannot buy your own item.' }, 400);
  if (l.price_ugx < 500) return c.json({ error: 'This item has no fixed price, so it cannot be bought here.' }, 400);

  const s = await marketSettings(db);
  const commission = Math.round((l.price_ugx * s.commissionPercent) / 100); const sellerAmount = l.price_ugx - commission;
  if (sellerAmount <= 0) return c.json({ error: 'This item cannot be bought right now.' }, 400);

  // Hold the item for 30 minutes while this buyer pays (only one buyer can hold it at a time).
  const now = iso();
  const hold = await db.prepare(`UPDATE listings SET reserved_until=?2 WHERE id=?1 AND status='active' AND (reserved_until IS NULL OR reserved_until < ?3)`)
    .bind(l.id, new Date(Date.now() + 30 * 60_000).toISOString(), now).run();
  if (hold.meta.changes !== 1) return c.json({ error: 'Someone else is paying for this item right now. Try again in a few minutes.' }, 409);

  const orderId = crypto.randomUUID();
  await db.prepare(`INSERT INTO orders (id,listing_id,buyer_id,seller_id,title,price_ugx,commission_ugx,seller_amount_ugx,buyer_phone,delivery_note,created_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(orderId, l.id, me.id, l.owner_id, l.title, l.price_ugx, commission, sellerAmount, b.data.phone, b.data.note, now).run();
  try {
    const p = await initiateOrderPayment(c.env, { userId: me.id, orderId, phone: b.data.phone, network: b.data.network, idempotencyKey: `order:${orderId}` });
    return c.json({ orderId, paymentId: p.id, message: 'Approve the prompt on your phone to complete payment.' }, 202);
  } catch (e) {
    await db.batch([
      db.prepare(`UPDATE orders SET status='cancelled' WHERE id=? AND status='awaiting_payment'`).bind(orderId),
      db.prepare(`UPDATE listings SET reserved_until=NULL WHERE id=?`).bind(l.id),
    ]);
    if (e instanceof PaymentError) return c.json({ error: e.message }, e.status as 400);
    throw e;
  }
});

// ── my orders ──
orderRoutes.get('/', requireAuth, async (c) => {
  const me = c.get('user')!; const role = c.req.query('role') === 'selling' ? 'selling' : 'buying';
  const q = role === 'buying'
    ? `${FULL} WHERE o.buyer_id=? AND o.status<>'cancelled' ORDER BY o.created_at DESC LIMIT 50`
    : `${FULL} WHERE o.seller_id=? AND o.status IN ('paid','completed','disputed','refunded') ORDER BY o.created_at DESC LIMIT 50`;
  const { results } = await c.env.DB.prepare(q).bind(me.id).all();
  return c.json({ orders: results.map((o) => orderView(o, me.id)) });
});

orderRoutes.get('/:id', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  let o = await db.prepare(`${FULL} WHERE o.id=?`).bind(id).first<any>();
  if (!o || (o.buyer_id !== me.id && o.seller_id !== me.id)) return c.json({ error: 'Not found' }, 404);
  if (o.status === 'awaiting_payment' && o.buyer_id === me.id && o.payment_id) {      // fast confirmation while the buyer is looking at the screen
    const pay = await db.prepare(`SELECT last_checked_at FROM payments WHERE id=?`).bind(o.payment_id).first<{ last_checked_at: string | null }>();
    if (!pay?.last_checked_at || Date.parse(pay.last_checked_at) < Date.now() - 8000) {
      await refreshPayment(c.env, o.payment_id);
      o = await db.prepare(`${FULL} WHERE o.id=?`).bind(id).first<any>();
    }
  }
  return c.json({ order: orderView(o, me.id) });
});

orderRoutes.post('/:id/confirm', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!;
  const o = isId(id) ? await c.env.DB.prepare(`SELECT buyer_id, status FROM orders WHERE id=?`).bind(id).first<any>() : null;
  if (!o || o.buyer_id !== me.id) return c.json({ error: 'Not found' }, 404);
  if (o.status !== 'paid') return c.json({ error: 'This order cannot be confirmed now.' }, 409);
  await releaseOrder(c.env.DB, id, 'buyer');
  return c.json({ ok: true });
});

orderRoutes.post('/:id/dispute', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; const db = c.env.DB;
  const b = z.object({ reason: z.string().trim().min(5, 'Tell us what went wrong').max(300) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: b.error.issues[0]?.message ?? 'Describe the problem' }, 400);
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const r = await db.prepare(`UPDATE orders SET status='disputed', dispute_reason=?3, disputed_at=?4 WHERE id=?1 AND buyer_id=?2 AND status='paid'`).bind(id, me.id, b.data.reason, iso()).run();
  if (r.meta.changes !== 1) return c.json({ error: 'This order cannot be disputed now.' }, 409);
  const o = await db.prepare(`SELECT seller_id, title FROM orders WHERE id=?`).bind(id).first<any>();
  if (o) await notify(db, o.seller_id, 'order_disputed', 'A buyer reported a problem', `The order for "${o.title}" is under review. Payment is on hold until we decide.`);
  return c.json({ ok: true });
});

orderRoutes.post('/:id/sent', requireAuth, async (c) => {
  const me = c.get('user')!; const id = c.req.param('id')!; const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const r = await db.prepare(`UPDATE orders SET seller_marked_at=?3, auto_release_at=MAX(COALESCE(auto_release_at,''), ?4) WHERE id=?1 AND seller_id=?2 AND status='paid' AND seller_marked_at IS NULL`)
    .bind(id, me.id, iso(), new Date(Date.now() + 3 * 86400_000).toISOString()).run();
  if (r.meta.changes !== 1) return c.json({ error: 'Already marked, or the order is not active.' }, 409);
  const o = await db.prepare(`SELECT buyer_id, title FROM orders WHERE id=?`).bind(id).first<any>();
  if (o) await notify(db, o.buyer_id, 'order_sent', 'Your item is on its way', `The seller says "${o.title}" has been sent or is ready. Tap "I received it" once you have it.`);
  return c.json({ ok: true });
});

// ── earnings wallet + withdrawals ──
moneyRoutes.get('/earnings', requireAuth, async (c) => {
  const me = c.get('user')!; const db = c.env.DB; const s = await marketSettings(db);
  const [balance, withdrawable, history, withdrawals] = await Promise.all([
    moneyBalance(db, me.id), withdrawableUgx(db, me.id),
    db.prepare(`SELECT id, amount AS amount_ugx, type, description, created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 50`).bind(me.id).all(),
    db.prepare(`SELECT id,amount_ugx,phone,network,status,note,created_at FROM withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 20`).bind(me.id).all(),
  ]);
  return c.json({ balance, withdrawable, minWithdrawal: s.minWithdrawal, commissionPercent: s.commissionPercent, history: history.results, withdrawals: withdrawals.results });
});

moneyRoutes.post('/withdrawals', requireAuth, requireVerified, async (c) => {
  const me = c.get('user')!; const db = c.env.DB; const s = await marketSettings(db);
  const b = z.object({ amount: z.number().int().min(1), phone: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Enter the amount, number and network' }, 400);
  const phone = normalizeUgPhone(b.data.phone);
  if (!phone) return c.json({ error: 'Enter a valid Uganda mobile number (e.g. 0771234567)' }, 400);
  if (b.data.amount < s.minWithdrawal) return c.json({ error: `The minimum withdrawal is UGX ${s.minWithdrawal.toLocaleString('en-US')}.` }, 400);
  if (!(await rateLimit(db, `withdraw:${me.id}`, 5, 86400))) return c.json({ error: 'You can make 5 withdrawal requests a day.' }, 429);
  { // only money earned on Viral Boost can be withdrawn: top-ups can be spent but never cashed out
    const can = await withdrawableUgx(db, me.id);
    if (b.data.amount > can) return c.json({ error: can > 0 ? `You can withdraw up to UGX ${can.toLocaleString('en-US')}. Only money you earn from sales, gigs, services and gifts can be withdrawn. Money you add yourself cannot.` : 'You have no earnings to withdraw yet. Only money you earn from sales, gigs, services and gifts can be withdrawn. Money you add yourself cannot.' }, 400);
  }
  { // money added by card can be spent here but not paid out (setting card_lock_withdrawals): it protects against stolen cards and chargebacks
    const locked = await cardLockedUgx(db, me.id);
    if (locked > 0) { const free = Math.max(0, (await moneyBalance(db, me.id)) - locked); if (b.data.amount > free) return c.json({ error: `Money you added by card (UGX ${locked.toLocaleString('en-US')}) can be spent on VIRAL BOOST but cannot be withdrawn. You can withdraw up to UGX ${free.toLocaleString('en-US')}.` }, 400); }
  }

  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO withdrawals (id,user_id,amount_ugx,phone,network,created_at) VALUES (?,?,?,?,?,?)`).bind(id, me.id, b.data.amount, phone, b.data.network, iso()).run();
  const r = await applyMoney(db, { userId: me.id, amount: -b.data.amount, type: 'withdrawal', reference: `wd:${id}`, description: `Withdrawal to ${phone}` });
  if (r !== 'applied') {
    await db.prepare(`DELETE FROM withdrawals WHERE id=?`).bind(id).run();
    return c.json({ error: 'You do not have enough money in your wallet.' }, 400);
  }
  // Account-takeover tripwires. The request still goes through (an admin pays by hand), but it lands in Admin > Fraud flags first.
  try {
    const [recentReset, own] = await Promise.all([
      db.prepare(`SELECT 1 FROM password_resets WHERE user_id=? AND used_at > ?`).bind(me.id, new Date(Date.now() - 24 * 3600_000).toISOString()).first(),
      db.prepare(`SELECT phone_norm FROM users WHERE id=?`).bind(me.id).first<{ phone_norm: string | null }>(),
    ]);
    const flags: [string, string][] = [];
    if (recentReset) flags.push(['withdrawal_after_password_reset', 'high']);
    if (own?.phone_norm && own.phone_norm !== '256' + phone.slice(1)) flags.push(['withdrawal_to_new_phone', 'medium']);
    for (const [kind, severity] of flags)
      await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`).bind(crypto.randomUUID(), me.id, kind, severity, JSON.stringify({ withdrawalId: id, amount: b.data.amount }), iso()).run();
  } catch (e) { console.error('withdrawal flag failed', e); }
  await notify(db, me.id, 'withdrawal_requested', 'Withdrawal requested', `UGX ${b.data.amount.toLocaleString('en-US')} to ${phone} is waiting for approval. You will be notified when it is paid.`);
  return c.json({ ok: true, id }, 201);
});

// ── admin: disputes and withdrawals ──
adminOrderRoutes.use('/orders/*', requireAuth, requireAdmin);
adminOrderRoutes.use('/orders', requireAuth, requireAdmin);
adminOrderRoutes.use('/withdrawals/*', requireAuth, requireAdmin);
adminOrderRoutes.use('/withdrawals', requireAuth, requireAdmin);

adminOrderRoutes.get('/orders', async (c) => {
  const st = c.req.query('status') ?? '';
  const status = ['disputed', 'paid', 'completed', 'refunded'].includes(st) ? st : 'disputed';
  const { results } = await c.env.DB.prepare(`${FULL} WHERE o.status=? ORDER BY COALESCE(o.disputed_at,o.paid_at,o.created_at) DESC LIMIT 50`).bind(status).all();
  return c.json({ orders: results.map((o: any) => ({
    id: o.id, title: o.title, price: o.price_ugx, commission: o.commission_ugx, sellerAmount: o.seller_amount_ugx, status: o.status,
    buyer: o.buyer_username, seller: o.seller_username, buyerPhone: o.buyer_phone, sellerPhone: o.seller_phone,
    paidAt: o.paid_at, disputedAt: o.disputed_at, disputeReason: o.dispute_reason, deliveryNote: o.delivery_note, sellerMarkedAt: o.seller_marked_at,
  })) });
});

adminOrderRoutes.post('/orders/:id/resolve', async (c) => {
  const id = c.req.param('id')!;
  const b = z.object({ action: z.enum(['release', 'refund']), note: z.string().trim().max(300).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  const ok = b.data.action === 'release' ? await releaseOrder(c.env.DB, id, 'admin', b.data.note) : await refundOrder(c.env.DB, id, b.data.note);
  return ok ? c.json({ ok: true }) : c.json({ error: 'This order is not open for a decision.' }, 409);
});

adminOrderRoutes.get('/withdrawals', async (c) => {
  const st = c.req.query('status') ?? '';
  const status = ['pending', 'paid', 'rejected'].includes(st) ? st : 'pending';
  const { results } = await c.env.DB.prepare(
    `SELECT w.*, u.username, u.full_name FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.status=? ORDER BY w.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 50`,
  ).bind(status).all();
  return c.json({ withdrawals: results.map((w: any) => ({ id: w.id, amount: w.amount_ugx, phone: w.phone, network: w.network, status: w.status, note: w.note, createdAt: w.created_at, username: w.username, fullName: w.full_name })) });
});

adminOrderRoutes.post('/withdrawals/:id', async (c) => {
  const id = c.req.param('id')!; const db = c.env.DB; const now = iso();
  const b = z.object({ action: z.enum(['paid', 'reject']), note: z.string().trim().max(200).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  const next = b.data.action === 'paid' ? 'paid' : 'rejected';
  const res = await db.batch([
    db.prepare(`UPDATE withdrawals SET status=?2, note=?3, resolved_at=?4, resolved_by='admin' WHERE id=?1 AND status='pending'`).bind(id, next, b.data.note ?? null, now),
    // A rejected withdrawal returns the money to the member's wallet in the same transaction.
    ...creditStatements(db, { type: 'refund', reference: `wdrev:${id}`, description: 'Withdrawal returned', fromSql: "withdrawals w WHERE w.id=?S AND w.status='rejected'", userCol: 'w.user_id', amountCol: 'w.amount_ugx', sourceId: id }),
  ]);
  if (res[0].meta.changes !== 1) return c.json({ error: 'This withdrawal was already handled.' }, 409);
  const w = await db.prepare(`SELECT user_id, amount_ugx FROM withdrawals WHERE id=?`).bind(id).first<any>();
  if (w) await notify(db, w.user_id, 'withdrawal_update', next === 'paid' ? 'Withdrawal paid' : 'Withdrawal not approved',
    next === 'paid' ? `UGX ${w.amount_ugx.toLocaleString('en-US')} was sent to your mobile money.` : `Your withdrawal of UGX ${w.amount_ugx.toLocaleString('en-US')} was not approved and the money is back in your earnings wallet.${b.data.note ? ' Note: ' + b.data.note : ''}`);
  return c.json({ ok: true });
});
