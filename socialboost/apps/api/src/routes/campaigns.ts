import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { verifyTurnstile } from '../lib/turnstile';
import { notify } from '../lib/notify';
import { getEntitlements } from '../lib/entitlements';
import { PLATFORMS, ACTIONS, ACTION_TYPES, costFor, rateFor, loadCampaignSettings, utcDay } from '../campaigns/config';
import { parseLink, resolveShortLink, isShortener, isUrlFlagged } from '../lib/links';
import { approveSubmission, rejectSubmission, disputeRejection } from '../campaigns/review';
import { submitCampaign, settleCampaign } from '../campaigns/lifecycle';
import { startParticipation, completeParticipation, resumeParticipation, openParticipations } from '../campaigns/participation';
import { maybeQualifyReferral } from '../campaigns/referrals';
import { checkProof } from '../campaigns/verify';
import { isEnabled as socialEnabled } from '../social/service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const campaignRoutes = new Hono<Ctx>();
const iso = () => new Date().toISOString();
const me = (c: any) => c.get('user') as SessionUser;
const err = (c: any, status: number, message: string, extra: object = {}) => c.json({ error: message, ...extra }, status);

function isSafeUrl(u: string) {
  try {
    const x = new URL(u); const h = x.hostname.toLowerCase();
    if (!['https:', 'http:'].includes(x.protocol) || x.username || x.password) return false;
    if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return false;
    return true;
  } catch { return false; }
}

const campaignSchema = z.object({
  title: z.string().trim().min(4).max(80),
  description: z.string().trim().min(10).max(500),
  categoryId: z.string().max(40),
  platform: z.enum(PLATFORMS).optional(),                       // ignored: the platform is read from the link itself
  actionType: z.enum(ACTION_TYPES).default('view'),
  destinationUrl: z.string().trim().max(2000).refine(isSafeUrl, 'Enter a valid public https:// link'),
  mediaFileId: z.string().uuid().nullable().optional(),
  targetCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60).default([]),
  audienceCategory: z.string().trim().max(40).nullable().optional(),
  budgetTotal: z.number().int().min(1).max(10_000_000),
  rewardPerCompletion: z.number().int().min(1).max(1_000_000).optional(),   // only used by custom tasks; every other task pays the admin's fixed rate
  dailyCap: z.number().int().min(1).max(1_000_000).nullable().optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  budgetType: z.literal('coins').default('coins'),         // direct-money budgets arrive with a later phase
});

const view = (c: any, full: boolean) => ({
  id: c.id, title: c.title, description: c.description, category: c.category, categoryId: c.category_id, platform: c.platform,
  mediaUrl: c.media_file_id ? `/api/files/${c.media_file_id}` : null, advertiser: c.advertiser,
  rewardPerCompletion: c.reward_per_completion, minSeconds: c.min_seconds,
  actionType: c.action_type, linkKind: c.link_kind, embedUrl: c.embed_url, targetHandle: c.target_handle, remaining: Math.max(0, c.budget_total - c.budget_spent - c.budget_reserved),
  budgetTotal: c.budget_total, startsAt: c.starts_at, endsAt: c.ends_at, status: c.status, createdAt: c.created_at,
  ...(full ? {
    destinationUrl: c.destination_url, mediaFileId: c.media_file_id, targetCountries: JSON.parse(c.target_countries || '[]'), audienceCategory: c.audience_category,
    dailyCap: c.daily_cap, budgetSpent: c.budget_spent, budgetReserved: c.budget_reserved, costPerCompletion: c.cost_per_completion,
    adminHold: !!c.admin_hold, rejectionReason: c.rejection_reason,
  } : {}),
});
const SELECT = `SELECT c.*, cat.name AS category, u.username AS advertiser FROM campaigns c
                JOIN campaign_categories cat ON cat.id=c.category_id JOIN users u ON u.id=c.owner_id`;

