# Patch 0033: card payments use LivePay's real card endpoint  [applies on top of 0032]

The failed attempts showed LivePay answering HTTP 400 "Missing required fields". Cause: cards were sent to /collect-money (mobile money). LivePay's docs (docs.livepay.me/card-collection) give a separate endpoint on the same API and key:
- POST https://livepay.me/api/card-collection with exactly: accountNumber, amount (USD number, $1 to $5,000), currency "USD", reference (no spaces, 30 max), email (required), description, return_url (optional).
- The reply carries checkout_url; the customer is sent there. The result comes back through the same webhook (customer_reference = our reference) and the same transaction-status call (currency USD) already used, so nothing else changes.
Tests (28 + 1) pass and check the request has exactly those fields. Cards stay OFF until Admin > Cards "Accept Visa / Mastercard" is ticked. Leave "card path" empty.
