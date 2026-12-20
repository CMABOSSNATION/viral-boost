-- Services (a provider lists what they sell, in up to 3 packages), reviews and ratings, provider profiles.
-- Ordering a package creates a private "instant gig" with the provider's offer already priced, so the existing escrow flow runs unchanged.
ALTER TABLE gigs ADD COLUMN service_id TEXT;                     -- set on instant gigs made by ordering a package: they are private, never listed

CREATE TABLE services (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  category      TEXT NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL,
  location      TEXT NOT NULL,
  phone         TEXT NOT NULL,                                     -- shown to the customer only after they pay
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','hidden','removed')),
  report_count  INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_services_status ON services(status, created_at DESC);
CREATE INDEX idx_services_user   ON services(user_id, status);

CREATE TABLE service_packages (
  id            TEXT PRIMARY KEY,
  service_id    TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL CHECK (position BETWEEN 1 AND 3),
  name          TEXT NOT NULL,
  description   TEXT NOT NULL,
  price_ugx     INTEGER NOT NULL CHECK (price_ugx >= 1000),
  delivery_days INTEGER NOT NULL CHECK (delivery_days BETWEEN 0 AND 365),
  UNIQUE (service_id, position)
);

CREATE TABLE service_reports (
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id), reason TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (service_id, user_id)
);

-- One review per paid-and-completed order, written by the customer.
CREATE TABLE reviews (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL UNIQUE REFERENCES gig_orders(id),
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  provider_id TEXT NOT NULL REFERENCES users(id),
  service_id  TEXT,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  reply       TEXT,
  replied_at  TEXT,
  status      TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','removed')),
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_reviews_provider ON reviews(provider_id, status, created_at DESC);
CREATE INDEX idx_reviews_service  ON reviews(service_id, status, created_at DESC);
