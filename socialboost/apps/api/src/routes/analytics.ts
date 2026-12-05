import { Hono } from 'hono';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { getEntitlements } from '../lib/entitlements';
import { csvResponse } from '../lib/csv';
import { audit } from '../lib/audit';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const analyticsRoutes = new Hono<Ctx>();

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
/** Last n UTC days oldest-first, so charts have no gaps. */
function lastDays(n: number) { const out: string[] = []; for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(Date.now() - i * 86400_000))); return out; }
function fill<T extends Record<string, number>>(days: string[], rows: ({ day: string } & T)[], keys: (keyof T)[]) {
  const m = new Map(rows.map((r) => [r.day, r]));
  return days.map((day) => ({ day, ...Object.fromEntries(keys.map((k) => [k, (m.get(day) as any)?.[k] ?? 0])) }));
}
const sinceIso = (days: number) => dayKey(new Date(Date.now() - (days - 1) * 86400_000)) + 'T00:00:00.000Z';

// ───────── personal dashboard ─────────
analyticsRoutes.get('/me/overview', requireAuth, async (c) => {
  const db = c.env.DB; const u = c.get('user')!; const days = lastDays(30);
  const [w, series, camps, done, pend, recent, social, unread, ent] = await Promise.all([
    db.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(u.id).first<{ balance: number }>(),
    db.prepare(`SELECT substr(created_at,1,10) day, SUM(CASE WHEN amount>0 THEN amount ELSE 0 END) earned, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) spent
                FROM coin_transactions WHERE user_id=? AND created_at >= ? GROUP BY day`).bind(u.id, sinceIso(30)).all<any>(),
    db.prepare(`SELECT status, COUNT(*) n FROM campaigns WHERE owner_id=? GROUP BY status`).bind(u.id).all<any>(),
    db.prepare(`SELECT COUNT(*) n FROM campaign_participations WHERE user_id=? AND status='verified'`).bind(u.id).first<{ n: number }>(),
    db.prepare(`SELECT COALESCE(SUM(c.reward_per_completion),0) s FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.user_id=? AND p.status='started'`).bind(u.id).first<{ s: number }>(),
    db.prepare(`SELECT id,type,amount,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 5`).bind(u.id).all<any>(),
    db.prepare(`SELECT platform, handle, status FROM social_accounts WHERE user_id=?`).bind(u.id).all<any>(),
    db.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL`).bind(u.id).first<{ n: number }>(),
    getEntitlements(db, u.id),
  ]);
  const by = Object.fromEntries(camps.results.map((r) => [r.status, r.n]));
  const earned30 = series.results.reduce((a, r) => a + r.earned, 0), spent30 = series.results.reduce((a, r) => a + r.spent, 0);
  return c.json({
    balance: w?.balance ?? 0, pendingCoins: pend?.s ?? 0, earned30, spent30,
    series: fill(days, series.results, ['earned', 'spent']),
    campaigns: { active: by.active ?? 0, completed: by.completed ?? 0, pending: by.pending_approval ?? 0, drafts: by.draft ?? 0 },
    completedTasks: done?.n ?? 0, recent: recent.results, socialAccounts: social.results, unreadNotifications: unread?.n ?? 0,
    plan: { name: ent.name, tier: ent.tier, expiresAt: ent.expiresAt },
  });
});

// ───────── advertiser dashboard ─────────
analyticsRoutes.get('/business/overview', requireAuth, async (c) => {
  const db = c.env.DB; const u = c.get('user')!; const ent = await getEntitlements(db, u.id); const advanced = ent.limits.analytics === 'advanced';
  const { results: camps } = await db.prepare(
    `SELECT c.id, c.title, c.status, c.platform, c.budget_total, c.budget_spent, c.budget_reserved, c.reward_per_completion, c.created_at,
            COALESCE(SUM(a.impressions),0) impressions, COALESCE(SUM(a.clicks),0) clicks, COALESCE(SUM(a.completions),0) completions
     FROM campaigns c LEFT JOIN campaign_analytics a ON a.campaign_id=c.id WHERE c.owner_id=? GROUP BY c.id ORDER BY c.created_at DESC LIMIT 100`,
  ).bind(u.id).all<any>();
  const totals = camps.reduce((a, r) => ({ budget: a.budget + r.budget_total, spent: a.spent + r.budget_spent, impressions: a.impressions + r.impressions, clicks: a.clicks + r.clicks, completions: a.completions + r.completions }),
    { budget: 0, spent: 0, impressions: 0, clicks: 0, completions: 0 });
  let series = null as any, countries = null as any;
  if (advanced) {
    const days = lastDays(30);
    const s = await db.prepare(`SELECT a.day, SUM(a.impressions) impressions, SUM(a.clicks) clicks, SUM(a.completions) completions, SUM(a.spend) spend
                                FROM campaign_analytics a JOIN campaigns c ON c.id=a.campaign_id WHERE c.owner_id=? AND a.day >= ? GROUP BY a.day`).bind(u.id, days[0]).all<any>();
    series = fill(days, s.results, ['impressions', 'clicks', 'completions', 'spend']);
    const bc = await db.prepare(`SELECT a.by_country FROM campaign_analytics a JOIN campaigns c ON c.id=a.campaign_id WHERE c.owner_id=? AND a.day >= ?`).bind(u.id, days[0]).all<{ by_country: string }>();
    const agg: Record<string, number> = {};
    for (const r of bc.results) for (const [k, v] of Object.entries(JSON.parse(r.by_country || '{}'))) agg[k] = (agg[k] ?? 0) + (v as number);
    countries = Object.entries(agg).map(([country, visits]) => ({ country, visits })).sort((a, b) => b.visits - a.visits).slice(0, 10);
  }
  // All figures are measured inside VIRAL BOOST (verified). Nothing is imported from or estimated about other platforms.
  return c.json({ plan: { name: ent.name, tier: ent.tier }, canExport: ent.limits.exportCsv, advanced, dataQuality: 'verified',
    note: 'Measured inside VIRAL BOOST. These are not views, likes or follows on third-party platforms.', totals, series, countries,
    campaigns: camps.map((r) => ({ id: r.id, title: r.title, status: r.status, platform: r.platform, budgetTotal: r.budget_total, budgetSpent: r.budget_spent, impressions: r.impressions, clicks: r.clicks, completions: r.completions })) });
});

analyticsRoutes.get('/business/report.csv', requireAuth, async (c) => {
  const db = c.env.DB; const u = c.get('user')!; const ent = await getEntitlements(db, u.id);
  if (!ent.limits.exportCsv) return c.json({ error: 'CSV reports are available on Creator, Business and Agency plans.' }, 403);
  if (c.req.query('type') === 'daily') {
    const { results } = await db.prepare(`SELECT a.day, c.title campaign, a.impressions, a.unique_visitors, a.clicks, a.completions, a.spend, a.data_quality
      FROM campaign_analytics a JOIN campaigns c ON c.id=a.campaign_id WHERE c.owner_id=? ORDER BY a.day DESC LIMIT 5000`).bind(u.id).all<any>();
    return csvResponse('viralboost-daily-report.csv', [['day', 'Day'], ['campaign', 'Campaign'], ['impressions', 'Views in VIRAL BOOST'], ['unique_visitors', 'Unique visitors'], ['clicks', 'Click-throughs'], ['completions', 'Verified completions'], ['spend', 'Spend (UGX)'], ['data_quality', 'Data quality']].map(([key, label]) => ({ key, label })), results);
  }
  const { results } = await db.prepare(`SELECT c.title, c.status, c.platform, c.budget_total, c.budget_spent, c.reward_per_completion, c.created_at, c.ends_at,
      COALESCE(SUM(a.impressions),0) impressions, COALESCE(SUM(a.clicks),0) clicks, COALESCE(SUM(a.completions),0) completions
    FROM campaigns c LEFT JOIN campaign_analytics a ON a.campaign_id=c.id WHERE c.owner_id=? GROUP BY c.id ORDER BY c.created_at DESC LIMIT 1000`).bind(u.id).all<any>();
  return csvResponse('viralboost-campaign-report.csv', [['title', 'Campaign'], ['status', 'Status'], ['platform', 'Platform'], ['budget_total', 'Budget (UGX)'], ['budget_spent', 'Spent (UGX)'], ['reward_per_completion', 'Reward per visit (UGX)'],
    ['impressions', 'Views in VIRAL BOOST'], ['clicks', 'Click-throughs'], ['completions', 'Verified completions'], ['created_at', 'Created'], ['ends_at', 'Ends']].map(([key, label]) => ({ key, label })), results);
});

// Own coin history: always available, on every plan.
analyticsRoutes.get('/wallet/export.csv', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT created_at, type, amount, balance_after, description, reference FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 5000`).bind(c.get('user')!.id).all<any>();
  return csvResponse('viralboost-coin-history.csv', [['created_at', 'Date'], ['type', 'Type'], ['amount', 'Amount (UGX)'], ['balance_after', 'Balance after'], ['description', 'Description'], ['reference', 'Reference']].map(([key, label]) => ({ key, label })), results);
});

// ───────── admin analytics + exports ─────────
export const adminAnalyticsRoutes = new Hono<Ctx>();
adminAnalyticsRoutes.use('*', requireAuth, requireAdmin);

adminAnalyticsRoutes.get('/analytics', async (c) => {
  const db = c.env.DB; const days = lastDays(30); const since = sinceIso(30);
  const [users, pay, done, camps, countries] = await Promise.all([
    db.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) newUsers FROM users WHERE created_at >= ? GROUP BY day`).bind(since).all<any>(),
    db.prepare(`SELECT substr(created_at,1,10) day, SUM(amount_ugx) revenueUgx, SUM(CASE WHEN kind='coins' THEN coins ELSE 0 END) coinsSold FROM payments WHERE status='successful' AND created_at >= ? GROUP BY day`).bind(since).all<any>(),
    db.prepare(`SELECT substr(verified_at,1,10) day, COUNT(*) completions FROM campaign_participations WHERE status='verified' AND verified_at >= ? GROUP BY day`).bind(since).all<any>(),
    db.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) campaigns FROM campaigns WHERE created_at >= ? GROUP BY day`).bind(since).all<any>(),
    db.prepare(`SELECT country, COUNT(*) users FROM users GROUP BY country ORDER BY users DESC LIMIT 10`).all<any>(),
  ]);
  const merge = (...parts: any[][]) => days.map((day) => Object.assign({ day, newUsers: 0, revenueUgx: 0, coinsSold: 0, completions: 0, campaigns: 0 }, ...parts.map((p) => p.find((r) => r.day === day) ?? {})));
  return c.json({ series: merge(users.results, pay.results, done.results, camps.results), countries: countries.results });
});

