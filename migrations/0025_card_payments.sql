-- Card top-ups (Visa / Mastercard) for international customers. Everything here is an admin setting and the whole feature is OFF until an admin switches it on
-- (cards use the same LivePay API as mobile money: POST /collect-money with currency USD; card_checkout_path stays empty unless LivePay names another path). Card payers see USD prices; the wallet stays in UGX: credit = USD x card_credit_ugx_per_usd (+ bonus).
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_enabled','false',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_credit_ugx_per_usd','2400',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_packages_usd','[{"usd":5,"bonusPercent":0},{"usd":10,"bonusPercent":0},{"usd":25,"bonusPercent":0},{"usd":50,"bonusPercent":5},{"usd":100,"bonusPercent":5}]',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_first_max_usd','50',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_daily_max_usd','200',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_lock_withdrawals','true',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('card_checkout_path','""',datetime('now'));

CREATE TABLE IF NOT EXISTS card_payments (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider        TEXT NOT NULL DEFAULT 'livepay',
  reference       TEXT NOT NULL UNIQUE,                       -- <=30 chars, no spaces (LivePay rule)
  usd_cents       INTEGER NOT NULL CHECK (usd_cents > 0),     -- what the customer is charged
  credit_ugx      INTEGER NOT NULL CHECK (credit_ugx > 0),    -- what the wallet receives, fixed when the payment starts
  rate_ugx        INTEGER NOT NULL,                           -- UGX per USD used (snapshot)
  bonus_percent   INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','successful','failed','expired','cancelled')),
  checkout_url    TEXT,
  provider_ref    TEXT,
  provider_status TEXT,
  failure_reason  TEXT,
  needs_review    INTEGER NOT NULL DEFAULT 0,
  review_note     TEXT,
  ip_hash         TEXT,
  credited_at     TEXT,
  reversed_ugx    INTEGER NOT NULL DEFAULT 0,                 -- taken back after a dispute or refund (admin action)
  reversed_at     TEXT,
  reversal_note   TEXT,
  expires_at      TEXT NOT NULL,
  last_checked_at TEXT,
  check_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_card_user ON card_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_open ON card_payments (status, created_at);
