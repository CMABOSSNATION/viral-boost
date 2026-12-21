import { guestOrderOf, issueOrder } from '../receipts/service';
import { guestDocOrderOf, issueDocOrder } from '../docs/service';
import { getGateway, type PaymentEnv, type PaymentStatus, type StatusResult } from './gateway';
import { normalizeUgPhone, maskPhone } from './phone';
import { creditStatements, applyLedger } from '../lib/wallet';
import { submitCampaign } from '../campaigns/lifecycle';
import { marketSettings } from '../lib/money';
import { notify } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { uniqueNow } from '../lib/time';
import { sendSmsOrder } from '../sms/orders';
import { announcePaid, gigSettings, paidStatements } from '../gigs/service';
import type { EgoEnv } from '../sms/egosms';

/**
 * Direct mobile-money payments. The payer approves a prompt on their phone and the money goes straight to what it is for:
 *   gift      -> the artist's wallet (minus the admin-set commission). The payer may have NO account.
 *   campaign  -> funds a draft campaign and submits it for review (registered members).
 *   boost     -> pays for a marketplace boost (registered members).
 *   gig       -> pays a gig order into escrow (members). Released to the provider when the customer confirms.
 *   sms       -> pays a bulk SMS order (guests too). The order is released for sending once the payment is verified.
 * Rules shared with the wallet top-up flow: price and split always come from the server, a payment is only trusted after
 * LivePay confirms it by a status query, and every money step is atomic and once-only (UNIQUE ledger reference).
 */
export type DirectPurpose = 'gift' | 'campaign' | 'boost' | 'sms' | 'gig' | 'receipt' | 'document';
type DEnv = PaymentEnv & EgoEnv;   // SMS orders are sent as soon as their payment is confirmed
export type Network = 'MTN' | 'AIRTEL';

export class DirectPayError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export interface DirectRow {
  id: string; purpose: DirectPurpose; user_id: string | null; guest_token_hash: string | null; target_id: string; to_user_id: string | null;
  commission_ugx: number; artist_amount_ugx: number; payer_name: string | null; message: string | null; provider: string; reference: string;
  provider_ref: string | null; amount_ugx: number; currency: string; network: string | null; provider_network: string | null; phone: string;
  status: PaymentStatus; provider_status: string | null; failure_reason: string | null; needs_review: number; review_note: string | null;
  idempotency_key: string | null; ip_hash: string | null; credited_at: string | null; action_done_at: string | null; action_note: string | null;
  action_tries: number; expires_at: string; last_checked_at: string | null; check_count: number; created_at: string; updated_at: string;
}

export const GIFT_MIN = 500;
export const GIFT_MAX_GUEST = 200_000;     // a lower ceiling for people we cannot identify
export const GIFT_MAX_MEMBER = 500_000;
export const BOOST_DAYS = 7;               // same as the wallet boost in routes/market.ts
const MAX_ACTION_TRIES = 3;

const iso = (d = Date.now()) => new Date(d).toISOString();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const enc = new TextEncoder();

/** <=30 chars, no spaces (LivePay rule). 'DP' + 8 + 14 = 24. */
export function newDirectReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  let r = ''; for (const b of bytes) r += ALPHABET[b % 32];
  return 'DP' + Date.now().toString(36).toUpperCase() + r;
}

/** Text typed by a stranger: strip control and invisible characters, collapse spaces, cap the length. Output is always shown as plain text. */
export function cleanText(s: unknown, max: number): string | null {
  if (typeof s !== 'string') return null;
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return t === '' ? null : t;
}

const getRow = (db: D1Database, id: string) => db.prepare(`SELECT * FROM direct_payments WHERE id=?`).bind(id).first<DirectRow>();

// ───────────────────────── who may see a payment ─────────────────────────
export async function newGuestToken() { const token = randomToken(32); return { token, hash: await sha256Hex(token) }; }

/** The payer (signed in) or the holder of the guest secret. Compared in constant time. */
export async function canSeeDirect(p: DirectRow, who: { userId: string | null; token?: string | null }): Promise<boolean> {
  if (p.user_id) return who.userId === p.user_id;
  if (!p.guest_token_hash || !who.token || who.token.length > 100) return false;
  return timingSafeEqual(enc.encode(await sha256Hex(who.token)), enc.encode(p.guest_token_hash));
}