adminAnalyticsRoutes.get('/export/:what', async (c) => {
  const what = c.req.param('what').replace(/\.csv$/, ''); const db = c.env.DB; const actor = c.get('user')!.id;
  const days = Math.min(Number(c.req.query('days') ?? 90), 365); const since = sinceIso(days);
  const L = (pairs: string[][]) => pairs.map(([key, label]) => ({ key, label }));
  await audit(db, actor, `export.${what}`, 'export', what, { days });      // every export of operational data is recorded
  if (what === 'payments') {
    const { results } = await db.prepare(`SELECT p.created_at, p.reference, p.kind, p.package_name, p.amount_ugx, p.coins, p.network, p.status, p.credited_at, u.username FROM payments p JOIN users u ON u.id=p.user_id WHERE p.created_at >= ? ORDER BY p.created_at DESC LIMIT 20000`).bind(since).all<any>();
    return csvResponse('payments.csv', L([['created_at', 'Date'], ['reference', 'Reference'], ['username', 'User'], ['kind', 'Kind'], ['package_name', 'Item'], ['amount_ugx', 'Amount UGX'], ['coins', 'Coins'], ['network', 'Network'], ['status', 'Status'], ['credited_at', 'Fulfilled at']]), results);
  }
  if (what === 'ledger') {
    const { results } = await db.prepare(`SELECT t.created_at, u.username, t.type, t.amount, t.balance_after, t.description, t.reference FROM coin_transactions t JOIN users u ON u.id=t.user_id WHERE t.created_at >= ? ORDER BY t.created_at DESC, t.rowid DESC LIMIT 20000`).bind(since).all<any>();
    return csvResponse('coin-ledger.csv', L([['created_at', 'Date'], ['username', 'User'], ['type', 'Type'], ['amount', 'Amount'], ['balance_after', 'Balance after'], ['description', 'Description'], ['reference', 'Reference']]), results);
  }
  if (what === 'users') {
    const { results } = await db.prepare(`SELECT u.created_at, u.username, u.email, u.country, u.account_type, u.status, u.email_verified_at, COALESCE(w.balance,0) balance FROM users u LEFT JOIN wallets w ON w.user_id=u.id ORDER BY u.created_at DESC LIMIT 20000`).all<any>();
    return csvResponse('users.csv', L([['created_at', 'Joined'], ['username', 'Username'], ['email', 'Email'], ['country', 'Country'], ['account_type', 'Type'], ['status', 'Status'], ['email_verified_at', 'Verified at'], ['balance', 'Balance (UGX)']]), results);
  }
  return c.json({ error: 'Unknown export' }, 404);
});
