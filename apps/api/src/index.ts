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
import { libraryRoutes } from './routes/library';
import { albumRoutes } from './routes/albums';
import { marketRoutes, adminMarketRoutes } from './routes/market';
import { orderRoutes, moneyRoutes, adminOrderRoutes } from './routes/orders';
import { releaseDueOrders } from './market/orders';
import { settleGifts } from './market/gifts';
import { artistMeta, castingMeta, gigMeta, itemMeta, providerMeta, rewriteHead, serviceMeta, sitemapWith, songMeta } from './lib/seo';
import { castingRoutes, adminCastingRoutes } from './casting/routes';
import { reminderRoutes, adminReminderRoutes } from './reminders/routes';
import { gigRoutes, adminGigRoutes } from './gigs/routes';
import { gigHousekeeping, CATEGORIES as GIG_CATEGORIES } from './gigs/service';
import { serviceRoutes, providerRoutes, reviewRoutes, adminServiceRoutes } from './gigs/services-routes';
import { runTaskReminders } from './reminders/tasks';
import { expireCasting, KIND_LABEL } from './casting/service';
import { artistPrefix, artistKey } from './lib/artistKey';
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
import { directPayRoutes, adminDirectPayRoutes } from './payments/direct-routes';
import { reconcileDirect } from './payments/direct';
import { apiHardening } from './lib/security';
import { smsRoutes, adminSmsRoutes } from './sms/routes';
import { reconcileSms, purgeSms } from './sms/orders';
import { videoRoutes } from './video/routes';
import { receiptRoutes } from './receipts/routes';
import { docRoutes, adminDocRoutes } from './docs/routes';
import { cardRoutes, adminCardRoutes } from './cards/routes';
import { videoPages } from './video/pages';
import { purgeVideoCache } from './video/store';
import { FEATURES, hiddenPath } from './lib/features';

const app = new Hono<{ Bindings: Env; Variables: { user: SessionUser | null } }>();

