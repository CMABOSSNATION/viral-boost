import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { audit } from '../lib/audit';
import { applyLedger } from '../lib/wallet';
import { notify } from '../lib/notify';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const adminRoutes = new Hono<Ctx>();
adminRoutes.use('*', requireAuth, requireAdmin);

const iso = () => new Date().toISOString();
const actor = (c: any) => (c.get('user') as SessionUser).id;
const bad = (c: any, m = 'Invalid request') => c.json({ error: m }, 400);

// ───────── overview ─────────
adminRoutes.get('/overview', async (c) => {
  const db = c.env.DB;
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const week = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [u, p, m, f] = await db.batch([
    db.prepare(`SELECT COUNT(*) total, COUNT(email_verified_at) verified, SUM(created_at > ?) new7d, SUM(status='suspended') suspended FROM users`).bind(week),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN status='successful' THEN amount_ugx END),0) revenue, SUM(status='successful') ok,
                       SUM(status='pending') pending, SUM(needs_review=1) review FROM payments`),
    db.prepare(`SELECT COALESCE(SUM(amount_ugx),0) revenue FROM payments WHERE status='successful' AND created_at >= ?`).bind(monthStart.toISOString()),
    db.prepare(`SELECT COUNT(*) open FROM fraud_flags WHERE status='open'`),
  ]);
  const U: any = u.results[0], P: any = p.results[0];
  return c.json({
    users: { total: U.total, verified: U.verified, new7d: U.new7d ?? 0, suspended: U.suspended ?? 0 },
    payments: { revenueUgx: P.revenue, successful: P.ok ?? 0, pending: P.pending ?? 0, needsReview: P.review ?? 0, monthRevenueUgx: (m.results[0] as any).revenue },
    openFraudFlags: (f.results[0] as any).open,
  });
});

// ───────── coin packages ─────────
const pkg = z.object({
  name: z.string().trim().min(2).max(40),
  coins: z.number().int().min(1).max(10_000_000),
  bonusCoins: z.number().int().min(0).max(10_000_000),
  priceUgx: z.number().int().min(1).max(50_000_000),
  discountPercent: z.number().int().min(0).max(90),
  badge: z.string().trim().max(20),                 // '' clears it
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
});
const pkgView = (p: any) => ({ id: p.id, name: p.name, coins: p.coins, bonusCoins: p.bonus_coins, priceUgx: p.price_ugx,
  discountPercent: p.discount_percent, badge: p.badge ?? '', isActive: !!p.is_active, sortOrder: p.sort_order });

adminRoutes.get('/packages', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM coin_packages ORDER BY sort_order, created_at`).all();
  return c.json({ packages: results.map(pkgView) });
});
adminRoutes.post('/packages', async (c) => {
  const p = pkg.partial({ bonusCoins: true, discountPercent: true, badge: true, isActive: true, sortOrder: true })
    .safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, p.error.issues[0]?.message);
  const d = p.data; const id = 'pkg_' + crypto.randomUUID().slice(0, 8); const now = iso();
  await c.env.DB.prepare(
    `INSERT INTO coin_packages (id,name,coins,bonus_coins,price_ugx,discount_percent,badge,is_active,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(id, d.name, d.coins, d.bonusCoins ?? 0, d.priceUgx, d.discountPercent ?? 0, d.badge || null, d.isActive === false ? 0 : 1, d.sortOrder ?? 0, now, now).run();
  await audit(c.env.DB, actor(c), 'package.create', 'coin_package', id, d);
  return c.json({ id }, 201);
});
adminRoutes.patch('/packages/:id', async (c) => {
  const p = pkg.partial().safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, p.error.issues[0]?.message);
  const d = p.data; const id = c.req.param('id');
  const r = await c.env.DB.prepare(
    `UPDATE coin_packages SET name=COALESCE(?2,name), coins=COALESCE(?3,coins), bonus_coins=COALESCE(?4,bonus_coins),
       price_ugx=COALESCE(?5,price_ugx), discount_percent=COALESCE(?6,discount_percent),
       badge=CASE WHEN ?7 IS NULL THEN badge ELSE NULLIF(?7,'') END,
       is_active=COALESCE(?8,is_active), sort_order=COALESCE(?9,sort_order), updated_at=?10 WHERE id=?1`,
  ).bind(id, d.name ?? null, d.coins ?? null, d.bonusCoins ?? null, d.priceUgx ?? null, d.discountPercent ?? null,
         d.badge ?? null, d.isActive === undefined ? null : d.isActive ? 1 : 0, d.sortOrder ?? null, iso()).run();
  if (!r.meta.changes) return c.json({ error: 'Not found' }, 404);
  await audit(c.env.DB, actor(c), 'package.update', 'coin_package', id, d);
  return c.json({ ok: true });
});

// ───────── reward rules ─────────
const rule = z.object({ coins: z.number().int().min(0).max(1_000_000), isActive: z.boolean(), dailyCap: z.number().int().min(1).max(10_000).nullable() }).partial();
adminRoutes.get('/rewards', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM reward_rules ORDER BY key`).all<any>();
  return c.json({ rewards: results.map((r) => ({ key: r.key, label: r.label, coins: r.coins, isActive: !!r.is_active, dailyCap: r.daily_cap })) });
});
adminRoutes.patch('/rewards/:key', async (c) => {
  const p = rule.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, p.error.issues[0]?.message);
  const d = p.data; const key = c.req.param('key');
  const capGiven = Object.prototype.hasOwnProperty.call(d, 'dailyCap');     // null = remove cap
  const r = await c.env.DB.prepare(
    `UPDATE reward_rules SET coins=COALESCE(?2,coins), is_active=COALESCE(?3,is_active),
       daily_cap=CASE WHEN ?4=1 THEN ?5 ELSE daily_cap END, updated_at=?6 WHERE key=?1`,
  ).bind(key, d.coins ?? null, d.isActive === undefined ? null : d.isActive ? 1 : 0, capGiven ? 1 : 0, d.dailyCap ?? null, iso()).run();
  if (!r.meta.changes) return c.json({ error: 'Not found' }, 404);
  await audit(c.env.DB, actor(c), 'reward.update', 'reward_rule', key, d);
  return c.json({ ok: true });
});

