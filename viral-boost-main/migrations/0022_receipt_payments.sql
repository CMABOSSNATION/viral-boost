-- Paid receipts. Issuing a receipt costs the admin-set price (receipt_price_ugx) once the free trial (receipt_free_trial) is used up; admins are exempt.
-- Payment is by mobile money through the existing direct payment system, so direct_payments must also carry purpose 'receipt'. Table rebuilt like 0015 and 0018, data copied across.
CREATE TABLE direct_payments_new (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('gift','campaign','boost','sms','gig','receipt')),
  user_id TEXT REFERENCES users(id),
  guest_token_hash TEXT,
  target_id TEXT NOT NULL,
  to_user_id TEXT REFERENCES users(id),
  commission_ugx INTEGER NOT NULL DEFAULT 0 CHECK (commission_ugx >= 0),
  artist_amount_ugx INTEGER NOT NULL DEFAULT 0 CHECK (artist_amount_ugx >= 0),
  payer_name TEXT, message TEXT,
  provider TEXT NOT NULL DEFAULT 'livepay',
  reference TEXT NOT NULL UNIQUE, provider_ref TEXT,
  amount_ugx INTEGER NOT NULL CHECK (amount_ugx > 0),
  currency TEXT NOT NULL DEFAULT 'UGX', network TEXT, provider_network TEXT, phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','successful','failed','expired','cancelled','refunded')),
  provider_status TEXT, failure_reason TEXT,
  needs_review INTEGER NOT NULL DEFAULT 0, review_note TEXT,
  idempotency_key TEXT, ip_hash TEXT,
  credited_at TEXT, action_done_at TEXT, action_note TEXT,
  action_tries INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL, last_checked_at TEXT, check_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (user_id IS NOT NULL OR purpose IN ('gift','sms')),
  CHECK (purpose <> 'gift' OR (to_user_id IS NOT NULL AND artist_amount_ugx > 0))
);
INSERT INTO direct_payments_new (id,purpose,user_id,guest_token_hash,target_id,to_user_id,commission_ugx,artist_amount_ugx,payer_name,message,provider,reference,provider_ref,amount_ugx,currency,network,provider_network,phone,status,provider_status,failure_reason,needs_review,review_note,idempotency_key,ip_hash,credited_at,action_done_at,action_note,action_tries,expires_at,last_checked_at,check_count,created_at,updated_at)
SELECT id,purpose,user_id,guest_token_hash,target_id,to_user_id,commission_ugx,artist_amount_ugx,payer_name,message,provider,reference,provider_ref,amount_ugx,currency,network,provider_network,phone,status,provider_status,failure_reason,needs_review,review_note,idempotency_key,ip_hash,credited_at,action_done_at,action_note,action_tries,expires_at,last_checked_at,check_count,created_at,updated_at FROM direct_payments;
DROP TABLE direct_payments;
ALTER TABLE direct_payments_new RENAME TO direct_payments;
CREATE UNIQUE INDEX idx_dp_idem   ON direct_payments(COALESCE(user_id, ip_hash), idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_dp_status        ON direct_payments(status, created_at);
CREATE INDEX idx_dp_phone         ON direct_payments(phone, created_at);
CREATE INDEX idx_dp_user          ON direct_payments(user_id, created_at DESC);
CREATE INDEX idx_dp_artist        ON direct_payments(to_user_id, created_at DESC) WHERE purpose = 'gift';
CREATE INDEX idx_dp_action        ON direct_payments(status, action_done_at);
CREATE INDEX idx_dp_target        ON direct_payments(purpose, target_id);

-- What a person is about to buy: their receipt details are kept here until the payment is verified, then the receipt is issued exactly once.
CREATE TABLE IF NOT EXISTS receipt_orders (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  input       TEXT NOT NULL,
  amount_ugx  INTEGER NOT NULL CHECK (amount_ugx > 0),
  status      TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','issuing','issued','cancelled')),
  payment_id  TEXT,
  receipt_id  TEXT,
  claimed_at  TEXT,
  paid_at     TEXT,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_receipt_orders_user ON receipt_orders (user_id, created_at DESC);

ALTER TABLE receipt_counters ADD COLUMN trial_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE receipts ADD COLUMN waived TEXT;          -- why no money was taken: 'trial', 'admin' or 'free' (price 0). NULL means it was paid.
ALTER TABLE receipts ADD COLUMN order_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_order ON receipts (order_id) WHERE order_id IS NOT NULL;

-- Receipts are no longer free by default. Only an untouched default (0) is changed; a price an admin already chose is kept.
UPDATE platform_settings SET value='500', updated_at=datetime('now') WHERE key='receipt_price_ugx' AND value='0';
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('receipt_free_trial','3',datetime('now'));