export const directView = (p: DirectRow) => ({
  id: p.id, purpose: p.purpose, receiptRef: p.reference, amountUgx: p.amount_ugx, network: p.provider_network ?? p.network, phone: maskPhone(p.phone), status: p.status,
  delivered: p.purpose === 'gift' || p.purpose === 'sms' || p.purpose === 'gig' || p.purpose === 'receipt' || p.purpose === 'document' ? !!p.credited_at : !!p.action_done_at, note: p.action_note,
  failureReason: p.status === 'failed' ? 'Payment was not completed' : undefined, createdAt: p.created_at,
});

// ───────────────────────── plans: what is being paid for ─────────────────────────
interface Plan { purpose: DirectPurpose; targetId: string; toUserId: string | null; amount: number; commission: number; artistAmount: number; message: string | null; payerName: string | null; description: string }
interface Who { userId: string | null; ipHash: string; phone: string; network: Network; idempotencyKey?: string }

export async function planGift(db: D1Database, i: { trackId: string; amount: number; message?: unknown; name?: unknown; userId: string | null }): Promise<Plan> {
  if (!Number.isSafeInteger(i.amount) || i.amount < GIFT_MIN) throw new DirectPayError(400, `The smallest gift is UGX ${GIFT_MIN}`);
  const max = i.userId ? GIFT_MAX_MEMBER : GIFT_MAX_GUEST;
  if (i.amount > max) throw new DirectPayError(400, `The largest gift is UGX ${max.toLocaleString('en-US')}`);
  const t = await db.prepare(`SELECT t.owner_id, t.title, t.artist_name, t.status, u.status AS owner_status FROM tracks t JOIN users u ON u.id=t.owner_id WHERE t.id=?`)
    .bind(i.trackId).first<{ owner_id: string; title: string; artist_name: string; status: string; owner_status: string }>();
  if (!t || t.status !== 'live' || t.owner_status !== 'active') throw new DirectPayError(404, 'Song not found');
  if (i.userId && t.owner_id === i.userId) throw new DirectPayError(400, 'You cannot gift your own song.');
  const pct = (await marketSettings(db)).giftCommissionPercent;
  const commission = Math.round((i.amount * pct) / 100); const artistAmount = i.amount - commission;
  if (artistAmount <= 0) throw new DirectPayError(400, 'That gift is too small after fees. Try a larger amount.');
  return { purpose: 'gift', targetId: i.trackId, toUserId: t.owner_id, amount: i.amount, commission, artistAmount, message: cleanText(i.message, 120), payerName: cleanText(i.name, 30), description: `VIRAL BOOST gift to ${t.artist_name}`.slice(0, 60) };
}

export async function planCampaign(db: D1Database, i: { campaignId: string; userId: string }): Promise<Plan> {
  const c = await db.prepare(`SELECT title, budget_total, status, funded_at, ends_at FROM campaigns WHERE id=? AND owner_id=?`)
    .bind(i.campaignId, i.userId).first<{ title: string; budget_total: number; status: string; funded_at: string | null; ends_at: string | null }>();
  if (!c) throw new DirectPayError(404, 'Campaign not found');
  if (c.status !== 'draft' || c.funded_at) throw new DirectPayError(409, 'This campaign was already submitted');
  if (c.ends_at && c.ends_at <= iso()) throw new DirectPayError(400, 'The end date has passed. Edit the campaign first.');
  if (!(c.budget_total > 0)) throw new DirectPayError(400, 'This campaign has no budget');
  return { purpose: 'campaign', targetId: i.campaignId, toUserId: null, amount: c.budget_total, commission: 0, artistAmount: 0, message: null, payerName: null, description: `VIRAL BOOST campaign ${i.campaignId.slice(0, 8)}` };
}

export async function planBoost(db: D1Database, i: { listingId: string; userId: string }): Promise<Plan> {
  const l = await db.prepare(`SELECT owner_id, status FROM listings WHERE id=?`).bind(i.listingId).first<{ owner_id: string; status: string }>();
  if (!l || l.owner_id !== i.userId) throw new DirectPayError(404, 'Item not found');
  if (l.status !== 'active') throw new DirectPayError(400, 'Only active items can be boosted');
  const cost = (await marketSettings(db)).boostUgx || 1000;
  return { purpose: 'boost', targetId: i.listingId, toUserId: null, amount: cost, commission: 0, artistAmount: 0, message: null, payerName: null, description: `VIRAL BOOST item boost ${i.listingId.slice(0, 8)}` };
}

