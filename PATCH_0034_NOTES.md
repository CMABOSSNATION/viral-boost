# Patch 0034: new look, social promotions / withdrawals / YouTube hidden

## Hidden, not deleted
Three switches decide what members and the public can see. Nothing was removed from the code, the database or the admin console.

| Switch | Where | What it hides |
|---|---|---|
| `socialPromos` | `apps/web/src/lib/features.ts` and `apps/api/src/lib/features.ts` | TikTok / Instagram / Facebook / X / YouTube campaigns, Discover tasks, My campaigns, Surveys, Referrals, Connected social accounts, campaign analytics, the public Business, Creators, Pricing, Earn online and Social media marketing pages, the Terms "Campaigns" section |
| `withdrawals` | same two files | Withdraw buttons and the Earnings page (`/earnings` goes to Wallet). `POST /api/money/withdrawals` answers 403. Admin > Withdrawals still works for old requests |
| `youtubeVideo` | same two files | The Video Hub (`/video...`, `/api/video/...`), the video sitemap, the mini YouTube player |

To bring something back: change `false` to `true` in BOTH files, move the CSP hosts back into `frame-src` in `apps/web/public/_headers` if you restore embeds, remove `"hidden": true` from the matching pages in `apps/web/site.config.json`, and redeploy.
Old FAQ answers about campaigns, social platforms and withdrawals are kept in `apps/web/src/content/faq.social-promos.json`.

## New look (from the screenshot)
- Dark indigo/violet theme by default (people who chose light keep light). New palette in `tailwind.config.js`.
- App shell (`components/Layout.tsx`): menu button, stacked VIRAL / BOOST logo, gold wallet pill, account menu; a side menu with Home, Discover, Music, Market, Gigs & Services, Promote, Docs, Alerts, wallet card with Top Up, Settings, Support, Logout and Go Premium. The menu button folds the side menu away.
- Home (`pages/Dashboard.tsx`): Welcome back, plan chip, four module cards (Music, Gigs & services, Marketplace, Promote), Quick Access (Docs, Bulk SMS, Create, Wallet, Settings) and the Grow / Stream / Earn banner.
- New pages: `/promote` (boost an item, bulk SMS, share your music), `/discover` (new across music, market and gigs while tasks are hidden), `/settings`, `/support`. "Create" opens a sheet of everything a member can make.

## Copy
Tagline is now "Grow. Stream. Earn." Rewritten: public Home, How it works, Features, Top up, FAQ, site descriptions and page titles (`site.config.json`), Terms and Privacy wording, landing pages, `index.html`, manifest.

## Known limits
- Plan features in the database still describe campaigns ("Up to 3 open campaigns"). Edit them in Admin > Plans before selling Premium, or hide Go Premium.
- Money already in wallets from earlier tasks cannot be withdrawn while `withdrawals` is off.
