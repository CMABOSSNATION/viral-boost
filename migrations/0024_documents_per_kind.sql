-- Documents, round 2: the free allowance is counted per kind (one free invoice, one free quotation, one free certificate),
-- and downloading a stamp is unlocked by paying once for that design. Safe whether or not 0023 has been used yet.
DROP TABLE IF EXISTS doc_trial;
CREATE TABLE doc_trial (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('invoice','quotation','certificate')),
  used    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind)
);
-- Only the untouched default (3) is changed; a value an admin chose is left alone.
UPDATE platform_settings SET value='1', updated_at=datetime('now') WHERE key='doc_free_trial' AND value='3';
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_price_stamp_ugx','500',datetime('now'));
CREATE TABLE IF NOT EXISTS doc_stamp_unlocks (
  stamp_id    TEXT PRIMARY KEY REFERENCES doc_stamps(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  config_hash TEXT NOT NULL,                         -- editing the design stops this matching, so a changed stamp is locked again
  fee_ugx     INTEGER NOT NULL DEFAULT 0,
  waived      TEXT,
  created_at  TEXT NOT NULL
);