app.use('*', secureHeaders());
app.use('/api/*', apiHardening, originGuard, loadSession);
// Hidden features (see lib/features.ts): their member-facing API answers "not found". Nothing is deleted; admin routes are unaffected.
app.use('/api/*', async (c, next) => { const hidden = hiddenPath(c.req.path); return hidden ? c.json({ error: hidden }, 404) : next(); });
// Withdrawals are switched off for members. Existing requests stay visible to admins in Admin > Withdrawals.
app.post('/api/money/withdrawals', (c, next) => (FEATURES.withdrawals ? next() : c.json({ error: 'Withdrawals are not available right now.' }, 403)));

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', authRoutes);
app.route('/api', walletRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/pay', directPayRoutes);                         // gifts (no account needed), campaign and boost paid straight from mobile money
app.route('/api/admin/direct-payments', adminDirectPayRoutes);
// The visitor's country as Cloudflare sees it from the IP address (a hint for which prices and payment method to show; it is never trusted for security).
app.get('/api/geo', (c) => { const k = (c.req.header('CF-IPCountry') ?? '').toUpperCase(); return c.json({ country: /^[A-Z]{2}$/.test(k) && k !== 'XX' && k !== 'T1' ? k : null }, 200, { 'Cache-Control': 'private, no-store' }); });
app.route('/api/cards', cardRoutes);                            // Visa / Mastercard top-ups (off until an admin enables them)
app.route('/api/admin/cards', adminCardRoutes);
app.route('/api/docs', docRoutes);                              // stamps, invoices, quotations, certificates and verification
app.route('/api/admin/docs', adminDocRoutes);
app.route('/api/receipts', receiptRoutes);                      // receipts: saved history, reports, verification, admin-set price
app.route('/api/video', videoRoutes);                          // Video Hub: YouTube discovery (official API) and free-to-share downloads
app.route('/api/sms', smsRoutes);                              // bulk SMS (EgoSMS), paid from mobile money or the wallet
app.route('/api/admin/sms', adminSmsRoutes);
app.route('/api/casting', castingRoutes);                      // casting and gigs board
app.route('/api/admin/casting', adminCastingRoutes);
app.route('/api/reminders', reminderRoutes);                   // task reminder preferences and one-click unsubscribe
app.route('/api/admin/reminders', adminReminderRoutes);
app.route('/api/gigs', gigRoutes);                             // gigs and services: offers, negotiation, escrow
app.route('/api/admin/gigs', adminGigRoutes);
app.route('/api/services', serviceRoutes);                     // services with packages
app.route('/api/providers', providerRoutes);                   // public provider profiles
app.route('/api/reviews', reviewRoutes);
app.route('/api/admin/services', adminServiceRoutes);
app.route('/api/webhooks', webhookRoutes);          // POST /api/webhooks/livepay
app.route('/api/admin/payments', adminPaymentRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/admin', adminCampaignRoutes);
app.route('/api/files', fileRoutes);
app.route('/api/music', musicRoutes);
app.route('/api/library', libraryRoutes);
app.route('/api/albums', albumRoutes);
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

/** LivePay allows 50 status lookups per 15 minutes in total, so the two payment kinds share a budget of 3 lookups a minute. */
async function reconcileAll(env: Env) {
  const used = await reconcileBatch(env, 3);
  await reconcileDirect(env, 3 - used);
  await reconcileSms(env);
}

async function housekeeping(env: Env) {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(now),
    env.DB.prepare(`DELETE FROM email_verifications WHERE expires_at < ?`).bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
    env.DB.prepare(`DELETE FROM password_resets WHERE expires_at < ?`).bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
    env.DB.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(Math.floor(Date.now() / 1000) - 86400),
  ]);
  await purgeSms(env.DB);
  await expireCasting(env.DB);
  await gigHousekeeping(env.DB);
  await purgeVideoCache(env.DB).catch((e) => console.error('video purge failed', e));   // YouTube API data is kept at most 25 days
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

// ── public song / item pages: the same website, with each page's own title, picture and description for Google and share previews ──
const UUID = /^[0-9a-f-]{36}$/;
const base = (c: { env: Env }) => (c.env.APP_URL ?? '').replace(/\/$/, '');
const shellOf = (c: { req: { url: string }; env: Env }) => c.env.ASSETS!.fetch(new Request(new URL('/', c.req.url)));

app.get('/song/:id', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const id = c.req.param('id');
  const t = UUID.test(id) ? await c.env.DB.prepare(`SELECT id,title,artist_name,genre,plays,downloads,duration_sec,cover_key,created_at FROM tracks WHERE id=? AND status='live'`).bind(id).first<any>() : null;
  const shell = await shellOf(c);
  return t ? rewriteHead(shell, songMeta(base(c), t))
           : rewriteHead(shell, { title: 'Song not found | VIRAL BOOST', description: 'This song is no longer available.', url: `${base(c)}/song/${id}`, image: `${base(c)}/og-image.png`, ogType: 'website', noindex: true }, 404);
});

app.get('/item/:id', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const id = c.req.param('id');
  const l = UUID.test(id) ? await c.env.DB.prepare(`SELECT l.id,l.title,l.description,l.price_ugx,l.location,l.category,l.condition,l.status,(SELECT COUNT(*) FROM listing_photos p WHERE p.listing_id=l.id) AS photos FROM listings l WHERE l.id=? AND l.status IN ('active','sold')`).bind(id).first<any>() : null;
  const shell = await shellOf(c);
  return l ? rewriteHead(shell, { ...itemMeta(base(c), l), noindex: l.status !== 'active' })
           : rewriteHead(shell, { title: 'Item not found | VIRAL BOOST', description: 'This item is no longer available.', url: `${base(c)}/item/${id}`, image: `${base(c)}/og-image.png`, ogType: 'website', noindex: true }, 404);
});

app.get('/artist/:key', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const key = c.req.param('key'); const prefix = artistPrefix(key);
  const a = prefix ? await c.env.DB.prepare(`SELECT u.id, u.username, u.artist_name, u.artist_bio, (SELECT COUNT(*) FROM tracks t WHERE t.owner_id=u.id AND t.status='live') AS songs, (SELECT COALESCE(SUM(plays),0) FROM tracks t WHERE t.owner_id=u.id AND t.status='live') AS plays FROM users u WHERE u.id LIKE ? AND u.artist_status='approved' AND u.status='active' LIMIT 1`).bind(prefix + '%').first<any>() : null;
  const shell = await shellOf(c);
  return a ? rewriteHead(shell, artistMeta(base(c), { key: artistKey(a.artist_name || a.username, a.id), name: a.artist_name || a.username, bio: a.artist_bio, songs: a.songs, plays: a.plays }))
           : rewriteHead(shell, { title: 'Artist not found | VIRAL BOOST', description: 'This artist page is not available.', url: `${base(c)}/artist/${key}`, image: `${base(c)}/og-image.png`, ogType: 'website', noindex: true }, 404);
});

