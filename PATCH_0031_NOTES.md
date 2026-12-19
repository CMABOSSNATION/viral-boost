# Patch 0031: cards use the same LivePay API  [applies on top of 0030]

- Card payments now go through the SAME LivePay API as mobile money: POST /collect-money with currency USD, same Bearer key, same account number, same reference rules, same transaction-status check and same webhook. No separate path or extra setup.
- To switch on: Admin > Cards > tick "Accept Visa / Mastercard" > Save. The card path field is optional (leave empty).
- The customer's email and phone are sent with the request. The reply must contain an https payment page link; if LivePay answers without one, no payment is started and nobody is charged. If LivePay uses different field names for the link, that is one line in apps/api/src/payments/livepay.ts (createCardCheckout).
- Tests: 28 pass (same-API request checked).
