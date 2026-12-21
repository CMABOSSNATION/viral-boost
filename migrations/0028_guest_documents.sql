-- FIX for guest receipts (0027) and new guest documents: direct_payments refused a payment with no account unless it was a gift or an SMS order, so a guest could never pay for a receipt.
-- It now also accepts 'receipt' and 'document' (invoice, quotation, certificate, stamp) with no account. Table rebuilt exactly like 0015, 0018 and 0022; every row is copied across.
CREATE TABLE direct_payments_new (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('gift','campaign','boost','sms','gig','receipt','document')),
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
  CHECK (user_id IS NOT NULL OR purpose IN ('gift','sms','receipt','document')),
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

-- What a guest is about to buy: the details are held here until the payment is verified, then the document is issued exactly once (or the stamp is unlocked).
-- Guest documents are owned by the same hidden account as guest receipts (0027). 'kind' is invoice, quotation, certificate or stamp.
CREATE TABLE IF NOT EXISTS doc_orders (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL CHECK (kind IN ('invoice','quotation','certificate','stamp')),
  input            TEXT NOT NULL,
  amount_ugx       INTEGER NOT NULL CHECK (amount_ugx > 0),
  status           TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','issuing','issued','cancelled')),
  payment_id       TEXT,
  doc_id           TEXT,
  claimed_at       TEXT,
  paid_at          TEXT,
  guest_token_hash TEXT,
  ip_hash          TEXT,
  expires_at       TEXT NOT NULL,
  created_at       TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_doc_orders_doc ON doc_orders (doc_id) WHERE doc_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_doc_orders_ip ON doc_orders (ip_hash, created_at) WHERE ip_hash IS NOT NULL;
