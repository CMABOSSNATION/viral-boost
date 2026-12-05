-- Payments can now be for a subscription plan as well as a coin package.
-- SQLite can't relax NOT NULL/CHECK in place, so rebuild the table (existing rows are preserved as kind='coins').
CREATE TABLE payments_new (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id),
  kind              TEXT NOT NULL DEFAULT 'coins' CHECK (kind IN ('coins','subscription')),
  package_id        TEXT,                                  -- coin package (kind='coins')
  plan_id           TEXT REFERENCES subscription_plans(id),-- plan (kind='subscription')
  package_name      TEXT NOT NULL,                         -- snapshot of package or plan name
  provider          TEXT NOT NULL DEFAULT 'livepay',
  reference         TEXT NOT NULL UNIQUE,
  provider_ref      TEXT,
  amount_ugx        INTEGER NOT NULL CHECK (amount_ugx > 0),
  coins             INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  currency          TEXT NOT NULL DEFAULT 'UGX',
  network           TEXT,
  provider_network  TEXT,
  phone             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
                      ('pending','successful','failed','expired','cancelled','refunded')),
  provider_status   TEXT,
  failure_reason    TEXT,
  needs_review      INTEGER NOT NULL DEFAULT 0,
  review_note       TEXT,
  ledger_tx_id      TEXT REFERENCES coin_transactions(id),
  idempotency_key   TEXT,
  expires_at        TEXT NOT NULL,
  last_checked_at   TEXT,
  check_count       INTEGER NOT NULL DEFAULT 0,
  credited_at       TEXT,                                  -- fulfilment marker for BOTH kinds (coins credited / plan activated)
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  CHECK ((kind = 'coins' AND coins > 0) OR (kind = 'subscription' AND plan_id IS NOT NULL))
);
INSERT INTO payments_new (id,user_id,kind,package_id,plan_id,package_name,provider,reference,provider_ref,amount_ugx,coins,currency,network,provider_network,
  phone,status,provider_status,failure_reason,needs_review,review_note,ledger_tx_id,idempotency_key,expires_at,last_checked_at,check_count,credited_at,created_at,updated_at)
SELECT id,user_id,'coins',package_id,NULL,package_name,provider,reference,provider_ref,amount_ugx,coins,currency,network,provider_network,
  phone,status,provider_status,failure_reason,needs_review,review_note,ledger_tx_id,idempotency_key,expires_at,last_checked_at,check_count,credited_at,created_at,updated_at
FROM payments;
DROP TABLE payments;
ALTER TABLE payments_new RENAME TO payments;
CREATE UNIQUE INDEX idx_payments_idem ON payments(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_payments_user   ON payments(user_id, created_at DESC);
CREATE INDEX idx_payments_status ON payments(status, created_at);

-- One subscription row per paid payment: the database itself prevents activating the same payment twice.
CREATE UNIQUE INDEX idx_subs_payment ON subscriptions(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX idx_subs_active ON subscriptions(status, current_period_end);

-- Plan entitlements. Prices stay admin-editable; these limits are what the app enforces.
UPDATE subscription_plans SET features='["Up to 3 open campaigns","Basic analytics","Earn coins from campaigns"]',
  limits='{"maxOpenCampaigns":3,"analytics":"basic","exportCsv":false,"priorityReview":false}' WHERE id='plan_free';
UPDATE subscription_plans SET features='["Up to 10 open campaigns","Advanced analytics","CSV campaign reports"]',
  limits='{"maxOpenCampaigns":10,"analytics":"advanced","exportCsv":true,"priorityReview":false}' WHERE id='plan_creator';
UPDATE subscription_plans SET features='["Up to 30 open campaigns","Advanced analytics","CSV reports","Priority campaign review","Team accounts (coming soon)"]',
  limits='{"maxOpenCampaigns":30,"analytics":"advanced","exportCsv":true,"priorityReview":true}' WHERE id='plan_business';
UPDATE subscription_plans SET features='["Up to 100 open campaigns","Advanced analytics","CSV reports","Priority campaign review","Client workspaces (coming soon)","Team management (coming soon)"]',
  limits='{"maxOpenCampaigns":100,"analytics":"advanced","exportCsv":true,"priorityReview":true}' WHERE id='plan_agency';
