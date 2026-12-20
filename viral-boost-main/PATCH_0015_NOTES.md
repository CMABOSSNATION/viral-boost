# Patch 0015: Bulk SMS (EgoSMS)  (includes everything from patch 0014)

## What it does
- **Bulk SMS** page at `/bulk-sms` (public) and `/sms` (inside the app). A button/card is on the home screen top, in the nav and footer, and on the signed-in dashboard.
- **Anyone can use it, with or without an account.** Pay with MTN MoMo / Airtel Money (no account), or from the wallet (members).
- Industry-standard behaviour:
  - Uganda numbers are checked, cleaned and de-duplicated (paste, or upload CSV/TXT). Invalid and repeated numbers are not charged.
  - Parts are counted the standard way: plain text 160 characters (153 per part when longer), emoji or special letters switch to Unicode (70 / 67). Up to 6 parts.
  - Business name and contact number are added to every message, plus an optional opt-out line.
  - The exact text people will receive and the exact total are shown BEFORE paying. The server fixes the price.
  - Sent in batches of at most 1000 (EgoSMS limit). Nothing is sent until payment is verified.
  - Never sent twice: if EgoSMS does not answer clearly, the batch goes to "review" for a person.
  - Messages EgoSMS refused are refunded: members to the wallet at once; people with no account are owed the money (admin pays back by MoMo, then marks it).
  - Obvious scam/phishing texts are refused. Guests: max 200 numbers per order. Members: 5,000.
  - Recipient numbers are erased 30 days after sending.

## Before it can take orders (it stays CLOSED until both exist)
1. Cloudflare > Worker > Settings > Variables > add **secrets** `EGOSMS_USERNAME` and `EGOSMS_PASSWORD` (from EgoSMS: Settings > API Settings).
2. Make sure the sender name exists in your EgoSMS account. Default is `EgoSMS`. Change it in Admin > Settings: `sms_sender_id` (3 to 11 letters/numbers).
3. Set the price: Admin > Settings `sms_price_ugx` (default UGX 50 per message part per number). Make sure it is MORE than EgoSMS charges you.
4. Top up your EgoSMS credit. If it runs out, orders fail and customers are refunded automatically.

## Admin
- `GET /api/admin/sms` lists orders that need a person (review, partial, failed, refunds owed). `?all=1` lists everything.
- `POST /api/admin/sms/:id/refunded` after you paid a no-account customer back by MoMo.
- No admin screen yet.

## Termux
    cd ~/viral-boost
    unzip -o ~/storage/downloads/patch-0015.zip
    git add -A && git status
    git commit -m "Bulk SMS via EgoSMS"
    git push
