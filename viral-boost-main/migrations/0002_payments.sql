-- Payments + ledger. Assumes `users(id TEXT)` and `coin_packages` already exist.
-- coin_packages needs: id, name, coins, bonus_coins, price_ugx, discount_percent, is_active.
-- If `wallets` already exists, the module only needs: user_id, balance, updated_at.

CREATE TABLE IF NOT EXISTS wallets (
  user_id    TEXT PRIMARY KEY REFERENCES users(id),
  balance    INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id),
  type           TEXT NOT NULL CHECK (type IN
                   ('purchase','reward','spend','bonus','admin_adjustment','reversal','expiry','refund')),
  amount         INTEGER NOT NULL CHECK (amount <> 0),
  balance_before INTEGER NOT NULL,
  balance_after  INTEGER NOT NULL CHECK (balance_after >= 0),
  reference      TEXT NOT NULL UNIQUE,            -- idempotency key, e.g. 'purchase:<payment_id>'
  description    TEXT NOT NULL,
  payment_id     TEXT,
  campaign_id    TEXT,
  created_at     TEXT NOT NULL,
  CHECK (balance_after = balance_before + amount)
);
CREATE INDEX IF NOT EXISTS idx_coin_tx_user ON coin_transactions(user_id, created_at DESC);

-- Immutable ledger: corrections are compensating entries only.
CREATE TRIGGER IF NOT EXISTS coin_tx_no_update BEFORE UPDATE ON coin_transactions
BEGIN SELECT RAISE(ABORT, 'coin ledger is immutable'); END;
CREATE TRIGGER IF NOT EXISTS coin_tx_no_delete BEFORE DELETE ON coin_transactions
BEGIN SELECT RAISE(ABORT, 'coin ledger is immutable'); END;

CREATE TABLE IF NOT EXISTS payments (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id),
  package_id        TEXT NOT NULL,
  package_name      TEXT NOT NULL,                 -- snapshot
  provider          TEXT NOT NULL DEFAULT 'livepay',
  reference         TEXT NOT NULL UNIQUE,          -- our unique ref, <=30 chars, no spaces (LivePay rule)
  provider_ref      TEXT,                          -- LivePay internal_reference
  amount_ugx        INTEGER NOT NULL CHECK (amount_ugx > 0),  -- snapshot, server-computed
  coins             INTEGER NOT NULL CHECK (coins > 0),       -- snapshot incl. bonus
  currency          TEXT NOT NULL DEFAULT 'UGX',
  network           TEXT,                          -- user-selected MTN | AIRTEL
  provider_network  TEXT,                          -- network returned by LivePay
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
  credited_at       TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idem ON payments(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_user   ON payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id           TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  event_key    TEXT NOT NULL UNIQUE,               -- sha256(provider:timestamp:signature) -> replay/duplicate guard
  reference    TEXT,
  provider_status TEXT,
  timestamp    TEXT,
  raw_body     TEXT NOT NULL,
  outcome      TEXT NOT NULL DEFAULT 'received',   -- received | processed | unknown_reference | error
  received_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_webhook_ref ON payment_webhook_events(reference);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  detail      TEXT,
  created_at  TEXT NOT NULL
);
