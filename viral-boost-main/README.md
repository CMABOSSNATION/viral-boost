# VIRAL BOOST

> **Testing on your phone?** See `TERMUX.md` (one command, no accounts needed).

Monorepo: `apps/api` (Cloudflare Worker, Hono, D1) and `apps/web` (React, Vite, Tailwind).
One Worker serves both the API and the built web app (same origin).

## First deploy (phone-friendly, via GitHub Actions)
1. Cloudflare: create D1 `socialboost`, put its id in `apps/api/wrangler.toml`; set the `REPLACE` values and `ADMIN_EMAILS`.
2. GitHub repo secrets: `CLOUDFLARE_API_TOKEN` (Workers + D1 edit), `CLOUDFLARE_ACCOUNT_ID`.
3. Worker secrets (Cloudflare dashboard > Worker > Settings > Variables, as *secrets*):
   `IP_HASH_SALT` (any long random string), `RESEND_API_KEY`, `LIVEPAY_API_KEY`, `LIVEPAY_ACCOUNT_NUMBER`, `LIVEPAY_WEBHOOK_SECRET`.
4. Push to `main`: the workflow typechecks, builds, migrates D1 and deploys.
5. Register with the email in `ADMIN_EMAILS`, verify it: that account becomes admin.

See `LIVEPAY_NOTES.md` for payment blockers (IP whitelisting, webhook spec).

## Phase 2 (added)
- Reward engine (`lib/rewards.ts`): amounts, caps and on/off come from `reward_rules`; grants are idempotent per `uniqueId`.
- Admin API `/api/admin/*`: overview, packages, rewards, settings, coin adjust/reverse (audited, confirmation required), audit log, payments.
- Web: shop checkout (MTN/Airtel, status polling), wallet + payment history, notifications, admin console.
- Known limits: `coin_expiry_days` is stored but not enforced yet; daily reward cap can overshoot by 1 under simultaneous grants.

## Phase 3 (added): campaign marketplace
- Advertisers fund campaigns with Social Coins (budget is escrowed on submit, unused budget refunded when the campaign ends or is cancelled/rejected).
  Each verified visit costs `reward + platform fee` (fee % is an admin setting).
- Users start a task (budget slice is reserved atomically), open the campaign, wait the minimum time, then claim.
  Only a visit inside VIRAL BOOST is verified. Nothing is claimed about likes/follows/subscribes on other platforms.
- Protections: one attempt per user per campaign, server task tokens, minimum dwell time, per-campaign daily cap, per-IP limit,
  daily earning cap per user, optional Turnstile, reports with auto-pause, admin approval.
- Referrals pay after email verification + first verified task; same-network signups are held for admin review.
- Cron (every minute): releases stale tasks, completes finished campaigns, retries referral payouts, reconciles payments.
- Not yet: direct-money (LivePay) campaign budgets, surveys / market-research tasks, social account connections.
- New migration: `0004_campaigns_v2.sql`. Optional: enable R2 in `wrangler.toml` for media uploads.

## Phase 4 (added): dashboards, subscriptions, expiry, admin tools
- **Subscriptions** (Free / Creator / Business / Agency): paid with MTN/Airtel via LivePay, same verified-then-fulfilled flow as coins.
  Same plan again stacks time; a different plan replaces the old one immediately (no proration). Prices and limits are editable in Admin > Plans.
  Enforced today: open-campaign limit, advanced analytics, CSV reports, priority review queue. Team seats / client workspaces are NOT built yet.
- **Coin expiry** (Admin > Settings > `coin_expiry_days`, 0 = off): only *earned* coins expire, purchased coins never do. FIFO lot accounting over the
  immutable ledger; expiry is a normal ledger entry. Runs once a day via cron. Users are warned 7 days ahead in Wallet.
- **Analytics + CSV**: personal dashboard (30-day earned/spent chart), advertiser analytics (views/clicks/completions, spend, countries), CSV exports
  (own coin history on every plan; campaign reports on paid plans; payments/ledger/users for admins, audit-logged). Everything shown is measured inside
  VIRAL BOOST and labelled as such. Nothing is imported or invented from third-party platforms.
- **Admin**: user search and detail, suspend / restore / verify email, fraud-flag review, plans editor, charted overview. New migration `0005_subscriptions.sql`
  (rebuilds `payments`, preserving existing rows).
- Web app now depends on `recharts`.

