import { getGateway, type PaymentEnv, type PaymentStatus, type StatusResult } from './gateway';
import { creditPurchase } from './ledger';
import { fulfillSubscription } from './subscription';
import { notify } from '../lib/notify';
import { ORDER_PLAN_ID, fulfillOrderPayment, cancelOrderForPayment } from '../market/orders';
import { normalizeUgPhone, maskPhone } from './phone';
import { processDirectWebhook } from './direct';
import { processCardWebhook, reconcileCards } from '../cards/service';

export class PaymentError extends Error {
  constructor(public status: number, message: string, public paymentId?: string) { super(message); }
}

export interface PaymentRow {
  id: string; user_id: string; kind: 'coins' | 'subscription'; plan_id: string | null; package_id: string | null; package_name: string; provider: string;
  reference: string; provider_ref: string | null; amount_ugx: number; coins: number; currency: string;
  network: string | null; provider_network: string | null; phone: string; status: PaymentStatus;
  provider_status: string | null; failure_reason: string | null; needs_review: number; review_note: string | null;
  ledger_tx_id: string | null; idempotency_key: string | null; expires_at: string;
  last_checked_at: string | null; check_count: number; credited_at: string | null;
  created_at: string; updated_at: string;
}

const iso = (d = Date.now()) => new Date(d).toISOString();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars -> no modulo bias

/** <=30 chars, no spaces (LivePay rule). 2 + 8 + 14 = 24. */
export function newReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  let r = ''; for (const b of bytes) r += ALPHABET[b % 32];
  return 'SB' + Date.now().toString(36).toUpperCase() + r;
}

export { normalizeUgPhone, maskPhone };

async function getPayment(db: D1Database, id: string) {
  return db.prepare(`SELECT * FROM payments WHERE id=?`).bind(id).first<PaymentRow>();
}

// ───────────────────────── initiate ─────────────────────────
interface Item { kind: 'coins' | 'subscription'; itemId: string; name: string; amount: number; coins: number; description: string }

export async function initiatePurchase(env: PaymentEnv, input: {
  userId: string; packageId: string; phone: string; network: 'MTN' | 'AIRTEL'; idempotencyKey?: string;
}): Promise<PaymentRow> {
  // Price and coins ALWAYS come from the server, never the client.
  const pkg = await env.DB.prepare(
    `SELECT id, name, coins, bonus_coins, price_ugx, discount_percent FROM coin_packages WHERE id=? AND is_active=1`,
  ).bind(input.packageId).first<{ id: string; name: string; coins: number; bonus_coins: number; price_ugx: number; discount_percent: number }>();
  if (!pkg) throw new PaymentError(404, 'Package not available');
  const amount = Math.round(pkg.price_ugx * (100 - (pkg.discount_percent ?? 0)) / 100);
  const coins = pkg.coins + (pkg.bonus_coins ?? 0);
  if (amount <= 0 || coins <= 0) throw new PaymentError(400, 'Package misconfigured');
  return startPayment(env, input, { kind: 'coins', itemId: pkg.id, name: pkg.name, amount, coins, description: `VIRAL BOOST ${pkg.name} coins` });
}

export async function initiateSubscription(env: PaymentEnv, input: {
  userId: string; planId: string; phone: string; network: 'MTN' | 'AIRTEL'; idempotencyKey?: string;
}): Promise<PaymentRow> {
  const plan = await env.DB.prepare(`SELECT id, name, price_ugx FROM subscription_plans WHERE id=? AND is_active=1 AND price_ugx>0`)
    .bind(input.planId).first<{ id: string; name: string; price_ugx: number }>();
  if (!plan) throw new PaymentError(404, 'Plan not available');
  return startPayment(env, input, { kind: 'subscription', itemId: plan.id, name: plan.name, amount: plan.price_ugx, coins: 0, description: `VIRAL BOOST ${plan.name} plan` });
}

