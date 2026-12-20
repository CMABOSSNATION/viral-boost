-- Marketplace: members list anything for sale; buyers contact sellers directly.
CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price_ugx INTEGER NOT NULL CHECK (price_ugx >= 0),
  category TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('new','used','na')),
  location TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','sold','hidden','removed')),
  views INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  featured_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_listings_status_created ON listings(status, created_at DESC);
CREATE INDEX idx_listings_category ON listings(category, status);
CREATE INDEX idx_listings_owner ON listings(owner_id, status);

CREATE TABLE listing_photos (
  listing_id TEXT NOT NULL REFERENCES listings(id),
  idx INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  PRIMARY KEY (listing_id, idx)
);

CREATE TABLE listing_reports (
  listing_id TEXT NOT NULL REFERENCES listings(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, user_id)
);
