-- Albums, EPs and singles. A song belongs to at most one album; songs uploaded before this stay as plain singles.
CREATE TABLE IF NOT EXISTS albums (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'album' CHECK (kind IN ('album','ep','single')),
  year       INTEGER,
  cover_key  TEXT,
  cover_mime TEXT,
  status     TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','hidden','removed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_albums_owner ON albums (owner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_albums_created ON albums (status, created_at DESC);

ALTER TABLE tracks ADD COLUMN album_id TEXT REFERENCES albums(id) ON DELETE SET NULL;
ALTER TABLE tracks ADD COLUMN track_no INTEGER;
CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks (album_id, track_no);

CREATE TABLE IF NOT EXISTS album_saves (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  album_id   TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, album_id)
);
CREATE INDEX IF NOT EXISTS idx_album_saves_user ON album_saves (user_id, created_at DESC);
