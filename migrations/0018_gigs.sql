-- Gigs and services: customers post what they need, providers send offers, both sides negotiate, the customer pays into escrow and releases when the work is done.

-- direct_payments must also carry a gig order's payment (purpose 'gig'). Table rebuilt again, data copied across.
CREATE TABLE direct_payments_new (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('gift','campaign','boost','sms','gig')),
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


CREATE TABLE gigs (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  category      TEXT NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL,
  location      TEXT NOT NULL,
  budget_ugx    INTEGER NOT NULL CHECK (budget_ugx >= 1000),
  deadline      TEXT,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','filled','closed','hidden','expired','removed')),
  report_count  INTEGER NOT NULL DEFAULT 0,
  offer_count   INTEGER NOT NULL DEFAULT 0,
  expires_at    TEXT NOT NULL,
  created_at    TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_gigs_status ON gigs(status, created_at DESC);
CREATE INDEX idx_gigs_user   ON gigs(user_id, created_at DESC);

CREATE TABLE gig_offers (
  id          TEXT PRIMARY KEY,
  gig_id      TEXT NOT NULL REFERENCES gigs(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES users(id),
  price_ugx   INTEGER NOT NULL CHECK (price_ugx >= 1000),     -- the price on the table right now
  turn        TEXT NOT NULL DEFAULT 'customer' CHECK (turn IN ('customer','provider')),   -- whose move it is
  counters    INTEGER NOT NULL DEFAULT 0,                      -- counter-offers so far (both sides)
  provider_phone TEXT NOT NULL,                                -- shown to the customer only after they pay
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','declined','withdrawn','closed')),
  created_at  TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (gig_id, provider_id)
);
CREATE INDEX idx_gig_offers_provider ON gig_offers(provider_id, updated_at DESC);

CREATE TABLE gig_messages (
  id         TEXT PRIMARY KEY,
  offer_id   TEXT NOT NULL REFERENCES gig_offers(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL CHECK (kind IN ('offer','counter','chat','system')),
  price_ugx  INTEGER,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_gig_msgs ON gig_messages(offer_id, created_at);

CREATE TABLE gig_orders (
  id                  TEXT PRIMARY KEY,
  gig_id              TEXT NOT NULL REFERENCES gigs(id),
  offer_id            TEXT NOT NULL REFERENCES gig_offers(id),
  customer_id         TEXT NOT NULL REFERENCES users(id),
  provider_id         TEXT NOT NULL REFERENCES users(id),
  title               TEXT NOT NULL,
  price_ugx           INTEGER NOT NULL CHECK (price_ugx > 0),
  commission_ugx      INTEGER NOT NULL CHECK (commission_ugx >= 0),
  provider_amount_ugx INTEGER NOT NULL CHECK (provider_amount_ugx > 0),
  status              TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','completed','disputed','refunded','cancelled')),
  pay_method          TEXT CHECK (pay_method IN ('wallet','momo')),
  payment_id          TEXT,
  customer_phone      TEXT,
  paid_at TEXT, delivered_at TEXT, auto_release_at TEXT, completed_at TEXT,
  dispute_reason TEXT, disputed_at TEXT, resolved_by TEXT, resolution_note TEXT,
  created_at          TEXT NOT NULL
);
-- only ONE live order per gig: a second acceptance cannot start while one is being paid or worked on
CREATE UNIQUE INDEX idx_gig_orders_active ON gig_orders(gig_id) WHERE status IN ('awaiting_payment','paid','disputed','completed');
CREATE INDEX idx_gig_orders_customer ON gig_orders(customer_id, created_at DESC);
CREATE INDEX idx_gig_orders_provider ON gig_orders(provider_id, created_at DESC);
CREATE INDEX idx_gig_orders_due ON gig_orders(status, auto_release_at);

CREATE TABLE gig_reports (
  gig_id TEXT NOT NULL REFERENCES gigs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id), reason TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (gig_id, user_id)
);