app.get('/casting/:id', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const id = c.req.param('id');
  const p = UUID.test(id) ? await c.env.DB.prepare(`SELECT id,title,description,location,kind,pay_type,pay_ugx FROM casting_posts WHERE id=? AND status='live' AND expires_at>?`).bind(id, new Date().toISOString()).first<any>() : null;
  const shell = await shellOf(c);
  return p ? rewriteHead(shell, castingMeta(base(c), { id: p.id, title: p.title, description: p.description, location: p.location, kindLabel: KIND_LABEL[p.kind] ?? 'Talent', pay: p.pay_type === 'paid' ? `Paid: UGX ${Number(p.pay_ugx).toLocaleString('en-US')}` : p.pay_type === 'unpaid' ? 'Unpaid' : 'Pay negotiable' }))
           : rewriteHead(shell, { title: 'Casting post closed | VIRAL BOOST', description: 'This casting post is closed or no longer available.', url: `${base(c)}/casting/${id}`, image: `${base(c)}/og-image.png`, ogType: 'website', noindex: true }, 404);
});

const notFoundMeta = (c: any, path: string, title: string) => ({ title: `${title} | VIRAL BOOST`, description: 'This page is not available.', url: `${base(c)}${path}`, image: `${base(c)}/og-image.png`, ogType: 'website' as const, noindex: true });

app.get('/gig/:id', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const id = c.req.param('id');
  const g = UUID.test(id) ? await c.env.DB.prepare(`SELECT id,title,description,location,category,budget_ugx FROM gigs WHERE id=? AND status='open' AND service_id IS NULL AND expires_at>?`).bind(id, new Date().toISOString()).first<any>() : null;
  const shell = await shellOf(c);
  return g ? rewriteHead(shell, gigMeta(base(c), { id: g.id, title: g.title, description: g.description, location: g.location, categoryLabel: GIG_CATEGORIES[g.category] ?? 'Gig', budgetUgx: g.budget_ugx }))
           : rewriteHead(shell, notFoundMeta(c, `/gig/${id}`, 'Gig closed'), 404);
});

app.get('/service/:id', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const id = c.req.param('id');
  const s = UUID.test(id) ? await c.env.DB.prepare(`SELECT s.id, s.title, s.description, s.location, s.category, u.username AS provider, (SELECT MIN(price_ugx) FROM service_packages p WHERE p.service_id=s.id) AS from_ugx,
      (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.service_id=s.id AND r.status='visible') AS rating, (SELECT COUNT(*) FROM reviews r WHERE r.service_id=s.id AND r.status='visible') AS reviews
      FROM services s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.status='active' AND u.status='active'`).bind(id).first<any>() : null;
  const shell = await shellOf(c);
  return s ? rewriteHead(shell, serviceMeta(base(c), { id: s.id, title: s.title, description: s.description, location: s.location, categoryLabel: GIG_CATEGORIES[s.category] ?? 'Service', provider: s.provider, fromUgx: s.from_ugx ?? 0, rating: s.rating, reviews: s.reviews }))
           : rewriteHead(shell, notFoundMeta(c, `/service/${id}`, 'Service not available'), 404);
});

app.get('/provider/:username', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const name = c.req.param('username');
  const u = await c.env.DB.prepare(`SELECT u.id, u.username, (SELECT COUNT(*) FROM gig_orders o WHERE o.provider_id=u.id AND o.status='completed') AS completed, (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.provider_id=u.id AND r.status='visible') AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.provider_id=u.id AND r.status='visible') AS reviews, (SELECT COUNT(*) FROM services s WHERE s.user_id=u.id AND s.status='active') AS services FROM users u WHERE u.username=? AND u.status='active'`).bind(name.slice(0, 40)).first<any>();
  const shell = await shellOf(c);
  return u && (u.services > 0 || u.completed > 0 || u.reviews > 0) ? rewriteHead(shell, providerMeta(base(c), { username: u.username, completed: u.completed, rating: u.rating, reviews: u.reviews }))
           : rewriteHead(shell, notFoundMeta(c, `/provider/${name}`, 'Provider not found'), 404);
});

