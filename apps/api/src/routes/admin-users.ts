import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { audit } from '../lib/audit';
import { suspendUser, restoreUser } from '../lib/users';
import { grantWelcomeReward } from './auth';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const adminUserRoutes = new Hono<Ctx>();
adminUserRoutes.use('*', requireAuth, requireAdmin);
const actor = (c: any) => (c.get('user') as SessionUser).id;
const iso = () => new Date().toISOString();

adminUserRoutes.get('/users', async (c) => {
  const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().toLowerCase().slice(0, 60);
  const status = c.req.query('status') ?? null; const limit = Math.min(Number(c.req.query('limit') ?? 30), 100); const offset = Math.max(Number(c.req.query('offset') ?? 0), 0);
  const { results } = await c.env.DB.prepare(
    `SELECT u.id,u.username,u.email,u.full_name,u.country,u.account_type,u.status,u.email_verified_at,u.created_at, COALESCE(w.balance,0) balance
     FROM users u LEFT JOIN wallets w ON w.user_id=u.id
     WHERE (?1='' OR u.username LIKE ?1||'%' OR u.email LIKE ?1||'%' OR u.id=?1 OR u.phone LIKE '%'||?1) AND (?2 IS NULL OR u.status=?2)
     ORDER BY u.created_at DESC LIMIT ?3 OFFSET ?4`,
  ).bind(q, status, limit, offset).all();
  return c.json({ users: results });
});

adminUserRoutes.get('/users/:id', async (c) => {
  const db = c.env.DB; const id = c.req.param('id');
  const u = await db.prepare(`SELECT id,username,email,full_name,country,phone,account_type,status,suspended_reason,email_verified_at,referred_by,created_at FROM users WHERE id=?`).bind(id).first<any>();
  if (!u) return c.json({ error: 'Not found' }, 404);
  const [w, tx, camps, pays, flags, roles, sess] = await Promise.all([
    db.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(id).first<{ balance: number }>(),
    db.prepare(`SELECT type,amount,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 15`).bind(id).all(),
    db.prepare(`SELECT id,title,status,budget_total,budget_spent,created_at FROM campaigns WHERE owner_id=? ORDER BY created_at DESC LIMIT 10`).bind(id).all(),
    db.prepare(`SELECT reference,kind,package_name,amount_ugx,status,created_at FROM payments WHERE user_id=? ORDER BY created_at DESC LIMIT 10`).bind(id).all(),
    db.prepare(`SELECT id,kind,severity,status,detail,created_at FROM fraud_flags WHERE user_id=? ORDER BY created_at DESC LIMIT 20`).bind(id).all(),
    db.prepare(`SELECT role FROM user_roles WHERE user_id=?`).bind(id).all<{ role: string }>(),
    db.prepare(`SELECT COUNT(*) n FROM sessions WHERE user_id=?`).bind(id).first<{ n: number }>(),
  ]);
  return c.json({ user: u, balance: w?.balance ?? 0, roles: roles.results.map((r) => r.role), activeSessions: sess?.n ?? 0, transactions: tx.results, campaigns: camps.results, payments: pays.results, flags: flags.results });
});

const reason = z.object({ reason: z.string().trim().min(5).max(300), confirm: z.literal(true) });
adminUserRoutes.post('/users/:id/suspend', async (c) => {
  const b = reason.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'A reason (5+ characters) and confirmation are required' }, 400);
  const r = await suspendUser(c.env.DB, c.req.param('id'), actor(c), b.data.reason);
  if (r === 'not_found') return c.json({ error: 'User not found' }, 404);
  if (r === 'is_admin') return c.json({ error: 'Administrators cannot be suspended' }, 403);
  if (r === 'is_self') return c.json({ error: 'You cannot suspend yourself' }, 400);
  await audit(c.env.DB, actor(c), 'user.suspend', 'user', c.req.param('id'), { reason: b.data.reason });
  return c.json({ ok: true });
});