## Phase 5 (added): public site, social connections, surveys
- **Public site** (13 pages): home, how it works, features, coins, pricing, business (live cost estimator), creators, FAQ, contact, terms, privacy, login, register.
  Prices/packages/plans come from the API, so they always match what admins set. Light/dark theme, skip links, one `main` per page, visible focus, reduced-motion support,
  contrast-checked palette (WCAG AA), code-split routes, strict CSP and security headers (`public/_headers`), PWA manifest.
- **SEO**: `scripts/prerender.mjs` (runs after `vite build`) writes a real HTML head per page (title, canonical, Open Graph/Twitter for WhatsApp/Facebook previews,
  JSON-LD incl. FAQPage), plus `sitemap.xml` and `robots.txt`. App pages are `noindex` and disallowed.
- **Brand**: logo mark + wordmark (`components/Logo.tsx`), favicon, app icons, 1200x630 share image (`apps/web/public`).
- **Social connections**: YouTube, X, Facebook, Instagram, TikTok via each platform's official OAuth, read-only, tokens AES-GCM encrypted. A platform is usable only when its
  credentials are set AND an admin adds it to Settings > `social_enabled_platforms`. YouTube also lists recent videos to promote. Others use paste-a-link.
- **Surveys / market research** (Admin > Surveys): builder with attention checks, per-survey capacity, minimum-time rule, rewards from the editable reward rules,
  anonymous aggregated results and CSV.
- **Contact inbox** (Admin > Inbox) with honeypot + rate limits (+ optional Turnstile).
- New migration `0006_social_surveys_contact.sql`. The app analytics page moved to `/analytics` (the public `/business` is the marketing page).

## Launch checklist (things only you can do)
1. `apps/web/site.config.json`: set `url`, `supportEmail`, confirm `legalName`/`location`. Set GitHub variable `SITE_URL` to the same URL.
2. Have a lawyer review Terms and Privacy, then set `"legalReviewed": true` (this removes the draft banner).
3. Worker secrets: `IP_HASH_SALT`, `RESEND_API_KEY`, the three `LIVEPAY_*`, and `SOCIAL_TOKEN_KEY` (`openssl rand -base64 32`).
4. LivePay: resolve IP-whitelisting for Workers and supply the webhook/status specs (see `LIVEPAY_NOTES.md`).
5. For each social platform: create the developer app, register the redirect URL `https://<your-domain>/api/social/<platform>/callback`, pass the platform's app review,
   add its secrets, then enable it in Admin > Settings. Meta's API version is configurable (`META_GRAPH_VERSION`). TikTok has announced a migration for its user-info API: re-check its docs before enabling.
6. Optional: R2 bucket for campaign media, Turnstile keys, a custom domain.

## Phase 6 (added): real-content campaigns
- A campaign is now one **action on a public link**: Watch / visit, Like, Follow, Subscribe (YouTube), Comment or Share, on TikTok, YouTube, Instagram, Facebook, X or any website.
  The platform is read from the link (`lib/links.ts`); TikTok share links (`vm.tiktok.com`) are resolved; the platform's public embed player is shown in Discover. No platform permission or API key is needed.
- We cannot see inside other platforms, so like/follow/comment/share claims are **held**: the member hands in proof (confirm tick, own username, or the exact comment, optional screenshot with R2),
  the advertiser approves or rejects in My campaigns > Review claims, and anything unreviewed is paid automatically after `review_hold_hours` (Admin > Settings, default 24).
- Abuse controls: rewards waiting for review count against the member's daily cap, duplicate comments are refused, members with `max_rejections_per_week` rejections are blocked from these tasks,
  rejections can be disputed (lands in Admin > Fraud flags), and advertisers who reject most claims are flagged. Rejected/expired claims release the reserved budget (refunded if the campaign already ended).
- Optional: `SAFE_BROWSING_KEY` (Google Safe Browsing) checks ordinary-website links. URL shorteners (other than TikTok's) are refused.
- New migration `0007_engagement.sql`. First automated tests: `npm test` (`apps/api/tests`), run by CI on every push and before every deploy.
- Not built: verification through platform APIs, admin override of a disputed rejection (use Admin > coin adjust for now).

## Patch 0034: new look and hidden features
Social media promotions, withdrawals and the YouTube Video Hub are hidden behind switches in `apps/web/src/lib/features.ts` and `apps/api/src/lib/features.ts`. See `PATCH_0034_NOTES.md`.
