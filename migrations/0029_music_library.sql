-- Music library: liked songs, playlists, and following artists. Plays already exist (track_plays) and power "recently played".
CREATE TABLE IF NOT EXISTS track_likes (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id   TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_track_likes_user ON track_likes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_track_likes_track ON track_likes (track_id);

CREATE TABLE IF NOT EXISTS playlists (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  is_public   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_playlists_owner ON playlists (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id    TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  added_at    TEXT NOT NULL,
  PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_playlist_tracks_pos ON playlist_tracks (playlist_id, position);

-- Following an artist. artist_key is the same key the artist pages already use (lib/artistKey).
CREATE TABLE IF NOT EXISTS artist_follows (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artist_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, artist_key)
);
CREATE INDEX IF NOT EXISTS idx_artist_follows_key ON artist_follows (artist_key);
