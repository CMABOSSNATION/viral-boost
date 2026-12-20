import { notify } from '../lib/notify';
import { uniqueNow } from '../lib/time';
import { utcDay, type CampaignSettings } from './config';
import { maybeQualifyReferral } from './referrals';

export type ApproveResult = 'approved' | 'not_submitted' | 'cap';

/**
 * Pay a submitted like/follow/comment/share claim. Same atomic pattern as a normal completion: the first statement is the gate
 * (status must still be 'submitted'), every later statement hangs off it, and the coin transaction reference is unique, so a double
 * approval (advertiser tap + cron at the same moment) can only ever pay once.
 */
export async function approveSubmission(db: D1Database, participationId: string, s: CampaignSettings, reviewerId: string | null): Promise<ApproveResult> {
  const p = await db.prepare(
    `SELECT p.id, p.user_id, p.status, p.campaign_id, c.reward_per_completion reward, c.title FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=?`,
  ).bind(participationId).first<any>();
  if (!p || p.status !== 'submitted') return 'not_submitted';

  const dayStart = utcDay() + 'T00:00:00.000Z';
  const earned = await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM coin_transactions WHERE user_id=? AND type='reward' AND reference LIKE 'campaign:%' AND created_at >= ?`).bind(p.user_id, dayStart).first<{ s: number }>();
  if ((earned?.s ?? 0) + p.reward > s.daily_campaign_earn_cap) {
    // Over today's cap: try again just after UTC midnight instead of every minute.
    const next = new Date(Date.parse(dayStart) + 86400_000 + 60_000).toISOString();
    await db.prepare(`UPDATE campaign_participations SET review_due_at=? WHERE id=? AND status='submitted'`).bind(next, participationId).run();
    return 'cap';
  }

  const now = uniqueNow(), tx = crypto.randomUUID();
  const RES = `(SELECT reservation_id FROM campaign_participations WHERE id=?1)`;
  const res = await db.batch([
    db.prepare(`UPDATE campaign_participations SET status='verified', verified_at=?3, reviewed_by=?5 WHERE id=?1 AND user_id=?2 AND status='submitted'`).bind(participationId, p.user_id, now, tx, reviewerId),
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) VALUES (?2,0,?3)`).bind(participationId, p.user_id, now),
    db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                SELECT ?4, p.user_id, 'reward', c.reward_per_completion, w.balance, w.balance + c.reward_per_completion,
                       'campaign:' || c.id || ':user:' || p.user_id, 'Sponsored content: ' || c.title, c.id, ?3
                FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id JOIN wallets w ON w.user_id=p.user_id
                WHERE p.id=?1 AND p.status='verified' AND p.verified_at=?3 AND p.reward_tx_id IS NULL`).bind(participationId, p.user_id, now, tx),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?4), updated_at=?3
                WHERE user_id=?2 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?4)`).bind(participationId, p.user_id, now, tx),
    db.prepare(`UPDATE campaign_participations SET reward_tx_id=?4 WHERE id=?1 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?4)`).bind(participationId, p.user_id, now, tx),
    db.prepare(`UPDATE campaign_budget_reservations SET status='consumed'
                WHERE id=${RES} AND status='reserved' AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?1 AND reward_tx_id=?4)`).bind(participationId, p.user_id, now, tx),
    db.prepare(`UPDATE campaigns SET budget_reserved = budget_reserved - (SELECT amount FROM campaign_budget_reservations WHERE id=${RES}),
                                     budget_spent = budget_spent + (SELECT amount FROM campaign_budget_reservations WHERE id=${RES}), updated_at=?3
                WHERE id=(SELECT campaign_id FROM campaign_participations WHERE id=?1)
                  AND EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=${RES} AND status='consumed')
                  AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?1 AND reward_tx_id=?4)`).bind(participationId, p.user_id, now, tx),
    db.prepare(`INSERT INTO campaign_analytics (id,campaign_id,day,completions,spend)
                SELECT ?6, p.campaign_id, ?7, 1, (SELECT amount FROM campaign_budget_reservations WHERE id=p.reservation_id)
                FROM campaign_participations p WHERE p.id=?1 AND p.reward_tx_id=?4
                ON CONFLICT(campaign_id,day) DO UPDATE SET completions=completions+1, spend=spend+excluded.spend`).bind(participationId, p.user_id, now, tx, reviewerId, crypto.randomUUID(), utcDay()),
  ]);

  if (res[0].meta.changes !== 1) return 'not_submitted';      // another approval (or a rejection) won the race: it paid, we did not
  const done = await db.prepare(`SELECT 1 FROM campaign_participations WHERE id=? AND reward_tx_id=?`).bind(participationId, tx).first();
  if (!done) return 'not_submitted';
  await notify(db, p.user_id, 'money_received', 'Money received', `Your submission for "${p.title}" was approved: +UGX ${Number(p.reward).toLocaleString('en-US')}.`);
  try { await maybeQualifyReferral(db, p.user_id, s); } catch (e) { console.error('referral check failed', e); }
  return 'approved';
}