export async function planSms(db: D1Database, i: { orderId: string; userId: string | null; token?: string | null }): Promise<Plan> {
  const o = await db.prepare(`SELECT id, user_id, guest_token_hash, total_ugx, status, expires_at, recipient_count FROM sms_orders WHERE id=?`).bind(i.orderId)
    .first<{ id: string; user_id: string | null; guest_token_hash: string | null; total_ugx: number; status: string; expires_at: string; recipient_count: number }>();
  const mine = !!o && (o.user_id ? o.user_id === i.userId : !!o.guest_token_hash && !!i.token && i.token.length <= 100 && timingSafeEqual(enc.encode(await sha256Hex(i.token)), enc.encode(o.guest_token_hash)));
  if (!o || !mine) throw new DirectPayError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new DirectPayError(409, 'This order was already paid or has expired');
  if (Date.parse(o.expires_at) <= Date.now()) throw new DirectPayError(409, 'This order expired. Please make a new one.');
  return { purpose: 'sms', targetId: o.id, toUserId: null, amount: o.total_ugx, commission: 0, artistAmount: 0, message: null, payerName: null, description: `VIRAL BOOST SMS x${o.recipient_count}`.slice(0, 60) };
}

/** A receipt order: the verified payment pays for issuing one receipt. */
export async function planReceipt(db: D1Database, i: { orderId: string; userId: string }): Promise<Plan> {
  const o = await db.prepare(`SELECT id, user_id, amount_ugx, status, expires_at FROM receipt_orders WHERE id=?`).bind(i.orderId).first<{ id: string; user_id: string; amount_ugx: number; status: string; expires_at: string }>();
  if (!o || o.user_id !== i.userId) throw new DirectPayError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new DirectPayError(409, 'This receipt was already paid for');
  if (Date.parse(o.expires_at) <= Date.now()) throw new DirectPayError(409, 'This order expired. Please start again.');
  return { purpose: 'receipt', targetId: o.id, toUserId: null, amount: o.amount_ugx, commission: 0, artistAmount: 0, message: null, payerName: null, description: 'VIRAL BOOST receipt' };
}

export async function planGig(db: D1Database, i: { orderId: string; userId: string }): Promise<Plan> {
  const o = await db.prepare(`SELECT id, customer_id, title, price_ugx, status FROM gig_orders WHERE id=?`).bind(i.orderId).first<{ id: string; customer_id: string; title: string; price_ugx: number; status: string }>();
  if (!o || o.customer_id !== i.userId) throw new DirectPayError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new DirectPayError(409, 'This order is already paid or closed');
  return { purpose: 'gig', targetId: o.id, toUserId: null, amount: o.price_ugx, commission: 0, artistAmount: 0, message: null, payerName: null, description: `VIRAL BOOST gig ${o.id.slice(0, 8)}` };
}

