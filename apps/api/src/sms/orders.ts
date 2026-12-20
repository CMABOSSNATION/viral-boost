import { applyLedger } from '../lib/wallet';
import { getSetting } from '../lib/settings';
import { rateLimit } from '../lib/ratelimit';
import { notify } from '../lib/notify';
import { randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { egoSend, egoConfigured, type EgoEnv } from './egosms';
import { buildMessage, cleanBody, hasLink, looksLikeScam, normalizeMsisdn, parseRecipients, segmentInfo } from './encode';

/**
 * Bulk SMS. The price and the recipient count are fixed by the SERVER when the order is made. The message is sent only after the order is PAID
 * (from the wallet, or from mobile money once LivePay has confirmed it). A message is never sent twice: if EgoSMS does not answer clearly,
 * the batch is marked "unknown" and a person checks it, instead of risking a second send. Messages that were definitely not sent are refunded.
 */
export type SmsEnv = EgoEnv & { DB: D1Database };
export class SmsError extends Error { constructor(public status: number, message: string) { super(message); } }

export const SMS_GUEST_MAX = 200;       // people we cannot identify
export const SMS_MEMBER_MAX = 5000;
export const SMS_MIN_TOTAL_UGX = 500;
const CHUNK = 1000;                     // EgoSMS: at most 1000 messages per request
const iso = (d = Date.now()) => new Date(d).toISOString();
const enc = new TextEncoder();

export interface SmsOrder {
  id: string; user_id: string | null; guest_token_hash: string | null; ip_hash: string | null; sender_id: string; message: string; encoding: 'GSM7' | 'UCS2'; segments: number;
  recipient_count: number; invalid_count: number; duplicate_count: number; unit_price_ugx: number; total_ugx: number; status: string; pay_method: string | null; payment_id: string | null;
  paid_at: string | null; sent_at: string | null; provider_cost: number | null; failure_reason: string | null; refund_ugx: number; refund_done_at: string | null;
  idempotency_key: string | null; expires_at: string; created_at: string; updated_at: string;
}

export async function smsSettings(db: D1Database) {
  const [enabled, unit, sender] = await Promise.all([getSetting<boolean>(db, 'sms_enabled', true), getSetting<number>(db, 'sms_price_ugx', 50), getSetting<string>(db, 'sms_sender_id', 'EgoSMS')]);
  return { enabled, unitUgx: Number.isInteger(unit) && unit > 0 ? unit : 50, sender: /^[A-Za-z0-9]{3,11}$/.test(sender) ? sender : 'EgoSMS' };
}

export interface ComposeInput { recipients: string; message: string; business: string; contact: string; optOut: boolean; member: boolean }
/** Everything the customer needs to see before paying. Never writes anything. */
export async function buildQuote(db: D1Database, i: ComposeInput) {
  const body = cleanBody(String(i.message ?? ''));
  if (body.length < 2) throw new SmsError(400, 'Write your message');
  if (body.length > 1000) throw new SmsError(400, 'The message is too long');
  const business = String(i.business ?? '').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N} .&'-]{2,30}$/u.test(business)) throw new SmsError(400, 'Enter your business or sender name (2 to 30 letters or numbers)');
  const c = normalizeMsisdn(String(i.contact ?? ''));
  if (!c) throw new SmsError(400, 'Enter a contact number people can call (a Uganda mobile number, e.g. 0771234567)');
  const contact = '0' + c.slice(3);
  if (!i.member && hasLink(body)) throw new SmsError(400, 'Messages sent without an account cannot contain links. Remove the link, or create a free account to include one.');
  const message = buildMessage(body, business, contact, !!i.optOut);
  if (looksLikeScam(message)) throw new SmsError(400, 'This message looks like a scam or fraud message and cannot be sent.');
  const seg = segmentInfo(message);
  if (seg.segments < 1 || seg.segments > 6) throw new SmsError(400, 'The message is too long. The most we send is 6 parts (about 900 plain characters, or 400 with emoji).');
  const p = parseRecipients(String(i.recipients ?? ''));
  if (p.valid.length === 0) throw new SmsError(400, 'No valid Uganda mobile numbers found. Use numbers like 0771234567.');
  const max = i.member ? SMS_MEMBER_MAX : SMS_GUEST_MAX;
  if (p.valid.length > max) throw new SmsError(400, `You can send to ${max.toLocaleString('en-US')} numbers at a time${i.member ? '' : ' without an account. Sign up to send to more'}.`);
  const s = await smsSettings(db);
  const total = p.valid.length * seg.segments * s.unitUgx;
  if (total < SMS_MIN_TOTAL_UGX) throw new SmsError(400, `The smallest order is UGX ${SMS_MIN_TOTAL_UGX}. Add more recipients.`);
  return { message, seg, parsed: p, unitUgx: s.unitUgx, total, sender: s.sender, enabled: s.enabled };
}

