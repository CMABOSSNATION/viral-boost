-- Viral Boost Video hub: a small, short-lived record of YouTube videos and channels that our own pages have shown.
-- Used only for the sitemap, "recently discovered" and cached page content. YouTube API data is refreshed or deleted
-- within 30 days (rows older than 25 days are purged by the daily housekeeping), as the YouTube API Services terms require.
CREATE TABLE IF NOT EXISTS video_pages (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  channel_id    TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  published_at  TEXT NOT NULL,
  thumb         TEXT NOT NULL,
  duration_sec  INTEGER NOT NULL DEFAULT 0,
  views         INTEGER,
  category      TEXT,
  indexable     INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  fetched_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_pages_seen ON video_pages (indexable, first_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_pages_fetched ON video_pages (fetched_at);

CREATE TABLE IF NOT EXISTS video_channels (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  thumb       TEXT NOT NULL DEFAULT '',
  subscribers INTEGER,
  video_count INTEGER,
  indexable   INTEGER NOT NULL DEFAULT 0,
  fetched_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_channels_fetched ON video_channels (fetched_at);