/** A guest receipt order: someone with no account proves it is theirs with the secret they got when they made it. */
export async function planReceiptGuest(db: D1Database, i: { orderId: string; token: string | null | undefined }): Promise<Plan> {
  const o = await guestOrderOf(db, i.orderId, i.token);
  if (!o) throw new DirectPayError(404, 'Order not found');
  const full = await db.prepare(`SELECT amount_ugx, status, expires_at FROM receipt_orders WHERE id=?`).bind(o.id).first<{ amount_ugx: number; status: string; expires_at: string }>();
  if (!full || full.status !== 'awaiting_payment') throw new DirectPayError(409, 'This receipt was already paid for');
  if (Date.parse(full.expires_at) <= Date.now()) throw new DirectPayError(409, 'This order expired. Please start again.');
  return { purpose: 'receipt', targetId: o.id, toUserId: null, amount: full.amount_ugx, commission: 0, artistAmount: 0, message: null, payerName: null, description: 'VIRAL BOOST receipt' };
}
/** A guest document or stamp order. */
export async function planDocGuest(db: D1Database, i: { orderId: string; token: string | null | undefined }): Promise<Plan> {
  const o = await guestDocOrderOf(db, i.orderId, i.token);
  if (!o) throw new DirectPayError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new DirectPayError(409, 'This order was already paid for');
  if (Date.parse(o.expires_at) <= Date.now()) throw new DirectPayError(409, 'This order expired. Please start again.');
  return { purpose: 'document', targetId: o.id, toUserId: null, amount: o.amount_ugx, commission: 0, artistAmount: 0, message: null, payerName: null, description: `VIRAL BOOST ${o.kind}` };
}
// ───────────────────────── start a payment ─────────────────────────
export async function startDirect(env: PaymentEnv, who: Who, plan: Plan): Promise<{ payment: DirectRow; guestToken?: string }> {
  const db = env.DB;
  const phone = normalizeUgPhone(who.phone);
  if (!phone) throw new DirectPayError(400, 'Enter a valid Uganda mobile number (e.g. 0771234567)');
  if (!who.userId && plan.purpose !== 'gift' && plan.purpose !== 'sms' && plan.purpose !== 'receipt' && plan.purpose !== 'document') throw new DirectPayError(401, 'Sign in to pay for this');

  // A retry of the same checkout attempt (double tap, flaky network) never creates a second payment.
  if (who.idempotencyKey) {
    const ex = await db.prepare(`SELECT * FROM direct_payments WHERE COALESCE(user_id, ip_hash)=? AND idempotency_key=?`).bind(who.userId ?? who.ipHash, who.idempotencyKey).first<DirectRow>();
    if (ex) return { payment: ex };
  }

  // Nobody can be flooded with prompts: limits per phone number, whoever asks.
  const ph3 = iso(Date.now() - 3 * 60_000);
  if (await db.prepare(`SELECT 1 FROM direct_payments WHERE phone=? AND status='pending' AND created_at>? UNION ALL SELECT 1 FROM payments WHERE phone=? AND status='pending' AND created_at>? LIMIT 1`).bind(phone, ph3, phone, ph3).first())
    throw new DirectPayError(429, 'A payment request is already waiting on that number. Approve it on the phone, or wait a few minutes.');
  if (!(await rateLimit(db, `dp:phone:${phone}`, 3, 900)) || !(await rateLimit(db, `dp:phoned:${phone}`, 10, 86400)))
    throw new DirectPayError(429, 'Too many payment requests to that number. Try again later.');

  if (who.userId) {
    const since = iso(Date.now() - 15 * 60_000);
    const u = await db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(status='pending'),0) AS pend FROM direct_payments WHERE user_id=? AND created_at>?`).bind(who.userId, since).first<{ n: number; pend: number }>();
    if ((u?.pend ?? 0) >= 1) throw new DirectPayError(429, 'You already have a payment waiting for approval. Approve it on your phone, or wait a few minutes for it to expire.');
    if ((u?.n ?? 0) >= 5) throw new DirectPayError(429, 'Too many payment attempts. Try again in a few minutes.');
  } else {
    if (!(await rateLimit(db, `dp:ip:${who.ipHash}`, 6, 900)) || !(await rateLimit(db, `dp:ipd:${who.ipHash}`, 25, 86400)))
      throw new DirectPayError(429, 'Too many gift attempts from this connection. Try again later.');
    if (!(await rateLimit(db, 'dp:guest:hour', 300, 3600))) throw new DirectPayError(503, 'Gifts are very busy right now. Please try again shortly.');
  }
  // LivePay allows 50 collections per 15 minutes for the whole account: stay under it across ALL payment kinds.
  const g15 = iso(Date.now() - 15 * 60_000);
  const g = await db.prepare(`SELECT (SELECT COUNT(*) FROM payments WHERE created_at>?1) + (SELECT COUNT(*) FROM direct_payments WHERE created_at>?1) AS n`).bind(g15).first<{ n: number }>();
  if ((g?.n ?? 0) >= 45) throw new DirectPayError(503, 'Payments are busy. Try again shortly.');

  const id = crypto.randomUUID(); const reference = newDirectReference(); const now = iso();
  const guest = who.userId ? null : await newGuestToken();
  const expires = iso(Date.now() + Number(env.PAYMENT_EXPIRE_MINUTES ?? 10) * 60_000);
  try {
    await db.prepare(
      `INSERT INTO direct_payments (id,purpose,user_id,guest_token_hash,target_id,to_user_id,commission_ugx,artist_amount_ugx,payer_name,message,provider,reference,amount_ugx,currency,network,phone,
                                   status,idempotency_key,ip_hash,expires_at,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?, 'livepay', ?,?, 'UGX', ?,?, 'pending', ?,?,?,?,?)`,
    ).bind(id, plan.purpose, who.userId, guest?.hash ?? null, plan.targetId, plan.toUserId, plan.commission, plan.artistAmount, plan.payerName, plan.message, reference, plan.amount,
           who.network, phone, who.idempotencyKey ?? null, who.ipHash, expires, now, now).run();
  } catch (e: any) {
    if (String(e?.message).includes('UNIQUE') && who.idempotencyKey) {          // a parallel double tap won the race
      const ex = await db.prepare(`SELECT * FROM direct_payments WHERE COALESCE(user_id, ip_hash)=? AND idempotency_key=?`).bind(who.userId ?? who.ipHash, who.idempotencyKey).first<DirectRow>();
      if (ex) return { payment: ex };
    }
    throw e;
  }

  const res = await getGateway(env).initiateCollection({ reference, phoneNumber: phone, amount: plan.amount, currency: 'UGX', description: plan.description });
  if (res.accepted) {
    await db.prepare(`UPDATE direct_payments SET provider_ref=?, provider_network=?, updated_at=? WHERE id=?`).bind(res.providerRef ?? null, res.network ?? null, iso(), id).run();
  } else if (!res.ambiguous) {
    console.error('livepay direct collect rejected', res.httpStatus, res.errorMessage);
    await db.prepare(`UPDATE direct_payments SET status='failed', failure_reason=?, updated_at=? WHERE id=? AND status='pending'`).bind(`initiation rejected: ${res.errorMessage}`, iso(), id).run();
    throw new DirectPayError(res.httpStatus === 429 ? 429 : 502, 'Could not start the payment. Please try again.');
  }
  // ambiguous (timeout / 5xx): stays pending; the status check and the cron decide.
  return { payment: (await getRow(db, id))!, guestToken: guest?.token };
}

// ───────────────────────── deliver the money ─────────────────────────
/** Gift: mark paid and credit the artist, in ONE transaction. Replays change nothing (UNIQUE ledger reference). Caller must have verified success with LivePay. */
async function fulfilGift(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose='gift' AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    ...creditStatements(db, { type: 'reward', reference: `dgift:${p.id}`, description: 'Gift from a fan', fromSql: "direct_payments d WHERE d.id=?S AND d.status='successful' AND d.purpose='gift'", userCol: 'd.to_user_id', amountCol: 'd.artist_amount_ugx', sourceId: p.id }),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM coin_transactions WHERE reference='dgift:'||?1)`).bind(p.id, now),
  ]);
  if (res[res.length - 1].meta.changes === 1) {
    const g = await db.prepare(`SELECT d.to_user_id, d.artist_amount_ugx, d.payer_name, d.message, t.title, u.username FROM direct_payments d JOIN tracks t ON t.id=d.target_id LEFT JOIN users u ON u.id=d.user_id WHERE d.id=?`).bind(p.id)
      .first<{ to_user_id: string; artist_amount_ugx: number; payer_name: string | null; message: string | null; title: string; username: string | null }>();
    if (g) await notify(db, g.to_user_id, 'gift_received', 'You received a gift!', `${g.username ? '@' + g.username : g.payer_name ?? 'A fan'} gifted you UGX ${g.artist_amount_ugx.toLocaleString('en-US')} for "${g.title}".${g.message ? ` "${g.message}"` : ''}`);
    return 'credited';
  }
  const row = await getRow(db, p.id);
  return row?.credited_at ? 'already' : 'not_eligible';
}

