-- Social connections: richer account record + one-time OAuth state, and a provider account can only belong to ONE user.
ALTER TABLE social_accounts ADD COLUMN display_name TEXT;
ALTER TABLE social_accounts ADD COLUMN stats TEXT;               -- JSON snapshot, provider-reported
ALTER TABLE social_accounts ADD COLUMN stats_fetched_at TEXT;
ALTER TABLE social_accounts ADD COLUMN last_error TEXT;
CREATE UNIQUE INDEX idx_social_provider_account ON social_accounts(platform, provider_account_id);

CREATE TABLE oauth_states (
  state_hash    TEXT PRIMARY KEY,                -- sha256(state); the raw state only lives in the redirect URL
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform      TEXT NOT NULL,
  code_verifier TEXT,                            -- PKCE verifier (X)
  expires_at    TEXT NOT NULL,
  used_at       TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_oauth_states_exp ON oauth_states(expires_at);

-- Public contact form inbox.
CREATE TABLE contact_messages (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL,
  topic TEXT NOT NULL CHECK (topic IN ('general','support','business','partnership','press','privacy')),
  message TEXT NOT NULL, ip_hash TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','handled','spam')),
  created_at TEXT NOT NULL, handled_by TEXT, handled_at TEXT
);
CREATE INDEX idx_contact_status ON contact_messages(status, created_at DESC);

-- Surveys and market-research tasks (platform-funded; rewards come from reward_rules 'survey' / 'market_research').
CREATE TABLE surveys (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('survey','market_research')),
  questions TEXT NOT NULL,                         -- JSON array; may contain answer keys for attention checks, never sent to users
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','closed')),
  max_responses INTEGER NOT NULL CHECK (max_responses > 0),
  min_seconds INTEGER NOT NULL CHECK (min_seconds >= 0),
  ends_at TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_surveys_status ON surveys(status, created_at DESC);

CREATE TABLE survey_responses (
  id TEXT PRIMARY KEY, survey_id TEXT NOT NULL REFERENCES surveys(id), user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('started','accepted','rejected')),
  started_at TEXT NOT NULL, submitted_at TEXT, answers TEXT, reject_reason TEXT, reward_tx_id TEXT,
  UNIQUE (survey_id, user_id)                      -- one response per person per survey
);
CREATE INDEX idx_survey_resp_status ON survey_responses(survey_id, status);

-- No platform is switchable until an admin enables it (and credentials exist as Worker secrets).
INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES ('social_enabled_platforms', '[]', datetime('now'));
