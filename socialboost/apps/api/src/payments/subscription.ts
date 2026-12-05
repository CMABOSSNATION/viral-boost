import { uniqueNow } from '../lib/time';

export type FulfilOutcome = 'activated' | 'already' | 'not_eligible';

/**
 * Activate the plan a verified payment paid for, atomically and exactly once.
 *  - same plan already active  -> the new period is stacked after the current one ends
 *  - different plan active     -> the old plan is cancelled (no proration) and the new one starts now
 * `payments.credited_at` is the once-only marker; UNIQUE(subscriptions.payment_id) backs it at the database level.
 * CALLER MUST HAVE VERIFIED SUCCESS WITH THE PROVIDER BEFORE CALLING.
 */
export async function fulfillSubscription(db: D1Database, paymentId: string, providerStatus: string): Promise<FulfilOutcome> {
  const now = uniqueNow(); const subId = crypto.randomUUID();
  const real = new Date().toISOString();   // plan start uses the REAL clock; the unique marker may run a few ms ahead under bursts
  const START = `COALESCE((SELECT MAX(s.current_period_end) FROM subscriptions s
                            WHERE s.user_id = p.user_id AND s.plan_id = p.plan_id AND s.status = 'active' AND s.current_period_end > ?4), ?4)`;
  const res = await db.batch([
    db.prepare(`UPDATE payments SET status='successful', provider_status=?3, updated_at=?2
                WHERE id=?1 AND kind='subscription' AND status IN ('pending','expired')`).bind(paymentId, now, providerStatus),
    db.prepare(`UPDATE subscriptions SET status='cancelled', updated_at=?2
                WHERE status='active' AND user_id=(SELECT user_id FROM payments WHERE id=?1) AND plan_id <> (SELECT plan_id FROM payments WHERE id=?1)
                  AND EXISTS (SELECT 1 FROM payments WHERE id=?1 AND kind='subscription' AND status='successful' AND credited_at IS NULL)`).bind(paymentId, now),
    db.prepare(`INSERT OR IGNORE INTO subscriptions (id,user_id,plan_id,status,current_period_start,current_period_end,payment_id,created_at,updated_at)
                SELECT ?3, p.user_id, p.plan_id, 'active', ${START},
                       strftime('%Y-%m-%dT%H:%M:%fZ', ${START}, CASE sp.interval WHEN 'year' THEN '+365 days' ELSE '+30 days' END), p.id, ?2, ?2
                FROM payments p JOIN subscription_plans sp ON sp.id = p.plan_id
                WHERE p.id=?1 AND p.kind='subscription' AND p.status='successful' AND p.credited_at IS NULL`).bind(paymentId, now, subId, real),
    db.prepare(`UPDATE payments SET credited_at=?2, updated_at=?2
                WHERE id=?1 AND credited_at IS NULL AND EXISTS (SELECT 1 FROM subscriptions WHERE payment_id=?1)`).bind(paymentId, now),
  ]);
  if (res[3].meta.changes === 1) return 'activated';
  const p = await db.prepare(`SELECT credited_at FROM payments WHERE id=?`).bind(paymentId).first<{ credited_at: string | null }>();
  return p?.credited_at ? 'already' : 'not_eligible';
}
