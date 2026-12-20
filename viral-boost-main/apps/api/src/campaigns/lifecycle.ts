import { notify } from '../lib/notify';
import { uniqueNow } from '../lib/time';

const iso = () => new Date().toISOString();
const REM = '(c.budget_total - c.budget_spent - c.budget_reserved)';

/**
 * Escrow the campaign budget from the owner's wallet and move draft -> pending_approval, atomically.
 * The status flip itself is conditional on the wallet covering the budget, so an unfunded campaign can never be queued.
 */
export async function submitCampaign(db: D1Database, id: string, ownerId: string): Promise<'submitted' | 'not_draft' | 'insufficient'> {
  const now = uniqueNow(); const tx = crypto.randomUUID();
  const res = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) VALUES (?1,0,?2)`).bind(ownerId, now),
    db.prepare(`UPDATE campaigns SET status='pending_approval', funded_at=?3, updated_at=?3
                WHERE id=?1 AND owner_id=?2 AND status='draft' AND funded_at IS NULL
                  AND (SELECT balance FROM wallets WHERE user_id=?2) >= budget_total`).bind(id, ownerId, now),
    db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                SELECT ?1, c.owner_id, 'spend', -c.budget_total, w.balance, w.balance - c.budget_total,
                       'campaign:fund:' || c.id, 'Campaign budget: ' || c.title, c.id, ?3
                FROM campaigns c JOIN wallets w ON w.user_id = c.owner_id WHERE c.id=?2 AND c.funded_at=?3`).bind(tx, id, now),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?1), updated_at=?3
                WHERE user_id=?2 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(tx, ownerId, now),
  ]);
  if (res[1].meta.changes === 1) return 'submitted';          // the status flip is the proof, not a timestamp
  const c = await db.prepare(`SELECT status FROM campaigns WHERE id=? AND owner_id=?`).bind(id, ownerId).first<{ status: string }>();
  return c?.status === 'draft' ? 'insufficient' : 'not_draft';
}

/**
 * Move a campaign to a FINAL state exactly once and refund the unspent, unreserved budget in the same transaction.
 * `settled_at` is both the once-only guard and the proof that this batch performed the refund.
 */
export async function settleCampaign(db: D1Database, id: string, to: 'cancelled' | 'rejected' | 'completed', o: {
  from: string[]; ownerId?: string; reviewerId?: string; reason?: string;
}): Promise<'settled' | 'not_allowed'> {
  const now = uniqueNow(); const tx = crypto.randomUUID();
  const from = o.from.map((s) => `'${s.replace(/[^a-z_]/g, '')}'`).join(',');   // constants from our code, sanitised anyway
  const res = await db.batch([
    db.prepare(`UPDATE campaigns SET status=?2, settled_at=?3, updated_at=?3,
                  rejection_reason=COALESCE(?4,rejection_reason), reviewed_by=COALESCE(?5,reviewed_by),
                  reviewed_at=CASE WHEN ?5 IS NULL THEN reviewed_at ELSE ?3 END
                WHERE id=?1 AND settled_at IS NULL AND status IN (${from}) AND (?6 IS NULL OR owner_id=?6)`)
      .bind(id, to, now, o.reason ?? null, o.reviewerId ?? null, o.ownerId ?? null),
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) SELECT owner_id, 0, ?2 FROM campaigns WHERE id=?1`).bind(id, now),
    db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                SELECT ?1, c.owner_id, 'refund', ${REM}, w.balance, w.balance + ${REM},
                       'campaign:refund:' || c.id, 'Campaign refund: ' || c.title, c.id, ?3
                FROM campaigns c JOIN wallets w ON w.user_id = c.owner_id
                WHERE c.id=?2 AND c.settled_at=?3 AND c.funded_at IS NOT NULL AND ${REM} > 0`).bind(tx, id, now),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?1), updated_at=?3
                WHERE user_id=(SELECT owner_id FROM campaigns WHERE id=?2) AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(tx, id, now),
  ]);
  if (res[0].meta.changes !== 1) return 'not_allowed';
  const c = await db.prepare(`SELECT owner_id, title FROM campaigns WHERE id=?`).bind(id).first<{ owner_id: string; title: string }>();
  if (!c) return 'not_allowed';
  const msg = { cancelled: 'was cancelled', rejected: 'was not approved', completed: 'has completed' }[to];
  await notify(db, c.owner_id, to === 'completed' ? 'campaign_completed' : to === 'rejected' ? 'campaign_rejected' : 'campaign_cancelled',
    `Campaign ${msg}`, `"${c.title}" ${msg}.${to === 'rejected' && o.reason ? ' Reason: ' + o.reason + '.' : ''} Any unused budget was returned to your wallet.`);
  return 'settled';
}