adminUserRoutes.post('/users/:id/restore', async (c) => {
  const r = await restoreUser(c.env.DB, c.req.param('id'));
  if (r !== 'ok') return c.json({ error: 'User is not suspended' }, 409);
  await audit(c.env.DB, actor(c), 'user.restore', 'user', c.req.param('id'));
  return c.json({ ok: true });
});

adminUserRoutes.post('/users/:id/verify-email', async (c) => {
  const db = c.env.DB; const id = c.req.param('id');
  const r = await db.prepare(`UPDATE users SET email_verified_at=?, updated_at=? WHERE id=? AND email_verified_at IS NULL AND status='active'`).bind(iso(), iso(), id).run();
  if (!r.meta.changes) return c.json({ error: 'User not found, suspended, or already verified' }, 409);
  const user = await db.prepare(`SELECT * FROM users WHERE id=?`).bind(id).first<any>();
  const welcome = await grantWelcomeReward(db, user);      // same duplicate-account checks as normal verification
  await audit(db, actor(c), 'user.verify', 'user', id, { welcome });
  return c.json({ ok: true, welcome });
});

// ───────── fraud flags ─────────
adminUserRoutes.get('/flags', async (c) => {
  const status = c.req.query('status') ?? 'open';
  const { results } = await c.env.DB.prepare(
    `SELECT f.id,f.kind,f.severity,f.status,f.detail,f.created_at,f.user_id,u.username FROM fraud_flags f LEFT JOIN users u ON u.id=f.user_id WHERE f.status=? ORDER BY CASE f.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, f.created_at DESC LIMIT 100`,
  ).bind(status).all();
  return c.json({ flags: results });
});
adminUserRoutes.post('/flags/:id/resolve', async (c) => {
  const b = z.object({ status: z.enum(['reviewed', 'dismissed', 'actioned']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const r = await c.env.DB.prepare(`UPDATE fraud_flags SET status=?, reviewed_by=?, reviewed_at=? WHERE id=? AND status='open'`).bind(b.data.status, actor(c), iso(), c.req.param('id')).run();
  if (!r.meta.changes) return c.json({ error: 'Flag not found or already resolved' }, 404);
  await audit(c.env.DB, actor(c), 'flag.resolve', 'fraud_flag', c.req.param('id'), { status: b.data.status });
  return c.json({ ok: true });
});

// ───────── subscription plans (admin-editable pricing and limits) ─────────
const limitsSchema = z.object({ maxOpenCampaigns: z.number().int().min(1).max(1000), analytics: z.enum(['basic', 'advanced']), exportCsv: z.boolean(), priorityReview: z.boolean() });
adminUserRoutes.get('/plans', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id,name,tier,price_ugx,interval,features,limits,is_active FROM subscription_plans ORDER BY price_ugx`).all<any>();
  return c.json({ plans: results.map((p) => ({ id: p.id, name: p.name, tier: p.tier, priceUgx: p.price_ugx, interval: p.interval, features: JSON.parse(p.features), limits: JSON.parse(p.limits), isActive: !!p.is_active })) });
});
adminUserRoutes.patch('/plans/:id', async (c) => {
  const b = z.object({ name: z.string().trim().min(2).max(30), priceUgx: z.number().int().min(0).max(50_000_000), isActive: z.boolean(), limits: limitsSchema, features: z.array(z.string().max(80)).max(12) }).partial().safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const d = b.data;
  const r = await c.env.DB.prepare(
    `UPDATE subscription_plans SET name=COALESCE(?2,name), price_ugx=COALESCE(?3,price_ugx), is_active=COALESCE(?4,is_active), limits=COALESCE(?5,limits), features=COALESCE(?6,features), updated_at=?7 WHERE id=?1`,
  ).bind(c.req.param('id'), d.name ?? null, d.priceUgx ?? null, d.isActive === undefined ? null : d.isActive ? 1 : 0, d.limits ? JSON.stringify(d.limits) : null, d.features ? JSON.stringify(d.features) : null, iso()).run();
  if (!r.meta.changes) return c.json({ error: 'Not found' }, 404);
  await audit(c.env.DB, actor(c), 'plan.update', 'subscription_plan', c.req.param('id'), d);
  return c.json({ ok: true });
});