/** Reject a submission: nothing is paid, the reserved budget goes back to the campaign (or to the owner if it already ended). */
export async function rejectSubmission(db: D1Database, participationId: string, reviewerId: string, reason: string): Promise<'rejected' | 'not_submitted'> {
  const p = await db.prepare(
    `SELECT p.user_id, p.campaign_id, p.reservation_id, c.title, c.owner_id FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=? AND p.status='submitted'`,
  ).bind(participationId).first<any>();
  if (!p) return 'not_submitted';
  const now = uniqueNow(), tx = crypto.randomUUID();
  const res = await db.batch([
    db.prepare(`UPDATE campaign_participations SET status='rejected', reviewed_by=?2, reject_reason=?3 WHERE id=?1 AND status='submitted'`).bind(participationId, reviewerId, reason),
    db.prepare(`UPDATE campaign_budget_reservations SET status='released', released_at=?2
                WHERE id=?1 AND status='reserved' AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?3 AND status='rejected')`).bind(p.reservation_id, now, participationId),
    db.prepare(`UPDATE campaigns SET budget_reserved = budget_reserved - (SELECT amount FROM campaign_budget_reservations WHERE id=?1), updated_at=?3
                WHERE id=?2 AND EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=?1 AND released_at=?3)`).bind(p.reservation_id, p.campaign_id, now),
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) SELECT owner_id,0,?2 FROM campaigns WHERE id=?1 AND settled_at IS NOT NULL`).bind(p.campaign_id, now),
    db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                SELECT ?1, c.owner_id, 'refund', r.amount, w.balance, w.balance + r.amount, 'campaign:release:' || r.id, 'Campaign refund: rejected submission', c.id, ?4
                FROM campaign_budget_reservations r JOIN campaigns c ON c.id = r.campaign_id JOIN wallets w ON w.user_id = c.owner_id
                WHERE r.id=?2 AND r.released_at=?4 AND c.settled_at IS NOT NULL AND c.funded_at IS NOT NULL`).bind(tx, p.reservation_id, p.campaign_id, now),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?1), updated_at=?3
                WHERE user_id=(SELECT owner_id FROM campaigns WHERE id=?2) AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(tx, p.campaign_id, now),
  ]);
  if (res[0].meta.changes !== 1) return 'not_submitted';
  await notify(db, p.user_id, 'submission_rejected', 'Submission not approved', `Your submission for "${p.title}" was not approved. Reason: ${reason}. If you believe this is wrong, open Discover > My submissions and tap Dispute.`);
  await flagHarshAdvertiser(db, p.owner_id);
  return 'rejected';
}

/** An advertiser who rejects most submissions may be using review to get free engagement. Flag for an admin to look at (never automatic action). */
async function flagHarshAdvertiser(db: D1Database, ownerId: string) {
  try {
    const r = await db.prepare(
      `SELECT SUM(p.status='rejected') rej, COUNT(*) n FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id
       WHERE c.owner_id=? AND p.reviewed_by=c.owner_id AND p.status IN ('rejected','verified')`,
    ).bind(ownerId).first<{ rej: number; n: number }>();
    if (!r || r.n < 10 || r.rej / r.n <= 0.5) return;
    const open = await db.prepare(`SELECT 1 FROM fraud_flags WHERE user_id=? AND kind='advertiser_high_rejection' AND status='open'`).bind(ownerId).first();
    if (!open) await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), ownerId, 'advertiser_high_rejection', 'medium', JSON.stringify({ rejected: r.rej, decided: r.n }), new Date().toISOString()).run();
  } catch (e) { console.error('advertiser flag failed', e); }
}

/** Cron: pay every submission whose review window passed without a decision. */
export async function autoApproveDue(db: D1Database, s: CampaignSettings, limit = 40): Promise<number> {
  const { results } = await db.prepare(`SELECT id FROM campaign_participations WHERE status='submitted' AND review_due_at <= ? ORDER BY review_due_at LIMIT ?`)
    .bind(new Date().toISOString(), limit).all<{ id: string }>();
  let n = 0;
  for (const r of results) if ((await approveSubmission(db, r.id, s, null)) === 'approved') n++;
  return n;
}

/** A member disputes a rejection once, within 72 hours. This only queues it for an admin (Admin > Fraud flags); it never moves coins by itself. */
export async function disputeRejection(db: D1Database, participationId: string, userId: string): Promise<'ok' | 'not_found' | 'too_late'> {
  const p = await db.prepare(`SELECT campaign_id, submitted_at, reject_reason FROM campaign_participations WHERE id=? AND user_id=? AND status='rejected' AND disputed_at IS NULL`).bind(participationId, userId).first<any>();
  if (!p) return 'not_found';
  if (Date.now() - Date.parse(p.submitted_at) > 5 * 86400_000) return 'too_late';
  const r = await db.prepare(`UPDATE campaign_participations SET disputed_at=? WHERE id=? AND user_id=? AND status='rejected' AND disputed_at IS NULL`).bind(new Date().toISOString(), participationId, userId).run();
  if (!r.meta.changes) return 'not_found';
  await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), userId, 'submission_dispute', 'medium', JSON.stringify({ participationId, campaignId: p.campaign_id, reason: p.reject_reason }), new Date().toISOString()).run();
  return 'ok';
}