/** SMS order: the verified payment itself pays the order. If the order cannot take it (already paid another way), the payment is flagged for a person instead of lost. */
/** Gig order: the verified payment pays the order into escrow. Money and order change in ONE transaction; a payment the order cannot take is flagged, never lost. */
async function fulfilGig(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso(); const s = await gigSettings(db);
  await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose='gig' AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    ...paidStatements(db, p.target_id, 'momo', p.id, p.phone, s.autoReleaseDays, now),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM gig_orders WHERE payment_id=?1 AND status<>'awaiting_payment')`).bind(p.id, now),
  ]);
  const row = await getRow(db, p.id);
  if (row?.credited_at) { await announcePaid(db, p.target_id); return 'credited'; }
  await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note='verified payment, but the gig order could not take it (already paid or cancelled): refund this payer', updated_at=? WHERE id=?`).bind(now, p.id).run();
  return 'not_eligible';
}

/** Receipt order: the verified payment marks the order paid; the receipt itself is then issued once (issueOrder). A payment the order cannot take is flagged for a person, never lost. */
export async function fulfilReceipt(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso();
  await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose='receipt' AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    db.prepare(`UPDATE receipt_orders SET status='paid', payment_id=?1, paid_at=?2
                WHERE id=(SELECT target_id FROM direct_payments WHERE id=?1) AND status='awaiting_payment' AND EXISTS (SELECT 1 FROM direct_payments WHERE id=?1 AND status='successful')`).bind(p.id, now),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM receipt_orders WHERE payment_id=?1)`).bind(p.id, now),
  ]);
  const row = await getRow(db, p.id);
  if (row?.credited_at) return 'credited';
  await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note='verified payment, but the receipt order could not take it (already paid or cancelled): refund this payer', updated_at=? WHERE id=?`).bind(now, p.id).run();
  return 'not_eligible';
}

