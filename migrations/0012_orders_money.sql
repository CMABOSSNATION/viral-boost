-- In-app marketplace payments: buyers pay through LivePay, Viral Boost holds the money until delivery,
-- the seller's share goes to a UGX earnings wallet, and sellers withdraw to mobile money.

-- Item reservation while a buyer is paying (so two people cannot pay for the same single item).
ALTER TABLE listings ADD COLUMN reserved_until TEXT;

-- Order payments reuse the existing payments pipeline (LivePay collect, webhook, status check, expiry, idempotency).
-- They are stored as kind='subscription' against this hidden internal plan, because rebuilding the live payments table
-- to add a new kind would be risky. The plan is inactive, so it never appears in the Plans page.
INSERT OR IGNORE INTO subscription_plans (id,name,tier,price_ugx,interval,features,limits,is_active,created_at,updated_at)
VALUES ('plan_order','(internal) Marketplace order payments','creator',0,'month','[]','{}',0,datetime('now'),datetime('now'));

INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES
  ('market_commission_percent','7',datetime('now')),
  ('market_auto_release_days','7',datetime('now')),
  ('min_withdrawal_ugx','5000',datetime('now'));

-- UGX earnings wallet: an append-only ledger; the balance is the sum. UNIQUE(reference) makes every credit/debit idempotent.
CREATE TABLE money_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount_ugx INTEGER NOT NULL CHECK (amount_ugx <> 0),
  type TEXT NOT NULL CHECK (type IN ('sale','refund','withdrawal','withdrawal_reversal','adjustment')),
  reference TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_money_user ON money_ledger(user_id, created_at DESC);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  buyer_id TEXT NOT NULL REFERENCES users(id),
  seller_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  price_ugx INTEGER NOT NULL CHECK (price_ugx > 0),
  commission_ugx INTEGER NOT NULL CHECK (commission_ugx >= 0),
  seller_amount_ugx INTEGER NOT NULL CHECK (seller_amount_ugx > 0),
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment','paid','completed','disputed','refunded','cancelled')),
  payment_id TEXT,
  buyer_phone TEXT NOT NULL,
  delivery_note TEXT NOT NULL,
  paid_at TEXT,
  auto_release_at TEXT,
  seller_marked_at TEXT,
  completed_at TEXT,
  dispute_reason TEXT,
  disputed_at TEXT,
  resolved_by TEXT,
  resolution_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_orders_buyer ON orders(buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller ON orders(seller_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders(status, auto_release_at);
CREATE INDEX idx_orders_listing ON orders(listing_id, status);
CREATE UNIQUE INDEX idx_orders_payment ON orders(payment_id) WHERE payment_id IS NOT NULL;

CREATE TABLE withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount_ugx INTEGER NOT NULL CHECK (amount_ugx > 0),
  phone TEXT NOT NULL,
  network TEXT NOT NULL CHECK (network IN ('MTN','AIRTEL')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','rejected')),
  note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT
);
CREATE INDEX idx_withdrawals_status ON withdrawals(status, created_at);
CREATE INDEX idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
