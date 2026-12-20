import { grantReward } from '../lib/rewards';
import { notify } from '../lib/notify';
import { utcDay, type CampaignSettings } from './config';

const iso = () => new Date().toISOString();

/**
 * A referral pays only after the referred account (1) verified its email and (2) completed N real tasks.
 * Same-network signups are HELD for admin review, never auto-paid and never auto-rejected (mobile carriers share IPs).
 */
export async function maybeQualifyReferral(db: D1Database, referredId: string, s: CampaignSettings): Promise<string> {
  const r = await db.prepare(
    `SELECT r.referrer_id, d.email_verified_at d_verified, d.signup_ip_hash d_ip, u.signup_ip_hash u_ip, u.status u_status, u.email_verified_at u_verified
     FROM referrals r JOIN users d ON d.id=r.referred_id JOIN users u ON u.id=r.referrer_id WHERE r.referred_id=? AND r.status='pending'`,
  ).bind(referredId).first<any>();
  if (!r) return 'none';
  if (!r.d_verified || !r.u_verified || r.u_status !== 'active') return 'ineligible';

  const done = await db.prepare(`SELECT COUNT(*) n FROM campaign_participations WHERE user_id=? AND status='verified'`).bind(referredId).first<{ n: number }>();
  if ((done?.n ?? 0) < s.referral_min_completions) return 'waiting';

  if (r.d_ip && r.u_ip && r.d_ip === r.u_ip) {
    const flagged = await db.prepare(`SELECT 1 FROM fraud_flags WHERE user_id=? AND kind='referral_same_network'`).bind(referredId).first();
    if (!flagged) await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), referredId, 'referral_same_network', 'medium', JSON.stringify({ referrerId: r.referrer_id }), iso()).run();
    return 'held';
  }
  const today = await db.prepare(`SELECT COUNT(*) n FROM referrals WHERE referrer_id=? AND status IN ('qualified','rewarded') AND qualified_at >= ?`)
    .bind(r.referrer_id, utcDay() + 'T00:00:00.000Z').first<{ n: number }>();
  if ((today?.n ?? 0) >= s.referral_daily_cap) return 'daily_cap';
  return claimAndPay(db, referredId);
}

async function claimAndPay(db: D1Database, referredId: string): Promise<string> {
  const claim = await db.prepare(`UPDATE referrals SET status='qualified', qualified_at=? WHERE referred_id=? AND status='pending'`).bind(iso(), referredId).run();
  if (!claim.meta.changes) return 'already';
  return finalizeReferralReward(db, referredId);
}

/** Idempotent: safe to retry from cron if a crash happened between 'qualified' and the payout. */
export async function finalizeReferralReward(db: D1Database, referredId: string): Promise<string> {
  const r = await db.prepare(`SELECT referrer_id FROM referrals WHERE referred_id=? AND status='qualified'`).bind(referredId).first<{ referrer_id: string }>();
  if (!r) return 'none';
  const res = await grantReward(db, { userId: r.referrer_id, ruleKey: 'referral', uniqueId: referredId, description: 'Referral reward' });
  if (res === 'granted' || res === 'duplicate') {
    await db.prepare(`UPDATE referrals SET status='rewarded', reward_tx_id=(SELECT id FROM coin_transactions WHERE reference='reward:referral:' || ?1) WHERE referred_id=?1 AND status='qualified'`).bind(referredId).run();
    return 'rewarded';
  }
  return res;   // 'inactive' etc.: stays qualified and is retried
}

export async function retryQualifiedReferrals(db: D1Database, limit = 25): Promise<number> {
  const { results } = await db.prepare(`SELECT referred_id FROM referrals WHERE status='qualified' LIMIT ?`).bind(limit).all<{ referred_id: string }>();
  for (const r of results) await finalizeReferralReward(db, r.referred_id);
  return results.length;
}

/** Admin decision on a held referral. */
export async function decideReferral(db: D1Database, referredId: string, approve: boolean): Promise<boolean> {
  if (!approve) {
    const r = await db.prepare(`UPDATE referrals SET status='rejected' WHERE referred_id=? AND status='pending'`).bind(referredId).run();
    return r.meta.changes > 0;
  }
  const claim = await db.prepare(`UPDATE referrals SET status='qualified', qualified_at=? WHERE referred_id=? AND status='pending'`).bind(iso(), referredId).run();
  if (!claim.meta.changes) return false;
  await finalizeReferralReward(db, referredId);
  const r = await db.prepare(`SELECT referrer_id FROM referrals WHERE referred_id=?`).bind(referredId).first<{ referrer_id: string }>();
  if (r) await notify(db, r.referrer_id, 'referral_reward', 'Referral approved', 'A referral you made was approved and rewarded.');
  return true;
}
