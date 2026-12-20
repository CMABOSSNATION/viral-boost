# VIRAL BOOST × LivePay — setup & open items

## Wire-up
```ts
// src/index.ts
app.route('/api/payments', paymentRoutes);
app.route('/api/webhooks', webhookRoutes);        // -> POST /api/webhooks/livepay (public)
app.route('/api/admin/payments', adminPaymentRoutes);
export default {
  fetch: app.fetch,
  scheduled: (_e: ScheduledEvent, env: PaymentEnv, ctx: ExecutionContext) => ctx.waitUntil(reconcileBatch(env)),
};
```
wrangler.toml: `[triggers] crons = ["* * * * *"]` and vars `LIVEPAY_WEBHOOK_URL = "https://<your-worker>/api/webhooks/livepay"`.

Secrets: `wrangler secret put LIVEPAY_API_KEY | LIVEPAY_ACCOUNT_NUMBER | LIVEPAY_WEBHOOK_SECRET`
Migrate: `wrangler d1 migrations apply <db> --remote`

## BLOCKERS to resolve before going live
1. **IP whitelisting vs Workers.** LivePay docs list a 403 "IP X not allowed". Workers have no fixed egress IP.
   Ask support@livepay.me whether your account can run with no whitelist, or what they offer. Test collect-money from a deployed Worker first.
2. **Webhook signature spec** (docs.livepay.me/webhooks) could not be retrieved. `buildSignedString`, hex encoding and timestamp unit in
   `livepay.ts` are marked [UNCONFIRMED]. Wrong guess = webhooks rejected (safe); cron polling still credits.
3. **Transaction-status response shape** (docs.livepay.me/transaction-status) unconfirmed. `normalizeStatus` credits only on explicit success words.
4. Refunds: no refund endpoint in the LivePay docs index. `refunded` status exists; process manually + compensating ledger entry.
5. (Done in Phase 2) Payment success/failure now create in-app notifications.

## Guarantees
- Price/coins from server `coin_packages`; amounts snapshotted on the payment row.
- Coins credited only inside `creditPurchase` after a LivePay status check (webhook, poll, cron or admin reconcile all go through it).
- Idempotent: guarded batch + UNIQUE ledger reference `purchase:<payment_id>`; ledger rows are trigger-protected from UPDATE/DELETE.
- Amount mismatch or odd transitions -> `needs_review=1`, no credit.

## Testing (no real money)
Unit-test `buildSignedString`/`normalizeStatus`/`creditPurchase` against local D1 (miniflare). Replay `creditPurchase` 10× concurrently: expect one ledger row.
