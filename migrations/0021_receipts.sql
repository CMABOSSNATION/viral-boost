-- Receipts: free quick receipts need no storage; saved receipts, numbering, business profile and reports belong to an account.
-- Amounts are integers in the currency's smallest unit (UGX has none, USD has cents). The price of a saved receipt is the admin setting receipt_price_ugx.
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('receipt_price_ugx','0',datetime('now'));

CREATE TABLE IF NOT EXISTS receipt_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS receipt_counters (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS receipts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  number      TEXT NOT NULL,
  code        TEXT NOT NULL UNIQUE,
  currency    TEXT NOT NULL,
  business    TEXT NOT NULL,
  customer    TEXT NOT NULL,
  items       TEXT NOT NULL,
  meta        TEXT NOT NULL,
  subtotal    INTEGER NOT NULL,
  discount    INTEGER NOT NULL,
  tax         INTEGER NOT NULL,
  total       INTEGER NOT NULL,
  paid        INTEGER NOT NULL,
  change_due  INTEGER NOT NULL,
  balance     INTEGER NOT NULL,
  method      TEXT NOT NULL,
  reference   TEXT,
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','void')),
  void_reason TEXT,
  voided_at   TEXT,
  fee_ugx     INTEGER NOT NULL DEFAULT 0,
  hash        TEXT NOT NULL,
  issued_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_number ON receipts (user_id, number);
CREATE INDEX IF NOT EXISTS idx_receipts_user ON receipts (user_id, issued_at DESC);