/** Document order: the verified payment marks the order paid; the document is then issued once (issueDocOrder). */
export async function fulfilDocument(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso();
  await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose='document' AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    db.prepare(`UPDATE doc_orders SET status='paid', payment_id=?1, paid_at=?2
                WHERE id=(SELECT target_id FROM direct_payments WHERE id=?1) AND status='awaiting_payment' AND EXISTS (SELECT 1 FROM direct_payments WHERE id=?1 AND status='successful')`).bind(p.id, now),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM doc_orders WHERE payment_id=?1)`).bind(p.id, now),
  ]);
  const row = await getRow(db, p.id);
  if (row?.credited_at) return 'credited';
  await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note='verified payment, but the document order could not take it (already paid or cancelled): refund this payer', updated_at=? WHERE id=?`).bind(now, p.id).run();
  return 'not_eligible';
}

async function fulfilSms(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso();
  await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose='sms' AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    db.prepare(`UPDATE sms_orders SET status='paid', pay_method='momo', payment_id=?1, paid_at=?2, updated_at=?2
                WHERE id=(SELECT target_id FROM direct_payments WHERE id=?1) AND status='awaiting_payment' AND EXISTS (SELECT 1 FROM direct_payments WHERE id=?1 AND status='successful')`).bind(p.id, now),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM sms_orders WHERE payment_id=?1)`).bind(p.id, now),
  ]);
  const row = await getRow(db, p.id);
  if (row?.credited_at) return 'credited';
  await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note='verified payment, but the SMS order could not take it (already paid or cancelled): refund this payer', updated_at=? WHERE id=?`).bind(now, p.id).run();
  return 'not_eligible';
}

