-- Casting and gigs board: artists and producers post roles (actors, dancers, video crew...), members apply. Contact details are never public.
CREATE TABLE casting_posts (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('actor','dancer','musician','video_crew','model','mc_host','other')),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  location     TEXT NOT NULL,
  pay_type     TEXT NOT NULL CHECK (pay_type IN ('paid','unpaid','negotiable')),
  pay_ugx      INTEGER CHECK (pay_ugx IS NULL OR pay_ugx >= 0),
  deadline     TEXT,                                   -- last day to apply (YYYY-MM-DD)
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','hidden','closed','rejected','expired')),
  reject_reason TEXT,
  report_count INTEGER NOT NULL DEFAULT 0,
  application_count INTEGER NOT NULL DEFAULT 0,
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_casting_status ON casting_posts(status, created_at DESC);
CREATE INDEX idx_casting_user   ON casting_posts(user_id, created_at DESC);

CREATE TABLE casting_applications (
  id         TEXT PRIMARY KEY,
  post_id    TEXT NOT NULL REFERENCES casting_posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id),
  message    TEXT NOT NULL,
  phone      TEXT NOT NULL,                            -- given by the applicant; shown only to the poster
  created_at TEXT NOT NULL,
  UNIQUE (post_id, user_id)
);
CREATE INDEX idx_casting_app_post ON casting_applications(post_id, created_at DESC);

CREATE TABLE casting_reports (
  post_id    TEXT NOT NULL REFERENCES casting_posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id),
  reason     TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
