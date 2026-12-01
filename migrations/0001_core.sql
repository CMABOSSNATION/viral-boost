-- Core schema. Payments/ledger tables (wallets, coin_transactions, payments,
-- payment_webhook_events, audit_logs) live in 0002_payments.sql.
-- Timestamps are ISO-8601 UTC strings.

CREATE TABLE users (
  id                  TEXT PRIMARY KEY,
  email               TEXT NOT NULL UNIQUE,            -- lowercased
  password_hash       TEXT,                            -- NULL for OAuth-only accounts
  username            TEXT NOT NULL UNIQUE,            -- lowercased
  full_name           TEXT NOT NULL,
  country             TEXT NOT NULL,                   -- ISO 3166-1 alpha-2
  phone               TEXT,
  account_type        TEXT NOT NULL DEFAULT 'user' CHECK (account_type IN ('user','creator','business','advertiser')),
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  suspended_reason    TEXT,
  email_verified_at   TEXT,
  referral_code       TEXT NOT NULL UNIQUE,
  referred_by         TEXT REFERENCES users(id),
  signup_ip_hash      TEXT,
  signup_ua_hash      TEXT,
  username_changed_at TEXT,
  google_sub          TEXT UNIQUE,
  two_factor_secret   TEXT,
  two_factor_enabled  INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX idx_users_phone ON users(phone) WHERE phone IS NOT NULL;
CREATE INDEX idx_users_ip ON users(signup_ip_hash) WHERE signup_ip_hash IS NOT NULL;

CREATE TABLE user_profiles (
  user_id            TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_file_id     TEXT,
  bio                TEXT,
  language           TEXT NOT NULL DEFAULT 'en',
  timezone           TEXT,
  notification_prefs TEXT NOT NULL DEFAULT '{"email":true,"inApp":true,"marketing":false}',
  company_name       TEXT,
  website            TEXT,
  updated_at         TEXT NOT NULL
);

CREATE TABLE user_roles (            -- elevated roles only; account_type covers the rest
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('admin','moderator','support')),
  granted_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, role)
);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,     -- sha256(token); the raw token only lives in the cookie
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  ip_hash      TEXT,
  user_agent   TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_exp ON sessions(expires_at);

CREATE TABLE email_verifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE password_resets (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
);

CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);

CREATE TABLE platform_settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL,       -- JSON
  updated_by TEXT, updated_at TEXT NOT NULL
);

CREATE TABLE reward_rules (
  key TEXT PRIMARY KEY, label TEXT NOT NULL, coins INTEGER NOT NULL CHECK (coins >= 0),
  is_active INTEGER NOT NULL DEFAULT 1, daily_cap INTEGER, updated_at TEXT NOT NULL
);

CREATE TABLE coin_packages (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  coins INTEGER NOT NULL CHECK (coins > 0), bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  price_ugx INTEGER NOT NULL CHECK (price_ugx > 0),
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 90),
  badge TEXT, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE subscription_plans (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, tier TEXT NOT NULL CHECK (tier IN ('free','creator','business','agency')),
  price_ugx INTEGER NOT NULL DEFAULT 0, interval TEXT NOT NULL DEFAULT 'month' CHECK (interval IN ('month','year')),
  features TEXT NOT NULL DEFAULT '[]', limits TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  status TEXT NOT NULL CHECK (status IN ('active','past_due','cancelled','expired')),
  current_period_start TEXT NOT NULL, current_period_end TEXT NOT NULL, payment_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_subs_user ON subscriptions(user_id, status);

CREATE TABLE campaign_categories (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, platform TEXT, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE uploaded_files (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), r2_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, purpose TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE campaigns (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, description TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES campaign_categories(id), platform TEXT NOT NULL,
  destination_url TEXT NOT NULL, media_file_id TEXT REFERENCES uploaded_files(id),
  target_countries TEXT NOT NULL DEFAULT '[]', audience_category TEXT,
  budget_type TEXT NOT NULL CHECK (budget_type IN ('coins','money')),
  budget_total INTEGER NOT NULL CHECK (budget_total > 0),
  budget_reserved INTEGER NOT NULL DEFAULT 0 CHECK (budget_reserved >= 0),
  budget_spent INTEGER NOT NULL DEFAULT 0 CHECK (budget_spent >= 0),
  reward_per_completion INTEGER NOT NULL DEFAULT 0 CHECK (reward_per_completion >= 0),
  daily_cap INTEGER, starts_at TEXT, ends_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft','pending_approval','active','paused','completed','rejected','cancelled')),
  rejection_reason TEXT, reviewed_by TEXT, reviewed_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (budget_spent + budget_reserved <= budget_total)      -- DB-level overspend guard
);
CREATE INDEX idx_campaigns_status ON campaigns(status, ends_at);
CREATE INDEX idx_campaigns_owner ON campaigns(owner_id, created_at DESC);

CREATE TABLE campaign_budget_reservations (
  id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL CHECK (status IN ('reserved','consumed','released')),
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_resv_campaign ON campaign_budget_reservations(campaign_id, status);

CREATE TABLE campaign_participations (
  id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE, reservation_id TEXT REFERENCES campaign_budget_reservations(id),
  status TEXT NOT NULL CHECK (status IN ('started','submitted','verified','rejected','expired')),
  started_at TEXT NOT NULL, submitted_at TEXT, verified_at TEXT, reward_tx_id TEXT,
  ip_hash TEXT, country TEXT,
  UNIQUE (campaign_id, user_id)                                -- one completion per user per campaign
);
CREATE INDEX idx_part_user ON campaign_participations(user_id, status);

CREATE TABLE campaign_analytics (
  id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), day TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0, unique_visitors INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0, completions INTEGER NOT NULL DEFAULT 0, spend INTEGER NOT NULL DEFAULT 0,
  by_country TEXT NOT NULL DEFAULT '{}',
  data_quality TEXT NOT NULL DEFAULT 'verified' CHECK (data_quality IN ('verified','provider_reported','estimated')),
  UNIQUE (campaign_id, day)
);

CREATE TABLE campaign_reports (
  id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), reporter_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed')),
  created_at TEXT NOT NULL, UNIQUE (campaign_id, reporter_id)
);

CREATE TABLE social_accounts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('facebook','instagram','tiktok','youtube','x')),
  provider_account_id TEXT NOT NULL, handle TEXT,
  access_token_enc TEXT, refresh_token_enc TEXT, token_expires_at TEXT, scopes TEXT,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','expired','revoked')),
  connected_at TEXT NOT NULL, UNIQUE (user_id, platform, provider_account_id)
);

CREATE TABLE referrals (
  id TEXT PRIMARY KEY, referrer_id TEXT NOT NULL REFERENCES users(id),
  referred_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','qualified','rewarded','rejected')),
  reward_tx_id TEXT, created_at TEXT NOT NULL, qualified_at TEXT,
  CHECK (referrer_id <> referred_id)
);
CREATE INDEX idx_ref_referrer ON referrals(referrer_id, status);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, read_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_notif_user ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE fraud_flags (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), kind TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high')),
  detail TEXT, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed','actioned')),
  created_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT
);
CREATE INDEX idx_fraud_status ON fraud_flags(status, created_at DESC);