// ── public config for the create form ──
campaignRoutes.get('/campaign-config', async (c) => {
  const s = await loadCampaignSettings(c.env.DB);
  const { results } = await c.env.DB.prepare(`SELECT id,name,platform FROM campaign_categories WHERE is_active=1 ORDER BY sort_order`).all<any>();
  return c.json({ feePercent: s.campaign_fee_percent, rewardMin: s.campaign_reward_min, rewardMax: s.campaign_reward_max, minBudget: s.campaign_min_budget,
    rates: Object.fromEntries(ACTION_TYPES.map((id) => [id, rateFor(s, id)])),
    minSeconds: s.participation_min_seconds, categories: results, platforms: PLATFORMS,
    actions: ACTION_TYPES.map((id) => ({ id, ...ACTIONS[id] })), reviewHoldHours: s.review_hold_hours, uploadsEnabled: !!c.env.FILES, youtubeVerify: await socialEnabled(c.env, 'youtube'), turnstile: !!c.env.TURNSTILE_SECRET });
});

// ── marketplace ──
campaignRoutes.get('/campaigns', requireAuth, async (c) => {
  const u = me(c); const now = iso();
  const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().slice(0, 60);
  const limit = Math.min(Number(c.req.query('limit') ?? 20), 50);
  const country = (await c.env.DB.prepare(`SELECT country FROM users WHERE id=?`).bind(u.id).first<{ country: string }>())?.country ?? '';
  const { results } = await c.env.DB.prepare(
    `${SELECT} WHERE c.status='active' AND (c.starts_at IS NULL OR c.starts_at<=?1) AND (c.ends_at IS NULL OR c.ends_at>?1)
       AND c.budget_total - c.budget_spent - c.budget_reserved >= c.cost_per_completion AND c.owner_id<>?2
       AND NOT EXISTS (SELECT 1 FROM campaign_participations p WHERE p.campaign_id=c.id AND p.user_id=?2)
       AND (c.target_countries='[]' OR c.target_countries LIKE '%"' || ?3 || '"%')
       AND (?4 IS NULL OR c.category_id=?4) AND (?5 IS NULL OR c.platform=?5)
       AND (?6='' OR c.title LIKE '%' || ?6 || '%' OR c.description LIKE '%' || ?6 || '%')
       AND (?7 IS NULL OR c.created_at < ?7)
     ORDER BY c.created_at DESC LIMIT ?8`,
  ).bind(now, u.id, country, c.req.query('category') ?? null, c.req.query('platform') ?? null, q, c.req.query('before') ?? null, limit).all<any>();
  return c.json({ campaigns: results.map((r) => view(r, false)), nextCursor: results.length === limit ? results[limit - 1].created_at : null });
});

campaignRoutes.get('/campaigns/mine', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(`${SELECT} WHERE c.owner_id=? ORDER BY c.created_at DESC LIMIT 100`).bind(me(c).id).all<any>();
  return c.json({ campaigns: results.map((r) => view(r, true)) });
});

campaignRoutes.get('/campaigns/:id', requireAuth, async (c) => {
  const u = me(c); const id = c.req.param('id')!;
  const r = await c.env.DB.prepare(`${SELECT} WHERE c.id=?`).bind(id).first<any>();
  if (!r) return err(c, 404, 'Not found');
  const own = r.owner_id === u.id;
  if (!own && u.role !== 'admin' && r.status !== 'active') return err(c, 404, 'Not found');
  if (!own) c.executionCtx.waitUntil(c.env.DB.prepare(
    `INSERT INTO campaign_analytics (id,campaign_id,day,impressions) VALUES (?,?,?,1) ON CONFLICT(campaign_id,day) DO UPDATE SET impressions=impressions+1`,
  ).bind(crypto.randomUUID(), id, utcDay()).run());
  return c.json({ campaign: view(r, own || u.role === 'admin') });
});

