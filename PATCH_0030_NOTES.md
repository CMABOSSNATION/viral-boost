# Patch 0030: Visa / Mastercard top-ups for international customers  [applies on top of 0029]

Everything is OFF until an admin turns it on. Nothing changes for Ugandan mobile-money customers.

## What was built
- Wallet stays in UGX. A card customer pays USD packages (default $5, $10, $25, $50, $100) and the wallet receives USD x "UGX per $1" (default 2,400) plus an optional bonus (default 5% on $50 and $100). The credit is fixed when the payment starts. Lower "UGX per $1" = international customers pay more per feature, and the 10% + $0.40 LivePay card fee is covered.
- Card details are typed on LivePay's own page, never on our site or stored by us.
- Money is added only after LivePay's status check says successful (a webhook alone never credits), once only, and only if the paid amount matches. A mismatch goes to Admin > Cards > Needs review.
- Limits (all admin settings): first card payment max $50, $200 per day, card money can be spent but NOT withdrawn (withdrawal route checks it), same package tapped twice reuses the same checkout.
- Admin > Cards tab: on/off switch, LivePay checkout path, UGX per $1, packages (5:0, 10:0, ...), limits, lock switch, every payment, "Ask LivePay again", and "Reverse (bank dispute or refund)" which takes the credit back as far as the wallet still holds it and reports any shortfall.
- Customer side: card block on Add money (only visible when enabled) and a return page /my-card/ID that waits for confirmation. Terms and Privacy updated (card payments, chargebacks, provider handles card data).

## One thing still needed from LivePay (switch-on)
LivePay's public docs list only mobile-money collection. Ask LivePay support for the card checkout endpoint (a payment-link / checkout-session call), then in Admin > Cards enter its path (for example /payment-links), tick "Accept Visa / Mastercard" and save. The request/response shape is isolated in apps/api/src/payments/livepay.ts (createCardCheckout) and fails closed: no checkout URL = no payment started, nobody charged. If LivePay's shape differs, that one function is all that changes. Also confirm their webhook sends card events to the same webhook URL with the same reference.

## Files
New: migrations/0025_card_payments.sql; apps/api/src/cards/{service,routes}.ts; apps/api/tests/cards.test.ts; apps/web/src/components/CardTopUp.tsx; pages/CardReturn.tsx; pages/AdminCards.tsx.
Changed: payments/gateway.ts, payments/livepay.ts, payments/service.ts (webhook + cron hooks), routes/orders.ts (withdrawal lock), routes/admin.ts (7 settings), index.ts, web App.tsx, Admin.tsx, Shop.tsx, Legal.tsx.

## Not done (next phases)
- USD price display across the whole site and separate USD list prices per tool (the single "UGX per $1" setting covers this for now).
- Card money can still be spent on a marketplace/gig purchase from a colluding seller who then withdraws; watch Admin > Cards and use Reverse. Tell me if you want card credit blocked from paying other users.
