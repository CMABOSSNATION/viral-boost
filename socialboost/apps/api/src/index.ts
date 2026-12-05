import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import type { Env } from './env';
import { originGuard, loadSession, type SessionUser } from './middleware/auth';
import { authRoutes } from './routes/auth';
import { walletRoutes } from './routes/wallet';
import { adminRoutes } from './routes/admin';
import { campaignRoutes } from './routes/campaigns';
import { adminCampaignRoutes } from './routes/admin-campaigns';
import { fileRoutes } from './routes/files';
import { musicRoutes, adminMusicRoutes } from './routes/music';
import { marketRoutes, adminMarketRoutes } from './routes/market';
import { orderRoutes, moneyRoutes, adminOrderRoutes } from './routes/orders';
import { releaseDueOrders } from './market/orders';
import { settleGifts } from './market/gifts';
import { subscriptionRoutes } from './routes/subscriptions';
import { analyticsRoutes, adminAnalyticsRoutes } from './routes/analytics';
import { adminUserRoutes } from './routes/admin-users';
import { socialRoutes } from './routes/social';
import { surveyRoutes, adminSurveyRoutes } from './routes/surveys';
import { contactRoutes, adminContactRoutes } from './routes/contact';
import { surveyMaintenance } from './surveys/service';
import { expireSubscriptions } from './lib/entitlements';
import { runCoinExpiry } from './lib/expiry';
import { getSetting } from './lib/settings';
import { rateLimit } from './lib/ratelimit';
import { loadCampaignSettings } from './campaigns/config';
import { expireStaleParticipations, autoSettleCampaigns } from './campaigns/lifecycle';
import { autoApproveDue } from './campaigns/review';
import { retryQualifiedReferrals } from './campaigns/referrals';
import { paymentRoutes, webhookRoutes, adminPaymentRoutes } from './payments/routes';
import { reconcileBatch } from './payments/service';

const app = new Hono<{ Bindings: Env; Variables: { user: SessionUser | null } }>();

app.use('*', secureHeaders());
app.use('/api/*', originGuard, loadSession);

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', authRoutes);
app.route('/api', walletRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/webhooks', webhookRoutes);          // POST /api/webhooks/livepay
app.route('/api/admin/payments', adminPaymentRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/admin', adminCampaignRoutes);
app.route('/api/files', fileRoutes);
app.route('/api/music', musicRoutes);
app.route('/api/admin', adminMusicRoutes);
app.route('/api/market', marketRoutes);
app.route('/api/admin', adminMarketRoutes);
app.route('/api/orders', orderRoutes);
app.route('/api/money', moneyRoutes);
app.route('/api/admin', adminOrderRoutes);
app.route('/api', campaignRoutes);
app.route('/api', subscriptionRoutes);
app.route('/api', analyticsRoutes);
app.route('/api/admin', adminAnalyticsRoutes);
app.route('/api/admin', adminUserRoutes);
app.route('/api', socialRoutes);
app.route('/api', surveyRoutes);
app.route('/api/admin', adminSurveyRoutes);
app.route('/api', contactRoutes);
app.route('/api/admin', adminContactRoutes);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => { console.error(err); return c.json({ error: 'Internal error' }, 500); });

async function housekeeping(env: Env) {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(now),
    env.DB.prepare(`DELETE FROM email_verifications WHERE expires_at < ?`).bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
    env.DB.prepare(`DELETE FROM password_resets WHERE expires_at < ?`).bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
    env.DB.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(Math.floor(Date.now() / 1000) - 86400),
  ]);
}

async function campaignTick(env: Env) {
  const s = await loadCampaignSettings(env.DB);
  await expireStaleParticipations(env.DB, s.participation_window_minutes);
  await autoApproveDue(env.DB, s);
  await autoSettleCampaigns(env.DB);
  await retryQualifiedReferrals(env.DB);
  await expireSubscriptions(env.DB);
  await surveyMaintenance(env.DB);
  await env.DB.prepare(`DELETE FROM oauth_states WHERE expires_at < ?`).bind(new Date(Date.now() - 86400_000).toISOString()).run();
  // Coin expiry runs once per UTC day (the limiter key is the gate).
  if (await rateLimit(env.DB, `cron:coin-expiry:${new Date().toISOString().slice(0, 10)}`, 1, 86400)) {
    await runCoinExpiry(env.DB, await getSetting<number>(env.DB, 'coin_expiry_days', 0));
  }
}

export default {
  fetch: app.fetch,
  scheduled(_e: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(Promise.all([reconcileBatch(env), housekeeping(env), campaignTick(env), releaseDueOrders(env.DB), settleGifts(env.DB)]));
  },
};
