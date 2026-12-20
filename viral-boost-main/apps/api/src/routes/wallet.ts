import { Hono } from 'hono';
import type { Env } from '../env';
import { requireAuth, type SessionUser } from '../middleware/auth';
import { getSetting } from '../lib/settings';
import { computeExpiry, ledgerRows } from '../lib/expiry';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const walletRoutes = new Hono<Ctx>();

// Public: active coin packages (prices computed server-side at checkout, this is display only).
walletRoutes.get('/packages', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id,name,coins,bonus_coins,price_ugx,discount_percent,badge FROM coin_packages WHERE is_active=1 ORDER BY sort_order`,
  ).all<any>();
  return c.json({
    packages: results.map((p) => ({
      id: p.id, name: p.name, coins: p.coins, bonusCoins: p.bonus_coins, discountPercent: p.discount_percent, badge: p.badge,
      priceUgx: Math.round(p.price_ugx * (100 - p.discount_percent) / 100), listPriceUgx: p.price_ugx,
    })),
  });
});

walletRoutes.get('/wallet', requireAuth, async (c) => {
  const id = c.get('user')!.id;
  const w = await c.env.DB.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(id).first<{ balance: number }>();
  const s = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN amount>0 THEN amount END),0) earned,
            COALESCE(SUM(CASE WHEN amount<0 THEN -amount END),0) spent
     FROM coin_transactions WHERE user_id=?`,
  ).bind(id).first<{ earned: number; spent: number }>();
  const days = await getSetting<number>(c.env.DB, 'coin_expiry_days', 0);
  let expiry: { days: number; expiringSoon: number; expirableNow: number } | null = null;
  if (days > 0) { const e = computeExpiry(await ledgerRows(c.env.DB, id), Date.now(), days); expiry = { days, expiringSoon: e.expiringSoon, expirableNow: e.expirable }; }
  return c.json({ balance: w?.balance ?? 0, earned: s?.earned ?? 0, spent: s?.spent ?? 0, expiry });
});

walletRoutes.get('/wallet/transactions', requireAuth, async (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 25), 100);
  const before = c.req.query('before') ?? null;
  const { results } = await c.env.DB.prepare(
    `SELECT id,type,amount,balance_after,description,reference,created_at FROM coin_transactions
     WHERE user_id=?1 AND (?2 IS NULL OR created_at < ?2) ORDER BY created_at DESC, rowid DESC LIMIT ?3`,
  ).bind(c.get('user')!.id, before, limit).all<any>();
  return c.json({
    transactions: results.map((t) => ({ id: t.id, type: t.type, amount: t.amount, balanceAfter: t.balance_after, description: t.description, receiptRef: t.reference, createdAt: t.created_at })),
    nextCursor: results.length === limit ? results[limit - 1].created_at : null,
  });
});

walletRoutes.get('/notifications', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id,type,title,body,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50`,
  ).bind(c.get('user')!.id).all<any>();
  return c.json({ notifications: results.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, read: !!n.read_at, createdAt: n.created_at })) });
});
walletRoutes.post('/notifications/read-all', requireAuth, async (c) => {
  await c.env.DB.prepare(`UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL`).bind(new Date().toISOString(), c.get('user')!.id).run();
  return c.json({ ok: true });
});

walletRoutes.post('/notifications/:id/read', requireAuth, async (c) => {
  await c.env.DB.prepare(`UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?`)
    .bind(new Date().toISOString(), c.req.param('id'), c.get('user')!.id).run();
  return c.json({ ok: true });
});

// Public: what users can earn (amounts come from reward_rules, editable by admins).
walletRoutes.get('/rewards', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT key,label,coins,daily_cap FROM reward_rules WHERE is_active=1 AND coins>0 ORDER BY coins DESC`).all<any>();
  return c.json({ rewards: results.map((r) => ({ key: r.key, label: r.label, coins: r.coins, dailyCap: r.daily_cap })) });
});