/** Start the mobile-money payment for a marketplace order. Price always comes from the order row, never from the client. */
export async function initiateOrderPayment(env: PaymentEnv, input: { userId: string; orderId: string; phone: string; network: 'MTN' | 'AIRTEL'; idempotencyKey?: string }): Promise<PaymentRow> {
  const o = await env.DB.prepare(`SELECT id, title, price_ugx FROM orders WHERE id=? AND buyer_id=? AND status='awaiting_payment'`)
    .bind(input.orderId, input.userId).first<{ id: string; title: string; price_ugx: number }>();
  if (!o) throw new PaymentError(404, 'Order not available');
  const p = await startPayment(env, input, { kind: 'subscription', itemId: ORDER_PLAN_ID, name: `Order: ${o.title}`.slice(0, 80), amount: o.price_ugx, coins: 0, description: `VIRAL BOOST order ${o.id.slice(0, 8)}` });
  await env.DB.prepare(`UPDATE orders SET payment_id=?, buyer_phone=? WHERE id=? AND payment_id IS NULL`).bind(p.id, p.phone, o.id).run();
  return p;
}

async function startPayment(env: PaymentEnv, input: { userId: string; phone: string; network: 'MTN' | 'AIRTEL'; idempotencyKey?: string }, item: Item): Promise<PaymentRow> {
  const db = env.DB;
  const phone = normalizeUgPhone(input.phone);
  if (!phone) throw new PaymentError(400, 'Enter a valid Uganda mobile number (e.g. 0771234567)');

  if (input.idempotencyKey) {
    const ex = await db.prepare(`SELECT * FROM payments WHERE user_id=? AND idempotency_key=?`)
      .bind(input.userId, input.idempotencyKey).first<PaymentRow>();
    if (ex) return ex;
  }

  // Never send a second mobile-money prompt while one is already waiting for the same number and amount (double taps, retries).
  if (item.itemId !== ORDER_PLAN_ID) {
    const dup = await db.prepare(`SELECT * FROM payments WHERE user_id=? AND status='pending' AND phone=? AND amount_ugx=? AND created_at>? ORDER BY created_at DESC LIMIT 1`)
      .bind(input.userId, phone, item.amount, iso(Date.now() - 3 * 60_000)).first<PaymentRow>();
    if (dup) return dup;
  }

  // Throttles. LivePay collect-money allows 50 per 15 min; stay under it account-wide.
  const since = iso(Date.now() - 15 * 60_000);
  const u = await db.prepare(
    `SELECT COUNT(*) AS n, SUM(status='pending') AS pend FROM payments WHERE user_id=? AND created_at>?`,
  ).bind(input.userId, since).first<{ n: number; pend: number | null }>();
  if ((u?.pend ?? 0) >= 1) throw new PaymentError(429, 'You already have a payment waiting for approval. Approve it on your phone, or wait a few minutes for it to expire before trying again.');
  if ((u?.n ?? 0) >= 5) throw new PaymentError(429, 'Too many payment attempts. Try again in a few minutes.');
  const g = await db.prepare(`SELECT COUNT(*) AS n FROM payments WHERE created_at>?`).bind(since).first<{ n: number }>();
  if ((g?.n ?? 0) >= 45) throw new PaymentError(503, 'Payments are busy. Try again shortly.');

  const id = crypto.randomUUID();
  const reference = newReference();
  const now = iso();
  const expires = iso(Date.now() + Number(env.PAYMENT_EXPIRE_MINUTES ?? 10) * 60_000);
  await db.prepare(
    `INSERT INTO payments (id,user_id,kind,package_id,plan_id,package_name,provider,reference,amount_ugx,coins,currency,network,phone,
                           status,idempotency_key,expires_at,created_at,updated_at)
     VALUES (?,?,?,?,?,?, 'livepay', ?,?,?, 'UGX', ?,?, 'pending', ?,?,?,?)`,
  ).bind(id, input.userId, item.kind, item.kind === 'coins' ? item.itemId : null, item.kind === 'subscription' ? item.itemId : null, item.name,
         reference, item.amount, item.coins, input.network, phone, input.idempotencyKey ?? null, expires, now, now).run();

  const res = await getGateway(env).initiateCollection({
    reference, phoneNumber: phone, amount: item.amount, currency: 'UGX', description: item.description,
  });

  if (res.accepted) {
    await db.prepare(`UPDATE payments SET provider_ref=?, provider_network=?, updated_at=? WHERE id=?`)
      .bind(res.providerRef ?? null, res.network ?? null, iso(), id).run();
  } else if (!res.ambiguous) {
    console.error('livepay collect rejected', res.httpStatus, res.errorMessage);
    await db.prepare(`UPDATE payments SET status='failed', failure_reason=?, updated_at=? WHERE id=? AND status='pending'`)
      .bind(`initiation rejected: ${res.errorMessage}`, iso(), id).run();
    throw new PaymentError(res.httpStatus === 429 ? 429 : 502, 'Could not start the payment. Please try again.', id);
  }
  // ambiguous (timeout/5xx): stay pending; status check / cron decides.
  return (await getPayment(db, id))!;
}

