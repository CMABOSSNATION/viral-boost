import { notify } from '../lib/notify';
import { uniqueNow } from '../lib/time';

/** Hidden internal plan that order payments are recorded against (see migration 0012). */
export const ORDER_PLAN_ID = 'plan_order';

const iso = (d = Date.now()) => new Date(d).toISOString();
const LEDGER_CREDIT = `INSERT OR IGNORE INTO money_ledger (id,user_id,amount_ugx,type,reference,description,created_at)`;
const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

/**
 * A buyer's payment was VERIFIED with LivePay (caller guarantees this). Mark the order paid and hold the money,
 * or, if the item can no longer be sold (someone else paid first, it was removed...), refund the buyer to their earnings wallet.
 * Atomic and idempotent: payments.credited_at is the once-only marker.
 */
export async function fulfillOrderPayment(db: D1Database, p: { id: string; user_id: string; amount_ugx: number }, providerStatus: string): Promise<'paid' | 'refunded' | 'already' | 'not_eligible'> {
  const o = await db.prepare(`SELECT * FROM orders WHERE payment_id=?`).bind(p.id).first<any>();
  if (!o) {
    await db.prepare(`UPDATE payments SET needs_review=1, review_note='order payment has no order', updated_at=? WHERE id=?`).bind(iso(), p.id).run();
    return 'not_eligible';
  }
  const pay = await db.prepare(`SELECT credited_at FROM payments WHERE id=?`).bind(p.id).first<{ credited_at: string | null }>();
  if (pay?.credited_at) return 'already';
  if (!['awaiting_payment', 'cancelled'].includes(o.status)) return 'already';

  const now = uniqueNow();
  const l = await db.prepare(`SELECT status FROM listings WHERE id=?`).bind(o.listing_id).first<{ status: string }>();
  const clash = await db.prepare(`SELECT 1 FROM orders WHERE listing_id=? AND id<>? AND status IN ('paid','completed','disputed') LIMIT 1`).bind(o.listing_id, o.id).first();
  const markPaid = db.prepare(`UPDATE payments SET status='successful', provider_status=?3, credited_at=?2, updated_at=?2
                               WHERE id=?1 AND credited_at IS NULL AND status IN ('pending','expired','successful')`).bind(p.id, now, providerStatus);

  if (clash || !l || l.status !== 'active') {
    // Cannot honour it: give the money back inside the app.
    const res = await db.batch([
      markPaid,
      db.prepare(`UPDATE orders SET status='refunded', completed_at=?2, resolved_by='system', resolution_note='Item was no longer available' WHERE id=?1 AND status IN ('awaiting_payment','cancelled')`).bind(o.id, now),
      db.prepare(`${LEDGER_CREDIT} SELECT ?2, o.buyer_id, o.price_ugx, 'refund', 'refund:'||o.id, 'Refund: '||o.title, ?3 FROM orders o WHERE o.id=?1 AND o.status='refunded'`).bind(o.id, crypto.randomUUID(), iso()),
    ]);
    if (res[0].meta.changes === 1) {
      await notify(db, o.buyer_id, 'order_refunded', 'Item no longer available', `"${o.title}" was sold or removed. ${ugx(o.price_ugx)} was added to your earnings wallet.`);
      return 'refunded';
    }
    return 'already';
  }

  const days = Number((await db.prepare(`SELECT value FROM platform_settings WHERE key='market_auto_release_days'`).first<{ value: string }>())?.value ?? 7) || 7;
  const res = await db.batch([
    markPaid,
    db.prepare(`UPDATE orders SET status='paid', paid_at=?2, auto_release_at=?3 WHERE id=?1 AND status IN ('awaiting_payment','cancelled')`).bind(o.id, now, iso(Date.now() + days * 86400_000)),
    db.prepare(`UPDATE listings SET status='sold', reserved_until=NULL, updated_at=?2 WHERE id=?1 AND status='active'`).bind(o.listing_id, now),
  ]);
  if (res[0].meta.changes !== 1) return 'already';
  await notify(db, o.buyer_id, 'order_paid', 'Payment received', `Your payment for "${o.title}" is held safely. Arrange delivery with the seller, then tap "I received it".`);
  await notify(db, o.seller_id, 'order_new', 'You made a sale!', `"${o.title}" was bought for ${ugx(o.price_ugx)}. Deliver it, and you will be paid when the buyer confirms.`);
  return 'paid';
}

