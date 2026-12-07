-- Bulk SMS (EgoSMS gateway). Paid from mobile money (no account needed) or from the wallet.

-- direct_payments must now also carry an SMS order. SQLite cannot change a CHECK in place, so the table (created in 0014, nothing else points at it) is rebuilt.
CREATE TABLE direct_payments_new (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('gift','campaign','boost','sms')),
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

CREATE TABLE sms_orders (
  id                TEXT PRIMARY KEY,
  user_id           TEXT REFERENCES users(id),          -- NULL = a customer with no account
  guest_token_hash  TEXT,                               -- sha256 of the secret held by that customer's browser
  ip_hash           TEXT,
  sender_id         TEXT NOT NULL,
  message           TEXT NOT NULL,                      -- the exact text that is sent (signature and opt-out line included)
  encoding          TEXT NOT NULL CHECK (encoding IN ('GSM7','UCS2')),
  segments          INTEGER NOT NULL CHECK (segments BETWEEN 1 AND 6),
  recipient_count   INTEGER NOT NULL CHECK (recipient_count > 0),
  invalid_count     INTEGER NOT NULL DEFAULT 0,
  duplicate_count   INTEGER NOT NULL DEFAULT 0,
  unit_price_ugx    INTEGER NOT NULL CHECK (unit_price_ugx > 0),   -- price of ONE message part to ONE recipient, fixed when the order is made
  total_ugx         INTEGER NOT NULL CHECK (total_ugx > 0),
  status            TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','sending','sent','partial','failed','review','expired','cancelled')),
  pay_method        TEXT CHECK (pay_method IN ('wallet','momo')),
  payment_id        TEXT,                               -- direct_payments.id when paid from mobile money
  paid_at           TEXT, sent_at TEXT,
  provider_cost     REAL,                               -- what EgoSMS charged us (their credits)
  failure_reason    TEXT,
  refund_ugx        INTEGER NOT NULL DEFAULT 0,         -- money owed back for messages that were not sent
  refund_done_at    TEXT,                               -- wallet refunds are instant; for people with no account an admin pays it back by mobile money
  idempotency_key   TEXT,
  expires_at        TEXT NOT NULL,
  created_at        TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_sms_idem ON sms_orders(COALESCE(user_id, ip_hash), idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_sms_user   ON sms_orders(user_id, created_at DESC);
CREATE INDEX idx_sms_status ON sms_orders(status, updated_at);

-- Recipients are kept in chunks of up to 1000 (EgoSMS accepts at most 1000 per request). Numbers are erased 30 days after sending.
CREATE TABLE sms_chunks (
  id            TEXT PRIMARY KEY,
  order_id      TEXT NOT NULL REFERENCES sms_orders(id) ON DELETE CASCADE,
  idx           INTEGER NOT NULL,
  recipients    TEXT NOT NULL,                          -- JSON array of 256XXXXXXXXX
  recipient_n   INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','unknown')),
  followup_code TEXT, provider_cost REAL, error TEXT,
  claimed_at    TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (order_id, idx)
);
CREATE INDEX idx_smsc_status ON sms_chunks(status, claimed_at);