/** Campaign / boost: the paid amount lands in the payer's wallet (once), then the purchase is made from it. */
async function fulfilToWallet(db: D1Database, p: DirectRow, providerStatus: string): Promise<'credited' | 'already' | 'not_eligible'> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE direct_payments SET status='successful', provider_status=?2, updated_at=?3 WHERE id=?1 AND purpose IN ('campaign','boost') AND status IN ('pending','expired')`).bind(p.id, providerStatus, now),
    ...creditStatements(db, { type: 'purchase', reference: `dpay:${p.id}`, description: `Mobile money payment ${p.reference}`, fromSql: "direct_payments d WHERE d.id=?S AND d.status='successful' AND d.purpose IN ('campaign','boost') AND d.user_id IS NOT NULL", userCol: 'd.user_id', amountCol: 'd.amount_ugx', sourceId: p.id }),
    db.prepare(`UPDATE direct_payments SET credited_at=?2, updated_at=?2 WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM coin_transactions WHERE reference='dpay:'||?1)`).bind(p.id, now),
  ]);
  const credited = res[res.length - 1].meta.changes === 1;
  const row = await getRow(db, p.id);
  if (row?.credited_at) await runAction(db, row);
  return credited ? 'credited' : row?.credited_at ? 'already' : 'not_eligible';
}

async function finishAction(db: D1Database, p: DirectRow, note: string, tell?: { title: string; body: string }) {
  const r = await db.prepare(`UPDATE direct_payments SET action_done_at=?2, action_note=?3, updated_at=?2 WHERE id=?1 AND action_done_at IS NULL`).bind(p.id, iso(), note).run();
  if (r.meta.changes === 1 && tell && p.user_id) await notify(db, p.user_id, 'payment_successful', tell.title, tell.body);
}

/** Make the purchase the payment was for. Safe to repeat: each step is guarded, and the cron retries it. If it can never complete, the money simply stays in the wallet. */
export async function runAction(db: D1Database, p: DirectRow): Promise<void> {
  if (p.purpose === 'gift' || p.purpose === 'sms' || p.purpose === 'gig' || p.purpose === 'receipt' || p.purpose === 'document' || p.status !== 'successful' || !p.credited_at || p.action_done_at || !p.user_id) return;
  const tries = p.action_tries + 1;
  await db.prepare(`UPDATE direct_payments SET action_tries=action_tries+1 WHERE id=?`).bind(p.id).run();
  const left = (why: string) => ({ title: 'Payment received', body: `UGX ${p.amount_ugx.toLocaleString('en-US')} was added to your wallet. ${why}` });

  if (p.purpose === 'campaign') {
    const r = await submitCampaign(db, p.target_id, p.user_id);
    if (r === 'submitted') await finishAction(db, p, 'submitted', { title: 'Campaign funded', body: 'Your payment arrived and the campaign was submitted for review.' });
    else if (r === 'not_draft') await finishAction(db, p, 'already submitted', left('The campaign was already submitted, so the money stays in your wallet.'));
    else if (tries >= MAX_ACTION_TRIES) await finishAction(db, p, 'not submitted', left('The campaign could not be submitted (its budget may have changed), so the money stays in your wallet. You can submit it from My campaigns.'));
    return;
  }

  // boost
  const l = await db.prepare(`SELECT owner_id, status, featured_until FROM listings WHERE id=?`).bind(p.target_id).first<{ owner_id: string; status: string; featured_until: string | null }>();
  if (!l || l.owner_id !== p.user_id || l.status !== 'active') { await finishAction(db, p, 'not boosted', left('The item can no longer be boosted, so the money stays in your wallet.')); return; }
  const spent = await applyLedger(db, { userId: p.user_id, type: 'spend', amount: -p.amount_ugx, reference: `boost:${p.target_id}:dp:${p.id}`, description: 'Marketplace boost (7 days)' });
  if (spent === 'insufficient') { if (tries >= MAX_ACTION_TRIES) await finishAction(db, p, 'not boosted', left('The boost could not be applied, so the money stays in your wallet.')); return; }
  const start = l.featured_until && l.featured_until > iso() ? Date.parse(l.featured_until) : Date.now();
  const until = iso(start + BOOST_DAYS * 86400_000); const mark = uniqueNow();
  const out = await db.batch([
    db.prepare(`UPDATE direct_payments SET action_done_at=?2, action_note='boosted', updated_at=?2 WHERE id=?1 AND action_done_at IS NULL`).bind(p.id, mark),
    db.prepare(`UPDATE listings SET featured_until=?3, updated_at=?2 WHERE id=?1 AND (SELECT action_done_at FROM direct_payments WHERE id=?4)=?2`).bind(p.target_id, mark, until, p.id),
  ]);
  if (out[0].meta.changes === 1) await notify(db, p.user_id, 'payment_successful', 'Item boosted', 'Your payment arrived and your item is now featured at the top.');
}

// ───────────────────────── verify with LivePay ─────────────────────────
async function fulfil(db: D1Database, p: DirectRow, providerStatus: string) {
  return p.purpose === 'gift' ? fulfilGift(db, p, providerStatus) : p.purpose === 'sms' ? fulfilSms(db, p, providerStatus) : p.purpose === 'gig' ? fulfilGig(db, p, providerStatus) : p.purpose === 'receipt' ? fulfilReceipt(db, p, providerStatus) : p.purpose === 'document' ? fulfilDocument(db, p, providerStatus) : fulfilToWallet(db, p, providerStatus);
}

async function applyDirectStatus(env: DEnv, p: DirectRow, st: StatusResult): Promise<DirectRow> {
  const db = env.DB; const now = iso();
  const touch = () => db.prepare(`UPDATE direct_payments SET last_checked_at=?, check_count=check_count+1, updated_at=? WHERE id=?`).bind(now, now, p.id).run();
  if (st.status === 'successful') {
    if (!['pending', 'expired', 'successful'].includes(p.status)) {
      await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note=?, updated_at=? WHERE id=?`).bind(`provider reports success but local status is ${p.status}`, now, p.id).run();
    } else if (st.amount !== undefined && st.amount !== p.amount_ugx) {
      await db.prepare(`UPDATE direct_payments SET needs_review=1, review_note=?, updated_at=? WHERE id=?`).bind(`amount mismatch: provider ${st.amount} vs expected ${p.amount_ugx}`, now, p.id).run();
    } else {
      await fulfil(db, p, st.providerStatus ?? 'successful');
      if (p.purpose === 'sms') await sendSmsOrder(env, p.target_id).catch((e) => console.error('sms send failed', p.target_id, e));
      if (p.purpose === 'document') await issueDocOrder(db, p.target_id).catch((e) => console.error('document issue failed', p.target_id, e));
      if (p.purpose === 'receipt') await issueOrder(db, p.target_id).catch((e) => console.error('receipt issue failed', p.target_id, e));   // also retried whenever the buyer's page checks the order
    }
    await touch();
  } else if (st.status === 'failed' || st.status === 'cancelled') {
    await db.prepare(`UPDATE direct_payments SET status=?, provider_status=?, failure_reason=COALESCE(failure_reason,?), updated_at=? WHERE id=? AND status IN ('pending','expired')`)
      .bind(st.status, st.providerStatus ?? st.status, `provider: ${st.providerStatus ?? st.status}`, now, p.id).run();
    await touch();
  } else {
    if (p.status === 'pending' && Date.parse(p.expires_at) <= Date.now()) await db.prepare(`UPDATE direct_payments SET status='expired', updated_at=? WHERE id=? AND status='pending'`).bind(now, p.id).run();
    await touch();
  }
  return (await getRow(db, p.id))!;
}

