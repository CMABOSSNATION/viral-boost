# Patch 0014: Music icon, direct mobile-money payments, security hardening

## What is new
- **Music icon** on the first screen (home page, and the app dashboard): new designed icon, a "Free music" button at the top and a Music card with this week's top songs. Phone home-screen shortcut "Music" (long-press the installed app icon).
- **Gift from mobile money, no account needed**: any song page > "Gift ... with mobile money". Guests: UGX 500 to 200,000. Members: up to 500,000, or from the wallet as before.
- **Members pay directly** (without topping up first) for a **campaign budget** (My campaigns > Pay with mobile money) and an **item boost** (item page > Boost with mobile money).
- Money rules are the same as the wallet: price set by the server, credited only after LivePay confirms, once only, covered by tests. If a purchase cannot be completed, the money stays in the member's wallet.
- Admin: `GET /api/admin/direct-payments` (add `?needsReview=1`) and `POST /api/admin/direct-payments/:id/reconcile`. No admin screen yet.

## Security changes
- Stricter CSRF check (browser-marked cross-site writes with no Origin are refused).
- Every API answer: no-store caching, locked-down CSP, JSON bodies over 64 KB refused.
- Passwords: 8+ characters, common/obvious ones refused (existing accounts unaffected until they change it).
- Withdrawals: flagged in Admin > Fraud flags when requested within 24 h of a password reset, or to a number that is not the account's own.
- Payment prompts: per-number limits, per-connection limits, Turnstile for guests (when switched on), site-wide LivePay budget protected from polling.
- Page numbers can no longer break SQL; guest payment status needs a secret only the payer's browser holds.

## Termux steps
    cd ~/viral-boost            # your repository folder
    unzip -o ~/storage/downloads/patch-0014.zip
    git add -A && git status
    git commit -m "Music icon, direct mobile money payments, security hardening"
    git push
Then watch the GitHub Actions run turn green (it applies migration 0014 and deploys).

## Check after deploy
1. Open the site signed out: the Music button and card are at the top. Tap a song > Gift > pay UGX 500 with your own number.
2. Artist account > Music > artist stats shows the gift. Admin > payments shows it.
3. Open the site on the phone, Add to Home screen, long-press the icon: "Music".

## What could go wrong
- LivePay "IP not allowed": the prompt will not send (same blocker as deposits).
- Guest gifts blocked with "security check": you set TURNSTILE_SECRET on the Worker but not VITE_TURNSTILE_SITEKEY in the build.
- Webhook signature is still [UNCONFIRMED] (LIVEPAY_NOTES.md): payments then confirm by polling, up to about a minute slower.