// ───────────────────────── verify + apply ─────────────────────────
/** Provider status is the only source of truth. Never called with client-supplied data. */
/** Deliver what was paid for. Both paths are atomic + idempotent; caller must have verified success with the provider. */
async function fulfil(db: D1Database, p: PaymentRow, providerStatus: string) {
  if (p.kind === 'subscription' && p.plan_id === ORDER_PLAN_ID) {
    await fulfillOrderPayment(db, p, providerStatus);   // marketplace order: hold the money, notify buyer and seller
  } else if (p.kind === 'subscription') {
    const r = await fulfillSubscription(db, p.id, providerStatus);
    if (r === 'activated') await notify(db, p.user_id, 'subscription_update', 'Subscription active', `Your ${p.package_name} plan is now active.`);
  } else {
    const out = await creditPurchase(db, p.id, providerStatus);
    if (out === 'credited') await notify(db, p.user_id, 'payment_successful', 'Payment successful', `UGX ${p.coins.toLocaleString('en-US')} was added to your wallet.`);
  }
}

async function applyStatus(env: PaymentEnv, p: PaymentRow, st: StatusResult): Promise<PaymentRow> {
  const db = env.DB; const now = iso();
  const touch = () => db.prepare(
    `UPDATE payments SET last_checked_at=?, check_count=check_count+1, updated_at=? WHERE id=?`).bind(now, now, p.id).run();

  if (st.status === 'successful') {
    if (!['pending', 'expired', 'successful'].includes(p.status)) {
      await db.prepare(`UPDATE payments SET needs_review=1, review_note=?, updated_at=? WHERE id=?`)
        .bind(`provider reports success but local status is ${p.status}`, now, p.id).run();
    } else if (st.amount !== undefined && st.amount !== p.amount_ugx) {
      await db.prepare(`UPDATE payments SET needs_review=1, review_note=?, updated_at=? WHERE id=?`)
        .bind(`amount mismatch: provider ${st.amount} vs expected ${p.amount_ugx}`, now, p.id).run();
    } else {
      await fulfil(db, p, st.providerStatus ?? 'successful');
    }
    await touch();
  } else if (st.status === 'failed' || st.status === 'cancelled') {
    const res = await db.prepare(`UPDATE payments SET status=?, provider_status=?, failure_reason=COALESCE(failure_reason,?), updated_at=?
                      WHERE id=? AND status IN ('pending','expired')`)
      .bind(st.status, st.providerStatus ?? st.status, `provider: ${st.providerStatus ?? st.status}`, now, p.id).run();
    if (res.meta.changes > 0) {
      if (p.plan_id === ORDER_PLAN_ID) await cancelOrderForPayment(db, p.id);
      await notify(db, p.user_id, 'payment_failed', 'Payment not completed', `Your payment ${p.reference} was not completed. ${p.plan_id === ORDER_PLAN_ID ? 'No money was taken.' : 'No money was taken.'}`);
    }
    await touch();
  } else {
    // pending / unknown / not found -> never credit; expire when past deadline
    if (p.status === 'pending' && Date.parse(p.expires_at) <= Date.now()) {
      await db.prepare(`UPDATE payments SET status='expired', updated_at=? WHERE id=? AND status='pending'`).bind(now, p.id).run();
    }
    await touch();
  }
  return (await getPayment(db, p.id))!;
}

/** Fallback / reconcile path: ask LivePay, then apply. Safe to call repeatedly. */
export async function refreshPayment(env: PaymentEnv, id: string): Promise<PaymentRow | null> {
  const p = await getPayment(env.DB, id);
  if (!p) return null;
  if (['failed', 'cancelled', 'refunded'].includes(p.status)) return p;
  if (p.status === 'successful' && p.credited_at) return p;
  if (p.status === 'successful' && !p.credited_at) {            // verified earlier, fulfilment interrupted
    await fulfil(env.DB, p, p.provider_status ?? 'successful');
    return getPayment(env.DB, id);
  }
  try {
    const st = await getGateway(env, p.provider).getStatus(p.reference, p.currency);
    return await applyStatus(env, p, st);
  } catch (e) {
    console.error('status check failed', p.reference, e);
    await env.DB.prepare(`UPDATE payments SET last_checked_at=?, check_count=check_count+1 WHERE id=?`).bind(iso(), id).run();
    return p;
  }
}