/** Ask LivePay, then apply. Safe to call repeatedly. */
export async function refreshDirect(env: DEnv, id: string): Promise<DirectRow | null> {
  const p = await getRow(env.DB, id);
  if (!p) return null;
  if (['failed', 'cancelled', 'refunded'].includes(p.status)) return p;
  if (p.status === 'successful') {                                            // verified earlier; finish whatever was interrupted
    if (!p.credited_at) await fulfil(env.DB, p, p.provider_status ?? 'successful');
    else if (p.purpose !== 'gift' && p.purpose !== 'sms' && p.purpose !== 'gig' && p.purpose !== 'receipt' && p.purpose !== 'document' && !p.action_done_at) await runAction(env.DB, p);
    return getRow(env.DB, id);
  }
  try {
    return await applyDirectStatus(env, p, await getGateway(env, p.provider).getStatus(p.reference, p.currency));
  } catch (e) {
    console.error('direct status check failed', p.reference, e);
    await env.DB.prepare(`UPDATE direct_payments SET last_checked_at=?, check_count=check_count+1 WHERE id=?`).bind(iso(), id).run();
    return p;
  }
}

/** A person is looking at the payment screen: allow a LivePay lookup at most every 10 s per payment, and 20 per 15 minutes for the whole site (LivePay's own cap is 50). */
export async function refreshForViewer(env: DEnv, p: DirectRow): Promise<DirectRow> {
  if (p.status !== 'pending') return p;
  if (p.last_checked_at && Date.now() - Date.parse(p.last_checked_at) < 10_000) return p;
  if (!(await rateLimit(env.DB, 'lp:status:viewers', 20, 900))) return p;
  return (await refreshDirect(env, p.id)) ?? p;
}

/** Cron: delayed webhooks, interrupted credits and late successes. `limit` is how many LivePay lookups are left in this minute's budget. */
export async function reconcileDirect(env: DEnv, limit = 1): Promise<number> {
  if (limit <= 0) return 0;
  const t60 = iso(Date.now() - 60_000), t300 = iso(Date.now() - 300_000), t20 = iso(Date.now() - 20_000), day = iso(Date.now() - 24 * 3600_000);
  // Verified payments whose delivery was interrupted need no LivePay call, so they never use the budget.
  const { results: stuck } = await env.DB.prepare(`SELECT id FROM direct_payments WHERE status='successful' AND needs_review=0 AND (credited_at IS NULL OR (purpose NOT IN ('gift','sms','gig','receipt','document') AND action_done_at IS NULL)) LIMIT 10`).all<{ id: string }>();
  for (const r of stuck) await refreshDirect(env, r.id);
  const { results } = await env.DB.prepare(
    `SELECT id FROM direct_payments WHERE
       (status='pending' AND created_at < ?1 AND ((check_count < 10 AND (last_checked_at IS NULL OR last_checked_at < ?2)) OR (check_count >= 10 AND (last_checked_at IS NULL OR last_checked_at < ?3))))
    OR (status='expired' AND expires_at > ?4 AND check_count < 60 AND (last_checked_at IS NULL OR last_checked_at < ?3))
     ORDER BY COALESCE(last_checked_at,'') ASC LIMIT ?5`,
  ).bind(t20, t60, t300, day, limit).all<{ id: string }>();
  for (const r of results) await refreshDirect(env, r.id);
  return results.length;
}

/** Webhook for a direct payment. Like the wallet flow, the webhook body is NOT trusted: LivePay is asked again. Returns null if the reference is not a direct payment. */
export async function processDirectWebhook(env: DEnv, reference: string, eventId: string): Promise<{ status: number; body: object } | null> {
  const db = env.DB;
  const p = await db.prepare(`SELECT id FROM direct_payments WHERE reference=?`).bind(reference).first<{ id: string }>();
  if (!p) return null;
  const before = await getRow(db, p.id);
  const after = await refreshDirect(env, p.id);
  const verified = after && (after.check_count > (before?.check_count ?? 0) || after.status !== before?.status);
  if (!verified) { await db.prepare(`UPDATE payment_webhook_events SET outcome='error' WHERE id=?`).bind(eventId).run(); return { status: 500, body: { error: 'verification unavailable' } }; }
  await db.prepare(`UPDATE payment_webhook_events SET outcome='processed' WHERE id=?`).bind(eventId).run();
  return { status: 200, body: { received: true } };
}