// ───────── platform settings (whitelisted keys only) ─────────
const SETTINGS: Record<string, z.ZodTypeAny> = {
  welcome_max_accounts_per_ip: z.number().int().min(1).max(100),
  username_change_days: z.number().int().min(0).max(365),
  supported_countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(250),
  session_days: z.number().int().min(1).max(90),
  coin_expiry_days: z.number().int().min(0).max(3650),   // stored now; enforcement needs lot accounting (later phase)
  campaign_fee_percent: z.number().int().min(0).max(90),
  campaign_reward_min: z.number().int().min(1).max(1_000_000),
  campaign_reward_max: z.number().int().min(1).max(1_000_000),          // highest pay a custom task may offer, UGX
  campaign_min_budget: z.number().int().min(100).max(10_000_000),       // UGX
  task_rate_view: z.number().int().min(1).max(100_000),                  // UGX a member earns per verified task of each type
  task_rate_like: z.number().int().min(1).max(100_000),
  task_rate_follow: z.number().int().min(1).max(100_000),
  task_rate_subscribe: z.number().int().min(1).max(100_000),
  task_rate_comment: z.number().int().min(1).max(100_000),
  task_rate_share: z.number().int().min(1).max(100_000),
  task_rate_custom_min: z.number().int().min(1).max(100_000),            // lowest pay a custom task may offer
  market_boost_ugx: z.number().int().min(0).max(1_000_000),              // price to feature a marketplace item for 7 days
  gift_commission_percent: z.number().int().min(0).max(50),              // % Viral Boost keeps from gifts to artists
  participation_min_seconds: z.number().int().min(5).max(300),
  participation_window_minutes: z.number().int().min(5).max(240),
  daily_campaign_earn_cap: z.number().int().min(1).max(10_000_000),     // UGX a member can earn from tasks per day
  campaign_max_per_ip: z.number().int().min(1).max(100),
  max_open_participations: z.number().int().min(1).max(50),
  referral_min_completions: z.number().int().min(0).max(100),
  referral_daily_cap: z.number().int().min(1).max(1000),
  report_autopause_threshold: z.number().int().min(1).max(100),
  market_commission_percent: z.number().int().min(0).max(50),          // % Viral Boost keeps from each marketplace sale
  market_auto_release_days: z.number().int().min(1).max(30),           // days before a paid order is released to the seller if the buyer does not respond
  gig_commission_percent: z.number().min(0).max(50),                     // commission taken from the provider when a gig is paid out
  gig_auto_release_days: z.number().int().min(1).max(30),                 // days after payment before the provider is paid if the customer says nothing
  task_reminders_enabled: z.boolean(),                                  // switch the daily task reminder emails/notices on or off
  task_email_daily_cap: z.number().int().min(0).max(100000),             // most reminder emails per day (match your email plan)
  task_email_hour_utc: z.number().int().min(0).max(14),                  // window starts at this UTC hour for 10 hours (6 = 09:00 in Uganda)
  sms_price_ugx: z.number().int().min(1).max(10_000),                    // price of ONE SMS part to ONE number, UGX
  sms_enabled: z.boolean(),                                              // switch Bulk SMS on or off
  sms_sender_id: z.string().regex(/^[A-Za-z0-9]{3,11}$/),                // sender name shown on phones; must exist in the EgoSMS account
  receipt_free_trial: z.number().int().min(0).max(1000),                 // free receipts each new account can issue before paying. Admins always issue free.
  receipt_price_ugx: z.number().int().min(0).max(50_000),               // price of issuing ONE receipt (paid by mobile money or wallet) once the free trial is used, UGX. 0 = free for everyone.
  doc_free_trial: z.number().int().min(0).max(1000),                     // free documents EACH person gets of every kind: this many invoices, this many quotations and this many certificates (default 1). Admins always issue free.
  doc_price_stamp_ugx: z.number().int().min(0).max(100_000),             // price to unlock the download of one stamp design (PNG, PDF, use on Receipts), UGX. Designing and seeing a stamp is always free.
  doc_price_invoice_ugx: z.number().int().min(0).max(100_000),           // price of ONE invoice from the wallet once the free allowance is used, UGX. 0 = free.
  doc_price_quotation_ugx: z.number().int().min(0).max(100_000),         // price of ONE quotation (and of turning a quotation into an invoice, which is an invoice), UGX
  doc_price_certificate_ugx: z.number().int().min(0).max(100_000),       // price of ONE certificate; a bulk run is charged per certificate, UGX
  doc_disabled_templates: z.array(z.string().regex(/^[a-z0-9-]{1,30}$/)).max(40),   // template ids switched off, e.g. ["cert-bold","stamp-events"]. Ids are listed in Admin > Documents.
  card_enabled: z.boolean(),                                               // Visa / Mastercard top-ups for international customers, through the same LivePay API. OFF until you switch it on.
  card_checkout_path: z.string().regex(/^(\/[A-Za-z0-9/_-]{1,80})?$/),     // leave EMPTY: cards use LivePay's /card-collection with the same key as mobile money. Only set it if LivePay names a different path.
  card_credit_ugx_per_usd: z.number().int().min(1).max(1_000_000),         // UGX added to the wallet per $1 paid by card. Lower than the market rate = international customers pay more, and the card fee is covered.
  card_packages_usd: z.array(z.object({ usd: z.number().int().min(1).max(1000), bonusPercent: z.number().int().min(0).max(100) })).min(1).max(8),   // e.g. [{"usd":10,"bonusPercent":0}]
  card_first_max_usd: z.number().int().min(1).max(1000),                   // the most a person can add on their FIRST card payment (stolen-card guard)
  card_daily_max_usd: z.number().int().min(1).max(10000),                  // the most one person can add by card in 24 hours
  card_lock_withdrawals: z.boolean(),                                      // true = money added by card can be spent but not withdrawn
  min_withdrawal_ugx: z.number().int().min(1000).max(1_000_000),
  social_enabled_platforms: z.array(z.enum(['youtube', 'x', 'facebook', 'instagram', 'tiktok'])).max(5),   // switch each integration on after its app is approved
};
adminRoutes.get('/settings', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT key,value,updated_at FROM platform_settings ORDER BY key`).all<any>();
  return c.json({ settings: results.filter((r) => r.key in SETTINGS).map((r) => ({ key: r.key, value: JSON.parse(r.value), updatedAt: r.updated_at })) });
});
adminRoutes.patch('/settings', async (c) => {
  const b = z.object({ key: z.string(), value: z.unknown() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !(b.data.key in SETTINGS)) return bad(c, 'Unknown setting');
  const v = SETTINGS[b.data.key].safeParse(b.data.value);
  if (!v.success) return bad(c, 'Invalid value for ' + b.data.key);
  await c.env.DB.prepare(
    `INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?1,?2,?3,?4)
     ON CONFLICT(key) DO UPDATE SET value=?2, updated_by=?3, updated_at=?4`,
  ).bind(b.data.key, JSON.stringify(v.data), actor(c), iso()).run();
  await audit(c.env.DB, actor(c), 'setting.update', 'platform_setting', b.data.key, v.data);
  return c.json({ ok: true });
});

// ───────── coin management: audited ledger entries only ─────────
async function findUser(db: D1Database, ident: string) {
  return db.prepare(`SELECT id, username, email FROM users WHERE id=?1 OR email=lower(?1) OR username=lower(?1)`).bind(ident.trim()).first<{ id: string; username: string; email: string }>();
}

adminRoutes.get('/coins/transactions', async (c) => {
  const u = await findUser(c.env.DB, c.req.query('user') ?? '');
  if (!u) return c.json({ error: 'User not found' }, 404);
  const { results } = await c.env.DB.prepare(
    `SELECT id,type,amount,balance_after,reference,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 50`,
  ).bind(u.id).all<any>();
  const w = await c.env.DB.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(u.id).first<{ balance: number }>();
  return c.json({ user: u, balance: w?.balance ?? 0, transactions: results.map((t) => ({ id: t.id, type: t.type, amount: t.amount, balanceAfter: t.balance_after, reference: t.reference, description: t.description, createdAt: t.created_at })) });
});

const adjust = z.object({
  user: z.string().min(1).max(254), amount: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10_000_000),
  reason: z.string().trim().min(5).max(200), confirm: z.literal(true),       // explicit confirmation of a sensitive action
});
adminRoutes.post('/coins/adjust', async (c) => {
  const p = adjust.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'Amount, reason (5+ chars) and confirmation are required');
  const u = await findUser(c.env.DB, p.data.user);
  if (!u) return c.json({ error: 'User not found' }, 404);
  const ref = `adjust:${crypto.randomUUID()}`;
  const r = await applyLedger(c.env.DB, { userId: u.id, type: 'admin_adjustment', amount: p.data.amount, reference: ref, description: `Admin adjustment: ${p.data.reason}` });
  if (r === 'insufficient') return c.json({ error: 'Balance would go below zero' }, 409);
  await audit(c.env.DB, actor(c), 'coins.adjust', 'user', u.id, { amount: p.data.amount, reason: p.data.reason, reference: ref });
  await notify(c.env.DB, u.id, 'coins_adjusted', 'Wallet adjusted', `${p.data.amount > 0 ? '+' : ''}UGX ${p.data.amount.toLocaleString('en-US')}: ${p.data.reason}`);
  return c.json({ ok: true, reference: ref });
});

const reverse = z.object({ transactionId: z.string().min(1).max(64), reason: z.string().trim().min(5).max(200), confirm: z.literal(true) });
adminRoutes.post('/coins/reverse', async (c) => {
  const p = reverse.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'Reason (5+ chars) and confirmation are required');
  const tx = await c.env.DB.prepare(`SELECT id,user_id,type,amount,reference FROM coin_transactions WHERE id=?`).bind(p.data.transactionId).first<any>();
  if (!tx) return c.json({ error: 'Transaction not found' }, 404);
  if (tx.type === 'reversal') return c.json({ error: 'A reversal cannot be reversed' }, 400);
  // Compensating entry; UNIQUE reference makes a second reversal of the same row impossible.
  const r = await applyLedger(c.env.DB, { userId: tx.user_id, type: 'reversal', amount: -tx.amount, reference: `reversal:${tx.id}`, description: `Reversal of ${tx.reference}: ${p.data.reason}` });
  if (r === 'duplicate') return c.json({ error: 'Already reversed' }, 409);
  if (r === 'insufficient') return c.json({ error: 'User has already spent these coins; balance would go below zero' }, 409);
  await audit(c.env.DB, actor(c), 'coins.reverse', 'coin_transaction', tx.id, { reason: p.data.reason });
  await notify(c.env.DB, tx.user_id, 'coins_adjusted', 'Wallet corrected', `A transaction was reversed: ${p.data.reason}`);
  return c.json({ ok: true });
});

adminRoutes.get('/audit', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.detail, a.created_at, u.username actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 100`,
  ).all();
  return c.json({ logs: results });
});