/** Cron (every minute): delayed webhooks, interrupted credits, late successes on expired payments. */
/** Fallback poller (the webhook is the main path). LivePay allows only 50 query calls per 15 minutes per account, so this is deliberately gentle:
 *  at most 3 lookups a minute, each pending payment re-checked at most once a minute for its first 10 checks, then every 5 minutes. */
export async function reconcileBatch(env: PaymentEnv, limit = 3) {
  const t30 = iso(Date.now() - 60_000), t120 = iso(Date.now() - 300_000), t20 = iso(Date.now() - 20_000);
  const day = iso(Date.now() - 24 * 3600_000);
  const { results } = await env.DB.prepare(
    `SELECT id FROM payments WHERE
       (status='successful' AND credited_at IS NULL)
    OR (status='pending' AND created_at < ?1 AND (
          (check_count < 10 AND (last_checked_at IS NULL OR last_checked_at < ?2))
       OR (check_count >= 10 AND (last_checked_at IS NULL OR last_checked_at < ?3))))
    OR (status='expired' AND expires_at > ?4 AND check_count < 60 AND (last_checked_at IS NULL OR last_checked_at < ?3))
     ORDER BY COALESCE(last_checked_at,'') ASC LIMIT ?5`,
  ).bind(t20, t30, t120, day, limit).all<{ id: string }>();
  for (const r of results) await refreshPayment(env, r.id);
  const cards = await reconcileCards(env, 2);
  return results.length + cards;
}

// ───────────────────────── webhook ─────────────────────────
export async function processWebhook(env: PaymentEnv, rawBody: string, headers: Headers): Promise<{ status: number; body: object }> {
  const gw = getGateway(env);
  const v = await gw.verifyWebhook(rawBody, headers);
  if (!v.valid) { console.warn('livepay webhook rejected:', v.reason); return { status: 401, body: { error: 'invalid signature' } }; }

  const db = env.DB;
  const evId = crypto.randomUUID();
  await db.prepare(
    `INSERT OR IGNORE INTO payment_webhook_events (id,provider,event_key,reference,provider_status,timestamp,raw_body,received_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).bind(evId, gw.name, v.eventKey!, v.reference!, v.providerStatus ?? null, v.timestamp ?? null, rawBody, iso()).run();

  const ev = await db.prepare(`SELECT id, outcome FROM payment_webhook_events WHERE event_key=?`).bind(v.eventKey!)
    .first<{ id: string; outcome: string }>();
  if (ev?.outcome === 'processed') return { status: 200, body: { received: true, duplicate: true } };  // replay: ack, do nothing

  const p = await db.prepare(`SELECT id FROM payments WHERE reference=? AND provider=?`).bind(v.reference!, gw.name).first<{ id: string }>();
  if (!p) {
    const direct = await processDirectWebhook(env, v.reference!, ev!.id);      // a gift / campaign / boost paid straight from mobile money
    if (direct) return direct;
    const card = await processCardWebhook(env, v.reference!, ev!.id);          // a Visa / Mastercard top-up
    if (card) return card;
    await db.prepare(`UPDATE payment_webhook_events SET outcome='unknown_reference' WHERE id=?`).bind(ev!.id).run();
    return { status: 200, body: { received: true } };
  }
  // Webhook body is NOT trusted for the outcome: re-verify with transaction-status.
  const before = await getPayment(db, p.id);
  const after = await refreshPayment(env, p.id);
  const verified = after && (after.check_count > (before?.check_count ?? 0) || after.status !== before?.status);
  if (!verified) {   // status API unreachable -> let LivePay retry; cron also covers
    await db.prepare(`UPDATE payment_webhook_events SET outcome='error' WHERE id=?`).bind(ev!.id).run();
    return { status: 500, body: { error: 'verification unavailable' } };
  }
  await db.prepare(`UPDATE payment_webhook_events SET outcome='processed' WHERE id=?`).bind(ev!.id).run();
  return { status: 200, body: { received: true } };
}
