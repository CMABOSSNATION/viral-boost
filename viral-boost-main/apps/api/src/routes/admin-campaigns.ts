import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireAdmin, type SessionUser } from '../middleware/auth';
import { audit } from '../lib/audit';
import { notify } from '../lib/notify';
import { approveCampaign, settleCampaign } from '../campaigns/lifecycle';
import { decideReferral } from '../campaigns/referrals';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const adminCampaignRoutes = new Hono<Ctx>();
adminCampaignRoutes.use('*', requireAuth, requireAdmin);
const actor = (c: any) => (c.get('user') as SessionUser).id;
const iso = () => new Date().toISOString();

adminCampaignRoutes.get('/campaigns', async (c) => {
  const status = c.req.query('status') ?? null;
  const { results } = await c.env.DB.prepare(
    `SELECT c.id,c.title,c.description,c.platform,c.destination_url,c.status,c.budget_total,c.budget_spent,c.budget_reserved,c.reward_per_completion,c.admin_hold,c.created_at,c.ends_at,
            u.username owner, (SELECT COUNT(*) FROM campaign_reports r WHERE r.campaign_id=c.id AND r.status='open') AS open_reports,
            EXISTS (SELECT 1 FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id WHERE s.user_id=c.owner_id AND s.status='active' AND s.current_period_end > ?2 AND sp.tier IN ('business','agency')
                    AND json_extract(sp.limits,'$.priorityReview') = 1) AS priority
     FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE (?1 IS NULL OR c.status=?1) ORDER BY (c.status='pending_approval') DESC, priority DESC, c.created_at DESC LIMIT 100`,
  ).bind(status, iso()).all();
  return c.json({ campaigns: results });
});

adminCampaignRoutes.post('/campaigns/:id/approve', async (c) => {
  const id = c.req.param('id');
  if (!(await approveCampaign(c.env.DB, id, actor(c)))) return c.json({ error: 'Only funded campaigns awaiting approval can be approved' }, 409);
  await audit(c.env.DB, actor(c), 'campaign.approve', 'campaign', id);
  return c.json({ ok: true });
});
adminCampaignRoutes.post('/campaigns/:id/reject', async (c) => {
  const b = z.object({ reason: z.string().trim().min(5).max(300) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'A reason (5+ characters) is required' }, 400);
  const id = c.req.param('id');
  const r = await settleCampaign(c.env.DB, id, 'rejected', { from: ['pending_approval'], reviewerId: actor(c), reason: b.data.reason });
  if (r !== 'settled') return c.json({ error: 'Only campaigns awaiting approval can be rejected' }, 409);
  await audit(c.env.DB, actor(c), 'campaign.reject', 'campaign', id, { reason: b.data.reason });
  return c.json({ ok: true });
});
adminCampaignRoutes.post('/campaigns/:id/cancel', async (c) => {
  const b = z.object({ reason: z.string().trim().min(5).max(300) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'A reason (5+ characters) is required' }, 400);
  const id = c.req.param('id');
  const r = await settleCampaign(c.env.DB, id, 'cancelled', { from: ['pending_approval', 'active', 'paused'], reviewerId: actor(c), reason: b.data.reason });
  if (r !== 'settled') return c.json({ error: 'This campaign cannot be cancelled' }, 409);
  await audit(c.env.DB, actor(c), 'campaign.cancel', 'campaign', id, { reason: b.data.reason });
  return c.json({ ok: true });
});
adminCampaignRoutes.post('/campaigns/:id/hold', async (c) => {
  const id = c.req.param('id');
  const r = await c.env.DB.prepare(`UPDATE campaigns SET status='paused', admin_hold=1, updated_at=? WHERE id=? AND status='active'`).bind(iso(), id).run();
  if (!r.meta.changes) return c.json({ error: 'Only active campaigns can be paused' }, 409);
  await audit(c.env.DB, actor(c), 'campaign.hold', 'campaign', id);
  return c.json({ ok: true });
});
adminCampaignRoutes.post('/campaigns/:id/release', async (c) => {
  const id = c.req.param('id');
  const r = await c.env.DB.prepare(`UPDATE campaigns SET status='active', admin_hold=0, updated_at=? WHERE id=? AND status='paused'`).bind(iso(), id).run();
  if (!r.meta.changes) return c.json({ error: 'Campaign is not paused' }, 409);
  await audit(c.env.DB, actor(c), 'campaign.release', 'campaign', id);
  return c.json({ ok: true });
});

adminCampaignRoutes.get('/reports', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.reason, r.status, r.created_at, r.campaign_id, c.title, u.username reporter FROM campaign_reports r
     JOIN campaigns c ON c.id=r.campaign_id JOIN users u ON u.id=r.reporter_id WHERE r.status='open' ORDER BY r.created_at DESC LIMIT 100`).all();
  return c.json({ reports: results });
});
adminCampaignRoutes.post('/reports/:id/dismiss', async (c) => {
  await c.env.DB.prepare(`UPDATE campaign_reports SET status='dismissed' WHERE id=?`).bind(c.req.param('id')).run();
  await audit(c.env.DB, actor(c), 'report.dismiss', 'campaign_report', c.req.param('id'));
  return c.json({ ok: true });
});

adminCampaignRoutes.get('/referrals', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.referred_id, r.status, r.created_at, ur.username referrer, ud.username referred,
            EXISTS (SELECT 1 FROM fraud_flags f WHERE f.user_id=r.referred_id AND f.kind='referral_same_network' AND f.status='open') AS flagged
     FROM referrals r JOIN users ur ON ur.id=r.referrer_id JOIN users ud ON ud.id=r.referred_id
     WHERE r.status='pending' ORDER BY flagged DESC, r.created_at DESC LIMIT 100`).all();
  return c.json({ referrals: results });
});
adminCampaignRoutes.post('/referrals/:referredId/decide', async (c) => {
  const b = z.object({ approve: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const id = c.req.param('referredId');
  if (!(await decideReferral(c.env.DB, id, b.data.approve))) return c.json({ error: 'Referral is not pending' }, 409);
  await c.env.DB.prepare(`UPDATE fraud_flags SET status=?, reviewed_by=?, reviewed_at=? WHERE user_id=? AND kind='referral_same_network' AND status='open'`)
    .bind(b.data.approve ? 'dismissed' : 'actioned', actor(c), iso(), id).run();
  await audit(c.env.DB, actor(c), b.data.approve ? 'referral.approve' : 'referral.reject', 'referral', id);
  void notify;
  return c.json({ ok: true });
});