// The YouTube Video Hub is hidden (FEATURES.youtubeVideo = false): these addresses show the normal "page not found" screen and stay out of search results.
const hiddenVideoPage = async (c: any) => { if (!c.env.ASSETS) return c.notFound(); return rewriteHead(await shellOf(c), notFoundMeta(c, new URL(c.req.url).pathname, 'Page not found'), 404); };
if (FEATURES.youtubeVideo) app.route('/', videoPages);                // /video, /video/<category>, /video/<id>/<title>, /video/channel/<id>, /video-sitemap.xml
else { app.get('/video', hiddenVideoPage); app.get('/video/*', hiddenVideoPage); app.get('/video-sitemap.xml', (c) => c.notFound()); }

app.get('/sitemap.xml', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const staticXml = await (await c.env.ASSETS.fetch(new Request(new URL('/sitemap.xml', c.req.url)))).text();
  const [songs, items, artists, castings, gigsOpen, svcs, provs] = await Promise.all([
    c.env.DB.prepare(`SELECT id, created_at FROM tracks WHERE status='live' ORDER BY created_at DESC LIMIT 2000`).all<{ id: string; created_at: string }>(),
    c.env.DB.prepare(`SELECT id, updated_at FROM listings WHERE status='active' ORDER BY created_at DESC LIMIT 2000`).all<{ id: string; updated_at: string }>(),
    c.env.DB.prepare(`SELECT u.id, u.username, u.artist_name, u.created_at FROM users u WHERE u.artist_status='approved' AND u.status='active' AND EXISTS (SELECT 1 FROM tracks t WHERE t.owner_id=u.id AND t.status='live') LIMIT 2000`).all<any>(),
    c.env.DB.prepare(`SELECT id, updated_at FROM casting_posts WHERE status='live' AND expires_at>? ORDER BY created_at DESC LIMIT 1000`).bind(new Date().toISOString()).all<{ id: string; updated_at: string }>(),
    c.env.DB.prepare(`SELECT id, updated_at FROM gigs WHERE status='open' AND service_id IS NULL AND expires_at>? ORDER BY created_at DESC LIMIT 1000`).bind(new Date().toISOString()).all<{ id: string; updated_at: string }>(),
    c.env.DB.prepare(`SELECT s.id, s.updated_at FROM services s JOIN users u ON u.id=s.user_id WHERE s.status='active' AND u.status='active' ORDER BY s.created_at DESC LIMIT 2000`).all<{ id: string; updated_at: string }>(),
    c.env.DB.prepare(`SELECT u.username, u.created_at FROM users u WHERE u.status='active' AND EXISTS (SELECT 1 FROM services s WHERE s.user_id=u.id AND s.status='active') LIMIT 2000`).all<{ username: string; created_at: string }>(),
  ]);
  const urls = [
    ...songs.results.map((r) => ({ loc: `${base(c)}/song/${r.id}`, lastmod: r.created_at.slice(0, 10) })),
    ...items.results.map((r) => ({ loc: `${base(c)}/item/${r.id}`, lastmod: r.updated_at.slice(0, 10) })),
    ...artists.results.map((r: any) => ({ loc: `${base(c)}/artist/${artistKey(r.artist_name || r.username, r.id)}`, lastmod: r.created_at.slice(0, 10) })),
    ...castings.results.map((r) => ({ loc: `${base(c)}/casting/${r.id}`, lastmod: r.updated_at.slice(0, 10) })),
    ...gigsOpen.results.map((r) => ({ loc: `${base(c)}/gig/${r.id}`, lastmod: r.updated_at.slice(0, 10) })),
    ...svcs.results.map((r) => ({ loc: `${base(c)}/service/${r.id}`, lastmod: r.updated_at.slice(0, 10) })),
    ...provs.results.map((r) => ({ loc: `${base(c)}/provider/${encodeURIComponent(r.username)}`, lastmod: r.created_at.slice(0, 10) })),
  ];
  return new Response(sitemapWith(staticXml, urls), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
});

export default {
  fetch: app.fetch,
  scheduled(_e: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(Promise.all([reconcileAll(env), runTaskReminders(env).catch((e) => console.error('task reminders failed', e)), housekeeping(env), campaignTick(env), releaseDueOrders(env.DB), settleGifts(env.DB)]));
  },
};
