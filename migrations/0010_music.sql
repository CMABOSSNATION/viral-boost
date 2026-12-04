-- Music: artists upload songs, everyone streams and downloads them free.
CREATE TABLE tracks (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  genre TEXT NOT NULL,
  audio_key TEXT NOT NULL,
  audio_mime TEXT NOT NULL,
  audio_bytes INTEGER NOT NULL,
  audio_sha256 TEXT,
  cover_key TEXT,
  cover_mime TEXT,
  duration_sec INTEGER,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','hidden','removed')),
  plays INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_tracks_status_created ON tracks(status, created_at DESC);
CREATE INDEX idx_tracks_genre ON tracks(genre, status);
CREATE INDEX idx_tracks_owner ON tracks(owner_id, status);
CREATE INDEX idx_tracks_sha ON tracks(audio_sha256);

-- One row per counted listen (used for the weekly chart and for "picked for you").
CREATE TABLE track_plays (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id),
  user_id TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_track_plays_track ON track_plays(track_id, created_at);
CREATE INDEX idx_track_plays_user ON track_plays(user_id, created_at);

CREATE TABLE track_reports (
  track_id TEXT NOT NULL REFERENCES tracks(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (track_id, user_id)
);
