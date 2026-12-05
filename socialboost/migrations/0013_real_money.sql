-- Real money. The wallet balance is now Uganda shillings (1 unit = UGX 1) instead of Social Coins.
-- Internal table names (wallets, coin_transactions, coin_packages, reward_rules) are kept so every existing
-- atomic, idempotent money flow keeps working; only the unit, the amounts and the wording change.

-- One account per email and per phone number.
ALTER TABLE users ADD COLUMN email_canonical TEXT;   -- lower-case, no dots (gmail), no +tag
ALTER TABLE users ADD COLUMN phone_norm TEXT;        -- digits only, Uganda numbers as 2567xxxxxxxx
UPDATE users SET email_canonical = lower(email) WHERE email_canonical IS NULL;
CREATE UNIQUE INDEX idx_users_email_canonical ON users(email_canonical) WHERE email_canonical IS NOT NULL;
CREATE UNIQUE INDEX idx_users_phone_norm ON users(phone_norm) WHERE phone_norm IS NOT NULL;

-- Only approved artists can upload music.
ALTER TABLE users ADD COLUMN artist_status TEXT CHECK (artist_status IN ('pending','approved','rejected'));
ALTER TABLE users ADD COLUMN artist_name TEXT;
ALTER TABLE users ADD COLUMN artist_bio TEXT;
ALTER TABLE users ADD COLUMN artist_link TEXT;
ALTER TABLE users ADD COLUMN artist_applied_at TEXT;

-- Gifts to artists (paid from the giver's wallet; the artist's share is credited to theirs).
CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id),
  from_user_id TEXT NOT NULL REFERENCES users(id),
  to_user_id TEXT NOT NULL REFERENCES users(id),
  amount_ugx INTEGER NOT NULL CHECK (amount_ugx > 0),
  commission_ugx INTEGER NOT NULL CHECK (commission_ugx >= 0),
  artist_amount_ugx INTEGER NOT NULL CHECK (artist_amount_ugx > 0),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_gifts_to ON gifts(to_user_id, created_at DESC);
CREATE INDEX idx_gifts_track ON gifts(track_id);
CREATE INDEX idx_gifts_pending ON gifts(status, created_at);

-- Deposits: the five packages become "add money" amounts, with no bonus (credit = price).
UPDATE coin_packages SET coins = price_ugx, bonus_coins = 0, discount_percent = 0;

-- Task pay is set by the admin per type of task, in UGX (Admin > Settings). Advertisers cannot change it.
INSERT OR REPLACE INTO platform_settings (key,value,updated_at) VALUES
  ('task_rate_view','20',datetime('now')),
  ('task_rate_like','30',datetime('now')),
  ('task_rate_follow','50',datetime('now')),
  ('task_rate_subscribe','60',datetime('now')),
  ('task_rate_comment','80',datetime('now')),
  ('task_rate_share','80',datetime('now')),
  ('task_rate_custom_min','100',datetime('now')),
  ('campaign_reward_min','1',datetime('now')),
  ('campaign_reward_max','5000',datetime('now')),
  ('campaign_min_budget','2000',datetime('now')),
  ('daily_campaign_earn_cap','5000',datetime('now')),
  ('market_boost_ugx','1000',datetime('now')),
  ('gift_commission_percent','10',datetime('now'));

-- Bonuses are real money now, so they start small or off. The admin can change each one.
UPDATE reward_rules SET coins = CASE key
  WHEN 'welcome' THEN 0
  WHEN 'sponsored_discovery' THEN 50
  WHEN 'survey' THEN 200
  WHEN 'market_research' THEN 150
  WHEN 'referral' THEN 500
  WHEN 'sponsored_task' THEN 100
  ELSE coins END;