// ── owner: create / edit / lifecycle ──
async function validateRules(c: any, d: z.infer<typeof campaignSchema>, userId: string) {
  const s = await loadCampaignSettings(c.env.DB);
  // Pay per task is set by the admin. Only custom tasks let the poster offer more than the minimum.
  const reward = d.actionType === 'custom' ? (d.rewardPerCompletion ?? rateFor(s, 'custom')) : rateFor(s, d.actionType);
  if (d.actionType === 'custom' && (reward < rateFor(s, 'custom') || reward > s.campaign_reward_max)) return `Pay per person must be between UGX ${rateFor(s, 'custom')} and UGX ${s.campaign_reward_max}`;
  const cost = costFor(reward, s.campaign_fee_percent);
  if (d.budgetTotal < Math.max(s.campaign_min_budget, cost)) return `Minimum budget is UGX ${Math.max(s.campaign_min_budget, cost).toLocaleString('en-US')}`;
  const start = d.startsAt ? Date.parse(d.startsAt) : Date.now();
  const end = d.endsAt ? Date.parse(d.endsAt) : start + 30 * 86400_000;
  if (end <= Date.now() || end <= start) return 'End date must be in the future and after the start date';
  if (end - start > 180 * 86400_000) return 'A campaign can run for at most 180 days';
  if (!(await c.env.DB.prepare(`SELECT 1 FROM campaign_categories WHERE id=? AND is_active=1`).bind(d.categoryId).first())) return 'Unknown category';
  if (d.mediaFileId && !(await c.env.DB.prepare(`SELECT 1 FROM uploaded_files WHERE id=? AND owner_id=?`).bind(d.mediaFileId, userId).first())) return 'Media file not found';
  // The link decides the platform. Short links are only followed for TikTok; other shorteners hide where a member would land.
  let info = parseLink(d.destinationUrl);
  if (info.short) {
    const full = await resolveShortLink(d.destinationUrl);
    if (!full) return 'We could not open that TikTok link. Open the video in TikTok, tap Share, Copy link, and paste the full link.';
    info = parseLink(full);
  }
  const host = new URL(info.url).hostname;
  if (info.platform === 'website' && isShortener(host)) return 'Shortened links are not allowed. Paste the full address.';
  const act = ACTIONS[d.actionType];
  if (info.platform === 'website' && d.actionType !== 'view' && d.actionType !== 'custom') return 'Likes, follows, comments and shares need a link on TikTok, YouTube, Instagram, Facebook or X. For other websites choose "Watch / visit".';
  if (info.platform === 'spotify' && !['view', 'like', 'follow'].includes(d.actionType)) return 'For Spotify choose "Watch / listen / visit", Like (save the song) or Follow (the artist).';
  if (d.actionType === 'subscribe' && info.platform !== 'youtube') return 'Subscribe is for YouTube channels. Use Follow for other platforms.';
  if (d.actionType === 'follow' && info.platform === 'youtube') return 'Use Subscribe for YouTube channels.';
  if (act.needs === 'content' && info.kind !== 'content') return `For "${act.label}", paste the link to one specific video or post.`;
  if (act.needs === 'profile' && info.kind !== 'profile') return `For "${act.label}", paste the link to the profile or channel page.`;
  if (info.platform === 'website' && (await isUrlFlagged(c.env.SAFE_BROWSING_KEY, info.url))) return 'That website is flagged as unsafe and cannot be promoted.';
  return { s, cost, reward, info, minSeconds: Math.max(s.participation_min_seconds, act.minSeconds, d.actionType === 'view' && (info.platform === 'spotify' || info.platform === 'youtube') ? 30 : 0), start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

campaignRoutes.post('/campaigns', requireAuth, requireVerified, async (c) => {
  const p = campaignSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return err(c, 400, p.error.issues[0]?.message ?? 'Invalid request');
  const u = me(c);
  if (!(await rateLimit(c.env.DB, `mkcamp:${u.id}`, 10, 3600))) return err(c, 429, 'Too many campaigns created. Try again later.');
  const open = await c.env.DB.prepare(`SELECT COUNT(*) n FROM campaigns WHERE owner_id=? AND status IN ('draft','pending_approval','active','paused')`).bind(u.id).first<{ n: number }>();
  const rules = await validateRules(c, p.data, u.id);
  if (typeof rules === 'string') return err(c, 400, rules);
  const ent = await getEntitlements(c.env.DB, u.id);
  if ((open?.n ?? 0) >= ent.limits.maxOpenCampaigns) return err(c, 409, `Your ${ent.name} plan allows ${ent.limits.maxOpenCampaigns} open campaigns. Upgrade in Plans, or finish or cancel one first.`);
  const d = p.data; const id = crypto.randomUUID(); const now = iso();
  await c.env.DB.prepare(
    `INSERT INTO campaigns (id,owner_id,title,description,category_id,platform,destination_url,media_file_id,target_countries,audience_category,budget_type,budget_total,
       reward_per_completion,cost_per_completion,min_seconds,daily_cap,starts_at,ends_at,status,created_at,updated_at,action_type,link_kind,embed_url,target_handle)
     VALUES (?,?,?,?,?,?,?,?,?,?, 'coins', ?,?,?,?,?,?,?, 'draft', ?,?, ?,?,?,?)`,
  ).bind(id, u.id, d.title, d.description, d.categoryId, rules.info.platform, rules.info.url, d.mediaFileId ?? null, JSON.stringify(d.targetCountries), d.audienceCategory ?? null,
         d.budgetTotal, rules.reward, rules.cost, rules.minSeconds, d.dailyCap ?? null, rules.start, rules.end, now, now,
         d.actionType, rules.info.kind, rules.info.embedUrl, rules.info.handle).run();
  return c.json({ id }, 201);
});

campaignRoutes.patch('/campaigns/:id', requireAuth, requireVerified, async (c) => {
  const p = campaignSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return err(c, 400, p.error.issues[0]?.message ?? 'Invalid request');
  const rules = await validateRules(c, p.data, me(c).id);
  if (typeof rules === 'string') return err(c, 400, rules);
  const d = p.data;
  const r = await c.env.DB.prepare(
    `UPDATE campaigns SET title=?3,description=?4,category_id=?5,platform=?6,destination_url=?7,media_file_id=?8,target_countries=?9,audience_category=?10,
       budget_total=?11,reward_per_completion=?12,cost_per_completion=?13,min_seconds=?14,daily_cap=?15,starts_at=?16,ends_at=?17,updated_at=?18,
       action_type=?19,link_kind=?20,embed_url=?21,target_handle=?22
     WHERE id=?1 AND owner_id=?2 AND status='draft' AND funded_at IS NULL`,
  ).bind(c.req.param('id')!, me(c).id, d.title, d.description, d.categoryId, rules.info.platform, rules.info.url, d.mediaFileId ?? null, JSON.stringify(d.targetCountries),
         d.audienceCategory ?? null, d.budgetTotal, rules.reward, rules.cost, rules.minSeconds, d.dailyCap ?? null, rules.start, rules.end, iso(),
         d.actionType, rules.info.kind, rules.info.embedUrl, rules.info.handle).run();
  return r.meta.changes ? c.json({ ok: true }) : err(c, 409, 'Only unsubmitted drafts can be edited');
});

campaignRoutes.post('/campaigns/:id/submit', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!;
  const row = await c.env.DB.prepare(`SELECT ends_at FROM campaigns WHERE id=? AND owner_id=?`).bind(id, me(c).id).first<{ ends_at: string | null }>();
  if (!row) return err(c, 404, 'Not found');
  if (row.ends_at && row.ends_at <= iso()) return err(c, 400, 'The end date has passed. Edit the campaign first.');
  const r = await submitCampaign(c.env.DB, id, me(c).id);
  if (r === 'insufficient') return err(c, 409, 'Not enough money in your wallet to fund this budget. Add money in the Shop.');
  if (r === 'not_draft') return err(c, 409, 'This campaign was already submitted');
  return c.json({ ok: true, status: 'pending_approval' });
});

campaignRoutes.post('/campaigns/:id/pause', requireAuth, async (c) => {
  const r = await c.env.DB.prepare(`UPDATE campaigns SET status='paused', updated_at=? WHERE id=? AND owner_id=? AND status='active'`).bind(iso(), c.req.param('id')!, me(c).id).run();
  return r.meta.changes ? c.json({ ok: true }) : err(c, 409, 'Only active campaigns can be paused');
});
campaignRoutes.post('/campaigns/:id/resume', requireAuth, async (c) => {
  const r = await c.env.DB.prepare(`UPDATE campaigns SET status='active', updated_at=? WHERE id=? AND owner_id=? AND status='paused' AND admin_hold=0`).bind(iso(), c.req.param('id')!, me(c).id).run();
  return r.meta.changes ? c.json({ ok: true }) : err(c, 409, 'This campaign cannot be resumed (it may be on hold by our team)');
});
campaignRoutes.post('/campaigns/:id/cancel', requireAuth, async (c) => {
  const r = await settleCampaign(c.env.DB, c.req.param('id')!, 'cancelled', { from: ['draft', 'pending_approval', 'active', 'paused'], ownerId: me(c).id });
  return r === 'settled' ? c.json({ ok: true }) : err(c, 409, 'This campaign cannot be cancelled');
});

campaignRoutes.get('/campaigns/:id/analytics', requireAuth, async (c) => {
  const u = me(c); const id = c.req.param('id')!;
  const own = await c.env.DB.prepare(`SELECT owner_id FROM campaigns WHERE id=?`).bind(id).first<{ owner_id: string }>();
  if (!own || (own.owner_id !== u.id && u.role !== 'admin')) return err(c, 404, 'Not found');
  const { results } = await c.env.DB.prepare(`SELECT day,impressions,unique_visitors,clicks,completions,spend,by_country,data_quality FROM campaign_analytics WHERE campaign_id=? ORDER BY day DESC LIMIT 90`).bind(id).all<any>();
  const t = results.reduce((a, r) => ({ impressions: a.impressions + r.impressions, visitors: a.visitors + r.unique_visitors, clicks: a.clicks + r.clicks, completions: a.completions + r.completions, spend: a.spend + r.spend }),
    { impressions: 0, visitors: 0, clicks: 0, completions: 0, spend: 0 });
  // Everything here is measured inside VIRAL BOOST. Nothing is imported from or inferred about third-party platforms.
  return c.json({ dataQuality: 'verified', note: 'Measured inside VIRAL BOOST. Not third-party platform views, likes or follows.', totals: t, days: results.map((r) => ({ ...r, by_country: JSON.parse(r.by_country) })) });
});

campaignRoutes.post('/campaigns/:id/report', requireAuth, requireVerified, async (c) => {
  const b = z.object({ reason: z.string().trim().min(5).max(300) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return err(c, 400, 'Tell us briefly what is wrong (5+ characters)');
  const id = c.req.param('id')!; const db = c.env.DB;
  const camp = await db.prepare(`SELECT owner_id FROM campaigns WHERE id=?`).bind(id).first<{ owner_id: string }>();
  if (!camp || camp.owner_id === me(c).id) return err(c, 404, 'Not found');
  await db.prepare(`INSERT OR IGNORE INTO campaign_reports (id,campaign_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)`).bind(crypto.randomUUID(), id, me(c).id, b.data.reason, iso()).run();
  const s = await loadCampaignSettings(db);
  const n = await db.prepare(`SELECT COUNT(*) n FROM campaign_reports WHERE campaign_id=? AND status='open'`).bind(id).first<{ n: number }>();
  if ((n?.n ?? 0) >= s.report_autopause_threshold) {
    const r = await db.prepare(`UPDATE campaigns SET status='paused', admin_hold=1, updated_at=? WHERE id=? AND status='active'`).bind(iso(), id).run();
    if (r.meta.changes) await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), camp.owner_id, 'campaign_auto_paused', 'medium', JSON.stringify({ campaignId: id, reports: n!.n }), iso()).run();
  }
  return c.json({ ok: true });
});

// ── participation ──
campaignRoutes.post('/campaigns/:id/start', requireAuth, requireVerified, async (c) => {
  const u = me(c); const db = c.env.DB;
  const b = await c.req.json().catch(() => ({})) as { turnstileToken?: string };
  if (!(await verifyTurnstile(c.env, b.turnstileToken, c.req.header('CF-Connecting-IP')))) return err(c, 400, 'Please complete the security check');
  if (!(await rateLimit(db, `start:${u.id}`, 30, 3600))) return err(c, 429, 'You are going too fast. Try again later.');
  const country = (await db.prepare(`SELECT country FROM users WHERE id=?`).bind(u.id).first<{ country: string }>())?.country ?? '';
  const r = await startParticipation(db, { campaignId: c.req.param('id')!, userId: u.id, userCountry: country, ipHash: await ipHash(c), s: await loadCampaignSettings(db) });
  if (!r.ok) return err(c, r.status, r.message, { code: r.code });
  return c.json({ participationId: r.participationId, token: r.token, minSeconds: r.minSeconds, destinationUrl: r.destinationUrl, startedAt: r.startedAt, expiresAt: r.expiresAt }, 201);
});

campaignRoutes.get('/participations/mine', requireAuth, async (c) => c.json({ participations: await openParticipations(c.env.DB, me(c).id) }));

campaignRoutes.post('/participations/:id/resume', requireAuth, async (c) => {
  const r = await resumeParticipation(c.env.DB, c.req.param('id')!, me(c).id);
  if (!r) return err(c, 404, 'This task is no longer open');
  const p = r.participation;
  return c.json({ participationId: p.id, token: r.token, destinationUrl: p.destination_url, minSeconds: p.min_seconds, startedAt: p.started_at, title: p.title, reward: p.reward_per_completion,
    actionType: p.action_type, platform: p.platform, embedUrl: p.embed_url, targetHandle: p.target_handle });
});

campaignRoutes.post('/participations/:id/complete', requireAuth, requireVerified, async (c) => {
  const u = me(c); const db = c.env.DB;
  const b = z.object({
    token: z.string().min(10).max(100), turnstileToken: z.string().optional(),
    confirm: z.boolean().optional(), proofText: z.string().max(300).optional(), proofFileId: z.string().uuid().nullable().optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return err(c, 400, 'Invalid request');
  if (!(await verifyTurnstile(c.env, b.data.turnstileToken, c.req.header('CF-Connecting-IP')))) return err(c, 400, 'Please complete the security check');
  if (!(await rateLimit(db, `complete:${u.id}`, 60, 3600))) return err(c, 429, 'You are going too fast. Try again later.');
  const s = await loadCampaignSettings(db);
  const r = await completeParticipation(db, { participationId: c.req.param('id')!, userId: u.id, token: b.data.token, s,
    proof: { confirm: b.data.confirm, text: b.data.proofText, fileId: b.data.proofFileId ?? null },
    check: (row, proof) => checkProof(c.env, u.id, row, proof) });
  if (!r.ok) return err(c, r.status, r.message, { code: r.code, secondsLeft: r.secondsLeft });
  if (r.pending && r.dueAt && Date.parse(r.dueAt) <= Date.now() + 2000) {   // due right now = instant-pay action; custom tasks wait for the poster
    // Instant payout: approve in the same request. If today's earning cap blocks it, it stays queued and the cron retries later.
    const paid = await approveSubmission(db, c.req.param('id')!, s, null);
    if (paid === 'approved') {
      await notify(db, u.id, 'money_received', 'Money received', `You earned UGX ${r.reward.toLocaleString('en-US')} for completing a task.`);
      try { await maybeQualifyReferral(db, u.id, s); } catch (e) { console.error('referral check failed', e); }
      return c.json({ ok: true, reward: r.reward });
    }
  }
  if (r.pending) {
    // Tell the advertiser once when the review queue goes from empty to non-empty (not on every submission).
    const camp = await db.prepare(`SELECT owner_id, title, (SELECT COUNT(*) FROM campaign_participations WHERE campaign_id=? AND status='submitted') n FROM campaigns WHERE id=?`).bind(r.campaignId, r.campaignId).first<any>();
    if (camp && camp.n === 1) await notify(db, camp.owner_id, 'submission_pending', 'New submission to review', `Someone completed a task on "${camp.title}". Review it in My campaigns, or it is approved automatically after ${s.review_hold_hours} hours.`);
    return c.json({ ok: true, pending: true, reward: r.reward, dueAt: r.dueAt });
  }
  await notify(db, u.id, 'money_received', 'Money received', `You earned UGX ${r.reward.toLocaleString('en-US')} for completing a task.`);
  try { await maybeQualifyReferral(db, u.id, s); } catch (e) { console.error('referral check failed', e); }   // never blocks the reward already paid
  return c.json({ ok: true, reward: r.reward });
});

// ── member: my claims waiting / decided ──
campaignRoutes.get('/participations/history', requireAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.status, p.submitted_at, p.review_due_at, p.reject_reason, p.disputed_at, c.title, c.action_type, c.platform, c.reward_per_completion reward
     FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.user_id=? AND p.status IN ('submitted','verified','rejected') AND c.action_type<>'view'
     ORDER BY p.submitted_at DESC LIMIT 30`,
  ).bind(me(c).id).all<any>();
  return c.json({ items: results.map((r) => ({ id: r.id, status: r.status, title: r.title, actionType: r.action_type, platform: r.platform, reward: r.reward,
    submittedAt: r.submitted_at, reviewDueAt: r.review_due_at, rejectReason: r.reject_reason, canDispute: r.status === 'rejected' && !r.disputed_at, disputed: !!r.disputed_at })) });
});

campaignRoutes.post('/participations/:id/dispute', requireAuth, async (c) => {
  const r = await disputeRejection(c.env.DB, c.req.param('id')!, me(c).id);
  if (r === 'ok') return c.json({ ok: true });
  return err(c, r === 'too_late' ? 409 : 404, r === 'too_late' ? 'The dispute window has closed' : 'Nothing to dispute here');
});

// ── advertiser: review queue ──
async function ownedOrAdmin(c: any, campaignId: string) {
  const u = me(c);
  const row = await c.env.DB.prepare(`SELECT owner_id FROM campaigns WHERE id=?`).bind(campaignId).first() as { owner_id: string } | null;
  return row && (row.owner_id === u.id || u.role === 'admin') ? row : null;
}

campaignRoutes.get('/campaigns/:id/submissions', requireAuth, async (c) => {
  const id = c.req.param('id')!;
  if (!(await ownedOrAdmin(c, id))) return err(c, 404, 'Not found');
  const status = c.req.query('status') === 'decided' ? `('verified','rejected')` : `('submitted')`;
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.status, p.submitted_at, p.review_due_at, p.proof_text, p.proof_file_id, p.reject_reason, u.username
     FROM campaign_participations p JOIN users u ON u.id=p.user_id WHERE p.campaign_id=? AND p.status IN ${status} ORDER BY p.submitted_at ${status === `('submitted')` ? 'ASC' : 'DESC'} LIMIT 100`,
  ).bind(id).all<any>();
  return c.json({ submissions: results.map((r) => ({ id: r.id, status: r.status, username: r.username, proofText: r.proof_text, screenshotUrl: r.proof_file_id ? `/api/files/${r.proof_file_id}` : null,
    submittedAt: r.submitted_at, reviewDueAt: r.review_due_at, rejectReason: r.reject_reason })) });
});

async function reviewable(c: any) {
  const row = await c.env.DB.prepare(`SELECT p.campaign_id FROM campaign_participations p WHERE p.id=?`).bind(c.req.param('id')!).first() as { campaign_id: string } | null;
  return row && (await ownedOrAdmin(c, row.campaign_id)) ? row : null;
}

campaignRoutes.post('/submissions/:id/approve', requireAuth, async (c) => {
  if (!(await reviewable(c))) return err(c, 404, 'Not found');
  if (!(await rateLimit(c.env.DB, `review:${me(c).id}`, 300, 3600))) return err(c, 429, 'Slow down a little.');
  const r = await approveSubmission(c.env.DB, c.req.param('id')!, await loadCampaignSettings(c.env.DB), me(c).id);
  if (r === 'approved') return c.json({ ok: true });
  return err(c, 409, r === 'cap' ? "This member has reached today's earning limit; it will be paid automatically tomorrow." : 'This submission was already reviewed');
});

campaignRoutes.post('/submissions/:id/reject', requireAuth, async (c) => {
  const b = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return err(c, 400, 'Give the member a short reason (3+ characters)');
  if (!(await reviewable(c))) return err(c, 404, 'Not found');
  if (!(await rateLimit(c.env.DB, `review:${me(c).id}`, 300, 3600))) return err(c, 429, 'Slow down a little.');
  const r = await rejectSubmission(c.env.DB, c.req.param('id')!, me(c).id, b.data.reason);
  return r === 'rejected' ? c.json({ ok: true }) : err(c, 409, 'This submission was already reviewed');
});

// ── referrals (own) ──
campaignRoutes.get('/referrals', requireAuth, async (c) => {
  const u = me(c); const db = c.env.DB;
  const code = (await db.prepare(`SELECT referral_code FROM users WHERE id=?`).bind(u.id).first<{ referral_code: string }>())?.referral_code;
  const { results } = await db.prepare(
    `SELECT r.status, r.created_at, d.username FROM referrals r JOIN users d ON d.id=r.referred_id WHERE r.referrer_id=? ORDER BY r.created_at DESC LIMIT 100`,
  ).bind(u.id).all<any>();
  const rule = await db.prepare(`SELECT coins, is_active FROM reward_rules WHERE key='referral'`).first<{ coins: number; is_active: number }>();
  const mask = (s: string) => s.slice(0, 2) + '***';
  return c.json({
    code, link: `${c.env.APP_URL}/register?ref=${code}`, rewardCoins: rule?.is_active ? rule.coins : 0,
    stats: { total: results.length, rewarded: results.filter((r) => r.status === 'rewarded').length, pending: results.filter((r) => ['pending', 'qualified'].includes(r.status)).length },
    referrals: results.map((r) => ({ username: mask(r.username), status: r.status, createdAt: r.created_at })),
  });
});
