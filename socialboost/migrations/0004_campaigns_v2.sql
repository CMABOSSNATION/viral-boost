-- Campaign economics + lifecycle columns, and Phase 3 settings.
ALTER TABLE campaigns ADD COLUMN cost_per_completion INTEGER NOT NULL DEFAULT 1;  -- reward + platform fee, in SC
ALTER TABLE campaigns ADD COLUMN min_seconds INTEGER NOT NULL DEFAULT 15;         -- minimum dwell before completion counts
ALTER TABLE campaigns ADD COLUMN funded_at TEXT;                                   -- set when budget was escrowed from the owner's wallet
ALTER TABLE campaigns ADD COLUMN settled_at TEXT;                                  -- set once when the campaign reaches a final state (refund happens here)
ALTER TABLE campaigns ADD COLUMN admin_hold INTEGER NOT NULL DEFAULT 0;            -- 1 = paused by admin; owner cannot resume
ALTER TABLE campaign_budget_reservations ADD COLUMN released_at TEXT;

CREATE INDEX idx_part_started ON campaign_participations(status, started_at);
CREATE INDEX idx_part_campaign_ip ON campaign_participations(campaign_id, ip_hash);
CREATE INDEX idx_referrals_status ON referrals(status);

INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES
 ('campaign_fee_percent',         '20',  datetime('now')),   -- platform margin on top of the user reward
 ('campaign_reward_min',          '1',   datetime('now')),
 ('campaign_reward_max',          '100', datetime('now')),
 ('campaign_min_budget',          '100', datetime('now')),
 ('campaign_max_open_per_user',   '10',  datetime('now')),
 ('participation_min_seconds',    '15',  datetime('now')),
 ('participation_window_minutes', '30',  datetime('now')),
 ('daily_campaign_earn_cap',      '500', datetime('now')),   -- SC a user can earn from campaigns per UTC day
 ('campaign_max_per_ip',          '5',   datetime('now')),   -- participants from one IP per campaign (mobile networks share IPs)
 ('max_open_participations',      '5',   datetime('now')),
 ('referral_min_completions',     '1',   datetime('now')),
 ('referral_daily_cap',           '20',  datetime('now')),
 ('report_autopause_threshold',   '3',   datetime('now'));
