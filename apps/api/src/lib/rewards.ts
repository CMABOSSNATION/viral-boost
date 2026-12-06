import { applyLedger } from './wallet';
import { notify } from './notify';

export type RewardResult = 'granted' | 'duplicate' | 'inactive' | 'daily_cap' | 'unknown_rule';

/**
 * The ONLY way activity rewards are paid. Amount and caps come from reward_rules (admin-editable), never from the caller.
 * `uniqueId` makes the grant idempotent (e.g. participation id, referred user id): same id -> 'duplicate', no second credit.
 * Known limit: the daily cap is checked before the write, so two simultaneous grants can overshoot it by one.
 * Per-task uniqueness (campaign_participations UNIQUE) is what hard-stops abuse; the cap is a second layer.
 */
export async function grantReward(db: D1Database, a: {
  userId: string; ruleKey: string; uniqueId: string; campaignId?: string; description?: string;
}): Promise<RewardResult> {
  const rule = await db.prepare(`SELECT label, coins, is_active, daily_cap FROM reward_rules WHERE key=?`)
    .bind(a.ruleKey).first<{ label: string; coins: number; is_active: number; daily_cap: number | null }>();
  if (!rule) return 'unknown_rule';
  if (!rule.is_active || rule.coins <= 0) return 'inactive';

  if (rule.daily_cap) {
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    const n = await db.prepare(
      `SELECT COUNT(*) AS n FROM coin_transactions WHERE user_id=? AND reference LIKE ? AND created_at >= ?`,
    ).bind(a.userId, `reward:${a.ruleKey}:%`, dayStart.toISOString()).first<{ n: number }>();
    if ((n?.n ?? 0) >= rule.daily_cap) return 'daily_cap';
  }

  const r = await applyLedger(db, {
    userId: a.userId, type: 'reward', amount: rule.coins, reference: `reward:${a.ruleKey}:${a.uniqueId}`,
    description: a.description ?? rule.label, campaignId: a.campaignId,
  });
  if (r === 'applied') {
    await notify(db, a.userId, 'money_received', 'Money received', `You earned UGX ${rule.coins.toLocaleString('en-US')}: ${rule.label}.`);
    return 'granted';
  }
  return 'duplicate';
}

/** Read-only: would a grant for this rule go through right now? Used to refuse a task BEFORE the user spends time on it. */
export async function rewardPreview(db: D1Database, userId: string, ruleKey: string): Promise<{ coins: number; available: boolean; reason?: 'inactive' | 'daily_cap' }> {
  const rule = await db.prepare(`SELECT coins, is_active, daily_cap FROM reward_rules WHERE key=?`).bind(ruleKey).first<{ coins: number; is_active: number; daily_cap: number | null }>();
  if (!rule || !rule.is_active || rule.coins <= 0) return { coins: rule?.coins ?? 0, available: false, reason: 'inactive' };
  if (rule.daily_cap) {
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM coin_transactions WHERE user_id=? AND reference LIKE ? AND created_at >= ?`)
      .bind(userId, `reward:${ruleKey}:%`, dayStart.toISOString()).first<{ n: number }>();
    if ((n?.n ?? 0) >= rule.daily_cap) return { coins: rule.coins, available: false, reason: 'daily_cap' };
  }
  return { coins: rule.coins, available: true };
}
