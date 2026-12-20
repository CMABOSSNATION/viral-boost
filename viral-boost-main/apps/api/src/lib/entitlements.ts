import { notify } from './notify';

export interface Limits { maxOpenCampaigns: number; analytics: 'basic' | 'advanced'; exportCsv: boolean; priorityReview: boolean }
export interface Entitlements { planId: string | null; name: string; tier: string; limits: Limits; expiresAt: string | null }

const FALLBACK: Limits = { maxOpenCampaigns: 3, analytics: 'basic', exportCsv: false, priorityReview: false };

/** What a user is entitled to right now: their highest-tier active, in-date subscription, else the Free plan. */
export async function getEntitlements(db: D1Database, userId: string): Promise<Entitlements> {
  const now = new Date().toISOString();
  const row = await db.prepare(
    `SELECT sp.id plan_id, sp.name, sp.tier, sp.limits, s.current_period_end FROM subscriptions s JOIN subscription_plans sp ON sp.id = s.plan_id
     WHERE s.user_id=?1 AND s.status='active' AND s.current_period_start <= ?2 AND s.current_period_end > ?2
     ORDER BY CASE sp.tier WHEN 'agency' THEN 3 WHEN 'business' THEN 2 WHEN 'creator' THEN 1 ELSE 0 END DESC, s.current_period_end DESC LIMIT 1`,
  ).bind(userId, now).first<any>();
  if (row) return { planId: row.plan_id, name: row.name, tier: row.tier, limits: parse(row.limits), expiresAt: row.current_period_end };
  const free = await db.prepare(`SELECT id, name, tier, limits FROM subscription_plans WHERE tier='free' AND is_active=1 LIMIT 1`).first<any>();
  return { planId: free?.id ?? null, name: free?.name ?? 'Free', tier: 'free', limits: parse(free?.limits), expiresAt: null };
}

function parse(json: string | undefined): Limits {
  try { return { ...FALLBACK, ...JSON.parse(json ?? '{}') }; } catch { return FALLBACK; }
}

/** Cron: close subscriptions whose paid period has ended. */
export async function expireSubscriptions(db: D1Database): Promise<number> {
  const now = new Date().toISOString();
  const { results } = await db.prepare(
    `SELECT s.id, s.user_id, sp.name FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id WHERE s.status='active' AND s.current_period_end <= ? LIMIT 100`,
  ).bind(now).all<{ id: string; user_id: string; name: string }>();
  let n = 0;
  for (const s of results) {
    const r = await db.prepare(`UPDATE subscriptions SET status='expired', updated_at=? WHERE id=? AND status='active'`).bind(now, s.id).run();
    if (r.meta.changes) { n++; await notify(db, s.user_id, 'subscription_update', 'Subscription ended', `Your ${s.name} plan has ended. You are back on the Free plan. Renew any time from Plans.`); }
  }
  return n;
}
