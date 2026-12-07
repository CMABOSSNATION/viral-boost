-- Direct mobile-money payments: gifts to artists (also from people with no account), and paying for a campaign or a
-- marketplace boost straight from MTN MoMo / Airtel Money without topping up the wallet first.
-- A NEW table is used on purpose: the live `payments` table needs a user on every row and must not be rebuilt.
CREATE TABLE direct_payments (
  id                TEXT PRIMARY KEY,
  purpose           TEXT NOT NULL CHECK (purpose IN ('gift','campaign','boost')),
  user_id           TEXT REFERENCES users(id),            -- the payer; NULL = a guest with no account (gifts only)
  guest_token_hash  TEXT,                                 -- sha256 of the secret the guest's browser holds, so only they can follow the payment
  target_id         TEXT NOT NULL,                        -- gift: song id, campaign: campaign id, boost: listing id
  to_user_id        TEXT REFERENCES users(id),            -- gift: the artist who is credited
  commission_ugx    INTEGER NOT NULL DEFAULT 0 CHECK (commission_ugx >= 0),
  artist_amount_ugx INTEGER NOT NULL DEFAULT 0 CHECK (artist_amount_ugx >= 0),
  payer_name        TEXT,                                 -- optional name a guest wants the artist to see
  message           TEXT,
  provider          TEXT NOT NULL DEFAULT 'livepay',
  reference         TEXT NOT NULL UNIQUE,
  provider_ref      TEXT,
  amount_ugx        INTEGER NOT NULL CHECK (amount_ugx > 0),
  currency          TEXT NOT NULL DEFAULT 'UGX',
  network           TEXT,
  provider_network  TEXT,
  phone             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','successful','failed','expired','cancelled','refunded')),
  provider_status   TEXT,
  failure_reason    TEXT,
  needs_review      INTEGER NOT NULL DEFAULT 0,
  review_note       TEXT,
  idempotency_key   TEXT,
  ip_hash           TEXT,
  credited_at       TEXT,                                 -- money delivered: artist credited (gift) or wallet credited (campaign, boost)
  action_done_at    TEXT,                                 -- campaign / boost: the campaign was submitted or the boost applied
  action_note       TEXT,
  action_tries      INTEGER NOT NULL DEFAULT 0,
  expires_at        TEXT NOT NULL,
  last_checked_at   TEXT,
  check_count       INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  CHECK (user_id IS NOT NULL OR purpose = 'gift'),
  CHECK (purpose <> 'gift' OR (to_user_id IS NOT NULL AND artist_amount_ugx > 0))
);
CREATE UNIQUE INDEX idx_dp_idem   ON direct_payments(COALESCE(user_id, ip_hash), idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_dp_status        ON direct_payments(status, created_at);
CREATE INDEX idx_dp_phone         ON direct_payments(phone, created_at);
CREATE INDEX idx_dp_user          ON direct_payments(user_id, created_at DESC);
CREATE INDEX idx_dp_artist        ON direct_payments(to_user_id, created_at DESC) WHERE purpose = 'gift';
CREATE INDEX idx_dp_action        ON direct_payments(status, action_done_at);