const getOrder = (db: D1Database, id: string) => db.prepare(`SELECT * FROM sms_orders WHERE id=?`).bind(id).first<SmsOrder>();

export async function createOrder(env: SmsEnv, i: ComposeInput & { userId: string | null; ipHash: string; idempotencyKey?: string }): Promise<{ order: SmsOrder; guestToken?: string }> {
  const db = env.DB;
  const s = await smsSettings(db);
  if (!s.enabled || !egoConfigured(env)) throw new SmsError(503, 'Bulk SMS is not available right now. Please try again later.');
  if (!(await rateLimit(db, `sms:order:${i.ipHash}`, 12, 900)) || !(await rateLimit(db, `sms:orderd:${i.ipHash}`, 40, 86400))) throw new SmsError(429, 'Too many orders from this connection. Try again later.');
  if (i.idempotencyKey) {
    const ex = await db.prepare(`SELECT * FROM sms_orders WHERE COALESCE(user_id, ip_hash)=? AND idempotency_key=?`).bind(i.userId ?? i.ipHash, i.idempotencyKey).first<SmsOrder>();
    if (ex) return { order: ex };
  }
  const q = await buildQuote(db, { ...i, member: !!i.userId });
  const id = crypto.randomUUID(); const now = iso();
  const token = i.userId ? null : randomToken(32); const hash = token ? await sha256Hex(token) : null;
  const stmts = [db.prepare(
    `INSERT INTO sms_orders (id,user_id,guest_token_hash,ip_hash,sender_id,message,encoding,segments,recipient_count,invalid_count,duplicate_count,unit_price_ugx,total_ugx,status,idempotency_key,expires_at,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'awaiting_payment', ?,?,?,?)`,
  ).bind(id, i.userId, hash, i.ipHash, q.sender, q.message, q.seg.encoding, q.seg.segments, q.parsed.valid.length, q.parsed.invalidCount, q.parsed.duplicateCount, q.unitUgx, q.total, i.idempotencyKey ?? null, iso(Date.now() + 24 * 3600_000), now, now)];
  for (let k = 0; k * CHUNK < q.parsed.valid.length; k++) {
    const part = q.parsed.valid.slice(k * CHUNK, (k + 1) * CHUNK);
    stmts.push(db.prepare(`INSERT INTO sms_chunks (id,order_id,idx,recipients,recipient_n,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), id, k, JSON.stringify(part), part.length, now, now));
  }
  try { await db.batch(stmts); } catch (e: any) {
    if (String(e?.message).includes('UNIQUE') && i.idempotencyKey) { const ex = await db.prepare(`SELECT * FROM sms_orders WHERE COALESCE(user_id, ip_hash)=? AND idempotency_key=?`).bind(i.userId ?? i.ipHash, i.idempotencyKey).first<SmsOrder>(); if (ex) return { order: ex }; }
    throw e;
  }
  return { order: (await getOrder(db, id))!, guestToken: token ?? undefined };
}

export async function canSeeOrder(o: SmsOrder, who: { userId: string | null; token?: string | null }): Promise<boolean> {
  if (o.user_id) return who.userId === o.user_id;
  if (!o.guest_token_hash || !who.token || who.token.length > 100) return false;
  return timingSafeEqual(enc.encode(await sha256Hex(who.token)), enc.encode(o.guest_token_hash));
}

export const orderView = (o: SmsOrder) => ({
  id: o.id, status: o.status, senderId: o.sender_id, message: o.message, encoding: o.encoding, segments: o.segments, recipients: o.recipient_count, skipped: o.invalid_count + o.duplicate_count,
  unitPriceUgx: o.unit_price_ugx, totalUgx: o.total_ugx, payMethod: o.pay_method, createdAt: o.created_at, paidAt: o.paid_at, sentAt: o.sent_at,
  refundUgx: o.refund_ugx, refundDone: !!o.refund_done_at, note: o.failure_reason,
});

/** Pay an order from the member's wallet. Safe to repeat: the ledger reference is unique, so the wallet is charged once. */
export async function payWithWallet(env: SmsEnv, orderId: string, userId: string): Promise<SmsOrder> {
  const db = env.DB;
  if (!egoConfigured(env) || !(await smsSettings(db)).enabled) throw new SmsError(503, 'Bulk SMS is not available right now. Please try again later.');
  const o = await getOrder(db, orderId);
  if (!o || o.user_id !== userId) throw new SmsError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new SmsError(409, 'This order was already paid or has expired');
  if (Date.parse(o.expires_at) <= Date.now()) throw new SmsError(409, 'This order expired. Please make a new one.');
  if (await db.prepare(`SELECT 1 FROM direct_payments WHERE purpose='sms' AND target_id=? AND status='pending' AND expires_at>? LIMIT 1`).bind(orderId, iso()).first())
    throw new SmsError(409, 'A mobile money request is already waiting for this order. Approve it, or wait a few minutes.');
  const spent = await applyLedger(db, { userId, type: 'spend', amount: -o.total_ugx, reference: `sms:${orderId}`, description: `Bulk SMS to ${o.recipient_count} numbers` });
  if (spent === 'insufficient') throw new SmsError(402, 'Not enough money in your wallet.');
  const r = await db.prepare(`UPDATE sms_orders SET status='paid', pay_method='wallet', paid_at=?2, updated_at=?2 WHERE id=?1 AND status='awaiting_payment'`).bind(orderId, iso()).run();
  if (r.meta.changes !== 1 && spent === 'applied') {                      // the order changed under us (e.g. paid by mobile money at the same moment): give the wallet money back
    await applyLedger(db, { userId, type: 'refund', amount: o.total_ugx, reference: `smsdup:${orderId}`, description: 'Bulk SMS order already paid: refund' });
  }
  return (await getOrder(db, orderId))!;
}

// ───────────────────────── sending ─────────────────────────
/** Send every queued chunk of a PAID order. Each chunk is claimed first, so two workers can never send the same chunk. */
export async function sendSmsOrder(env: SmsEnv, orderId: string): Promise<void> {
  const db = env.DB;
  if (!egoConfigured(env)) return;                                          // stays "paid"; the cron sends it once the gateway is configured
  await db.prepare(`UPDATE sms_orders SET status='sending', updated_at=? WHERE id=? AND status='paid'`).bind(iso(), orderId).run();
  const o = await db.prepare(`SELECT * FROM sms_orders WHERE id=? AND status='sending'`).bind(orderId).first<SmsOrder>();
  if (!o) return;
  const { results: chunks } = await db.prepare(`SELECT id, recipients FROM sms_chunks WHERE order_id=? AND status='queued' ORDER BY idx`).bind(orderId).all<{ id: string; recipients: string }>();
  for (const ch of chunks) {
    const claim = await db.prepare(`UPDATE sms_chunks SET status='sending', claimed_at=?2, updated_at=?2 WHERE id=?1 AND status='queued'`).bind(ch.id, iso()).run();
    if (claim.meta.changes !== 1) continue;
    const numbers: string[] = JSON.parse(ch.recipients);
    const r = await egoSend(env, numbers.map((number) => ({ number, message: o.message, senderid: o.sender_id })));
    if (r.ok) await db.prepare(`UPDATE sms_chunks SET status='sent', followup_code=?2, provider_cost=?3, updated_at=?4 WHERE id=?1`).bind(ch.id, r.code, r.cost, iso()).run();
    else {
      if (r.sent === 'unknown') console.error('EgoSMS unclear answer', orderId, r.message); else console.error('EgoSMS refused', orderId, r.message);
      await db.prepare(`UPDATE sms_chunks SET status=?2, error=?3, updated_at=?4 WHERE id=?1`).bind(ch.id, r.sent === 'unknown' ? 'unknown' : 'failed', r.message, iso()).run();
    }
  }
  await finalizeOrder(db, orderId);
}

/** When no chunk is waiting any more: settle the order and refund what was definitely not sent. */
export async function finalizeOrder(db: D1Database, orderId: string): Promise<void> {
  const { results } = await db.prepare(`SELECT status, COUNT(*) c, COALESCE(SUM(recipient_n),0) r, COALESCE(SUM(provider_cost),0) cost FROM sms_chunks WHERE order_id=? GROUP BY status`).bind(orderId).all<{ status: string; c: number; r: number; cost: number }>();
  const by = (s: string) => results.find((x) => x.status === s);
  if (by('queued') || by('sending')) return;
  const o = await getOrder(db, orderId);
  if (!o || o.status !== 'sending') return;
  const failedN = by('failed')?.r ?? 0; const unknownN = by('unknown')?.r ?? 0; const sentN = by('sent')?.r ?? 0;
  const refund = failedN * o.segments * o.unit_price_ugx;
  const status = unknownN > 0 ? 'review' : failedN === 0 ? 'sent' : sentN === 0 ? 'failed' : 'partial';
  const note = unknownN > 0 ? 'EgoSMS did not answer clearly for part of this order. It was NOT sent again. An admin will check it.' : failedN > 0 ? 'The SMS gateway could not send some messages. You are being refunded for them.' : null;
  const done = await db.prepare(`UPDATE sms_orders SET status=?2, sent_at=?3, provider_cost=?4, failure_reason=?5, refund_ugx=?6, updated_at=?3 WHERE id=?1 AND status='sending'`)
    .bind(orderId, status, iso(), results.reduce((a, x) => a + x.cost, 0), note, refund).run();
  if (done.meta.changes !== 1) return;
  if (refund > 0 && o.user_id) {                                            // a member is refunded to the wallet at once
    const r = await applyLedger(db, { userId: o.user_id, type: 'refund', amount: refund, reference: `smsrefund:${orderId}`, description: 'Bulk SMS not sent: refund' });
    if (r !== 'insufficient') await db.prepare(`UPDATE sms_orders SET refund_done_at=? WHERE id=?`).bind(iso(), orderId).run();
  }                                                                         // someone with no account: refund_ugx stays owed, an admin pays it back by mobile money
  if (o.user_id) await notify(db, o.user_id, 'sms_' + status, status === 'sent' ? 'Bulk SMS sent' : 'Bulk SMS needs attention',
    status === 'sent' ? `Your message was handed to ${sentN.toLocaleString('en-US')} numbers.` : status === 'review' ? 'Part of your order is being checked. You will not be charged twice.' : `Some messages could not be sent. UGX ${refund.toLocaleString('en-US')} was refunded to your wallet.`);
}

/** Cron, every minute: send paid orders that are still waiting, close batches a stopped worker left half-way, expire unpaid orders. */
export async function reconcileSms(env: SmsEnv): Promise<void> {
  const db = env.DB; const now = iso();
  const { results: stuck } = await db.prepare(`SELECT id, order_id FROM sms_chunks WHERE status='sending' AND claimed_at < ?`).bind(iso(Date.now() - 4 * 60_000)).all<{ id: string; order_id: string }>();
  for (const s of stuck) {
    await db.prepare(`UPDATE sms_chunks SET status='unknown', error='worker stopped while sending', updated_at=? WHERE id=? AND status='sending'`).bind(now, s.id).run();   // never resend: it may have gone out
    await finalizeOrder(db, s.order_id);
  }
  const { results: paid } = await db.prepare(`SELECT id FROM sms_orders WHERE status='paid' AND paid_at < ? LIMIT 5`).bind(iso(Date.now() - 20_000)).all<{ id: string }>();
  for (const p of paid) await sendSmsOrder(env, p.id);
  await db.prepare(`UPDATE sms_orders SET status='expired', updated_at=?1 WHERE status='awaiting_payment' AND expires_at < ?1 AND NOT EXISTS (SELECT 1 FROM direct_payments d WHERE d.purpose='sms' AND d.target_id=sms_orders.id AND d.status IN ('pending','successful'))`).bind(now).run();
}

/** Daily-ish housekeeping: erase recipient numbers 30 days after sending, and drop unpaid orders' numbers after 2 days. */
export async function purgeSms(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`UPDATE sms_chunks SET recipients='[]' WHERE recipients<>'[]' AND order_id IN (SELECT id FROM sms_orders WHERE sent_at IS NOT NULL AND sent_at < ?)`).bind(iso(Date.now() - 30 * 86400_000)),
    db.prepare(`DELETE FROM sms_chunks WHERE order_id IN (SELECT id FROM sms_orders WHERE status IN ('expired','awaiting_payment','cancelled') AND created_at < ?)`).bind(iso(Date.now() - 2 * 86400_000)),
    db.prepare(`DELETE FROM sms_orders WHERE status IN ('expired','awaiting_payment','cancelled') AND created_at < ?`).bind(iso(Date.now() - 2 * 86400_000)),
  ]);
}