/** The buyer's payment failed or was cancelled: free the item again. */
export async function cancelOrderForPayment(db: D1Database, paymentId: string) {
  const o = await db.prepare(`SELECT id, listing_id FROM orders WHERE payment_id=? AND status='awaiting_payment'`).bind(paymentId).first<{ id: string; listing_id: string }>();
  if (!o) return;
  await db.batch([
    db.prepare(`UPDATE orders SET status='cancelled' WHERE id=? AND status='awaiting_payment'`).bind(o.id),
    db.prepare(`UPDATE listings SET reserved_until=NULL WHERE id=?`).bind(o.listing_id),
  ]);
}

/** Pay the seller (buyer confirmed, auto-release, or admin decision). The seller's credit is in the SAME transaction as the status change. */
export async function releaseOrder(db: D1Database, id: string, by: 'buyer' | 'auto' | 'admin', note?: string): Promise<boolean> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE orders SET status='completed', completed_at=?2, resolved_by=?3, resolution_note=COALESCE(?4,resolution_note) WHERE id=?1 AND status IN ('paid','disputed')`).bind(id, now, by, note ?? null),
    db.prepare(`${LEDGER_CREDIT} SELECT ?2, o.seller_id, o.seller_amount_ugx, 'sale', 'sale:'||o.id, 'Sale: '||o.title, ?3 FROM orders o WHERE o.id=?1 AND o.status='completed'`).bind(id, crypto.randomUUID(), now),
  ]);
  if (res[0].meta.changes !== 1) return false;
  const o = await db.prepare(`SELECT seller_id, buyer_id, title, seller_amount_ugx FROM orders WHERE id=?`).bind(id).first<any>();
  if (o) {
    await notify(db, o.seller_id, 'order_completed', 'You have been paid', `${ugx(o.seller_amount_ugx)} for "${o.title}" is now in your earnings wallet.`);
    if (by !== 'buyer') await notify(db, o.buyer_id, 'order_completed', 'Order completed', `Your order "${o.title}" was completed.`);
  }
  return true;
}

/** Give the buyer their money back as UGX in their earnings wallet (admin decision). The item goes back on sale. */
export async function refundOrder(db: D1Database, id: string, note?: string): Promise<boolean> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE orders SET status='refunded', completed_at=?2, resolved_by='admin', resolution_note=COALESCE(?3,resolution_note) WHERE id=?1 AND status IN ('paid','disputed')`).bind(id, now, note ?? null),
    db.prepare(`${LEDGER_CREDIT} SELECT ?2, o.buyer_id, o.price_ugx, 'refund', 'refund:'||o.id, 'Refund: '||o.title, ?3 FROM orders o WHERE o.id=?1 AND o.status='refunded'`).bind(id, crypto.randomUUID(), now),
    db.prepare(`UPDATE listings SET status='active', updated_at=?2 WHERE id=(SELECT listing_id FROM orders WHERE id=?1 AND status='refunded') AND status='sold'`).bind(id, now),
  ]);
  if (res[0].meta.changes !== 1) return false;
  const o = await db.prepare(`SELECT buyer_id, seller_id, title, price_ugx FROM orders WHERE id=?`).bind(id).first<any>();
  if (o) {
    await notify(db, o.buyer_id, 'order_refunded', 'Order refunded', `${ugx(o.price_ugx)} for "${o.title}" was added to your earnings wallet.`);
    await notify(db, o.seller_id, 'order_refunded', 'Order refunded to the buyer', `The order for "${o.title}" was refunded after review.`);
  }
  return true;
}

/** Cron: pay sellers whose buyers never answered, and tidy abandoned checkouts. */
export async function releaseDueOrders(db: D1Database) {
  const now = iso();
  const { results } = await db.prepare(`SELECT id FROM orders WHERE status='paid' AND auto_release_at IS NOT NULL AND auto_release_at <= ? LIMIT 25`).bind(now).all<{ id: string }>();
  for (const r of results) await releaseOrder(db, r.id, 'auto');
  // Checkouts nobody completed. A late successful payment can still revive them (see fulfillOrderPayment).
  await db.prepare(`UPDATE orders SET status='cancelled' WHERE status='awaiting_payment' AND created_at < ?`).bind(iso(Date.now() - 45 * 60_000)).run();
  return results.length;
}
