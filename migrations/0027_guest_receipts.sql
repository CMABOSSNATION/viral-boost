-- Guest receipts: a person with no account pays by mobile money and gets a numbered receipt that anyone can check with its code.
-- All guest receipts belong to ONE hidden system account that nobody can sign in to (suspended, no password). Its receipts are numbered in one shared sequence.
INSERT OR IGNORE INTO users (id, email, username, full_name, country, status, referral_code, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-0000000000a1', 'guest-receipts@system.invalid', 'guest-receipts-system', 'Guest receipts', 'UG', 'suspended', 'GUESTRCPTS', '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z');

ALTER TABLE receipt_orders ADD COLUMN guest_token_hash TEXT;   -- set only for guest orders: the SHA-256 of the secret the guest holds
ALTER TABLE receipt_orders ADD COLUMN ip_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_receipt_orders_ip ON receipt_orders (ip_hash, created_at) WHERE ip_hash IS NOT NULL;