/** Admin approval: pending_approval -> active (once). */
export async function approveCampaign(db: D1Database, id: string, reviewerId: string): Promise<boolean> {
  const now = iso();
  const r = await db.prepare(`UPDATE campaigns SET status='active', reviewed_by=?2, reviewed_at=?3, updated_at=?3 WHERE id=?1 AND status='pending_approval' AND funded_at IS NOT NULL`)
    .bind(id, reviewerId, now).run();
  if (!r.meta.changes) return false;
  const c = await db.prepare(`SELECT owner_id,title FROM campaigns WHERE id=?`).bind(id).first<{ owner_id: string; title: string }>();
  if (c) await notify(db, c.owner_id, 'campaign_approved', 'Campaign approved', `"${c.title}" is now live in the marketplace.`);
  return true;
}

/**
 * Release stale in-progress participations so their reserved budget returns to the campaign.
 * If the campaign is already settled, the released amount is refunded to the owner in the same transaction.
 */
export async function expireStaleParticipations(db: D1Database, windowMinutes: number, limit = 50): Promise<number> {
  const cutoff = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const { results } = await db.prepare(
    `SELECT id, campaign_id, reservation_id FROM campaign_participations WHERE status='started' AND started_at < ? LIMIT ?`,
  ).bind(cutoff, limit).all<{ id: string; campaign_id: string; reservation_id: string }>();
  for (const p of results) {
    const now = uniqueNow(); const tx = crypto.randomUUID();
    await db.batch([
      db.prepare(`UPDATE campaign_participations SET status='expired' WHERE id=?1 AND status='started'`).bind(p.id),
      db.prepare(`UPDATE campaign_budget_reservations SET status='released', released_at=?2
                  WHERE id=?1 AND status='reserved' AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?3 AND status='expired')`).bind(p.reservation_id, now, p.id),
      db.prepare(`UPDATE campaigns SET budget_reserved = budget_reserved - (SELECT amount FROM campaign_budget_reservations WHERE id=?1), updated_at=?3
                  WHERE id=?2 AND EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=?1 AND released_at=?3)`).bind(p.reservation_id, p.campaign_id, now),
      db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) SELECT owner_id,0,?2 FROM campaigns WHERE id=?1 AND settled_at IS NOT NULL`).bind(p.campaign_id, now),
      db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                  SELECT ?1, c.owner_id, 'refund', r.amount, w.balance, w.balance + r.amount, 'campaign:release:' || r.id, 'Campaign refund: unused reservation', c.id, ?4
                  FROM campaign_budget_reservations r JOIN campaigns c ON c.id = r.campaign_id JOIN wallets w ON w.user_id = c.owner_id
                  WHERE r.id=?2 AND r.released_at=?4 AND c.settled_at IS NOT NULL AND c.funded_at IS NOT NULL`).bind(tx, p.reservation_id, p.campaign_id, now),
      db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?1), updated_at=?3
                  WHERE user_id=(SELECT owner_id FROM campaigns WHERE id=?2) AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(tx, p.campaign_id, now),
    ]);
  }
  return results.length;
}

/** Cron: finish campaigns whose end date passed or whose budget can't fund another completion. */
export async function autoSettleCampaigns(db: D1Database, limit = 50): Promise<number> {
  const now = iso();
  const { results } = await db.prepare(
    `SELECT c.id FROM campaigns c WHERE c.settled_at IS NULL AND c.status IN ('active','paused') AND (
        (c.ends_at IS NOT NULL AND c.ends_at < ?1)
     OR (c.status='active' AND c.budget_reserved = 0 AND ${REM} < c.cost_per_completion)) LIMIT ?2`,
  ).bind(now, limit).all<{ id: string }>();
  let n = 0;
  for (const c of results) if ((await settleCampaign(db, c.id, 'completed', { from: ['active', 'paused'] })) === 'settled') n++;
  return n;
}
