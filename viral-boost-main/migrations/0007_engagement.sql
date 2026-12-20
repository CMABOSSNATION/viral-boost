-- Real-content campaigns: a campaign now asks for ONE action on a public TikTok / YouTube / Instagram / Facebook / X link.
-- Rewards for non-"view" actions are held until the advertiser (or the auto-approve timer) accepts the submission.
ALTER TABLE campaigns ADD COLUMN action_type TEXT NOT NULL DEFAULT 'view';      -- view | like | follow | subscribe | comment | share
ALTER TABLE campaigns ADD COLUMN link_kind TEXT NOT NULL DEFAULT 'other';        -- content | profile | other
ALTER TABLE campaigns ADD COLUMN embed_url TEXT;                                 -- player URL on an allow-listed host, or NULL
ALTER TABLE campaigns ADD COLUMN target_handle TEXT;                             -- profile handle for follow / subscribe

ALTER TABLE campaign_participations ADD COLUMN proof_text TEXT;                  -- comment text, or the member's own handle
ALTER TABLE campaign_participations ADD COLUMN proof_file_id TEXT;               -- optional screenshot (needs R2)
ALTER TABLE campaign_participations ADD COLUMN review_due_at TEXT;               -- auto-approved at this time unless reviewed
ALTER TABLE campaign_participations ADD COLUMN reviewed_by TEXT;
ALTER TABLE campaign_participations ADD COLUMN reject_reason TEXT;
ALTER TABLE campaign_participations ADD COLUMN disputed_at TEXT;

CREATE INDEX idx_part_review ON campaign_participations(status, review_due_at);
CREATE INDEX idx_part_camp_status ON campaign_participations(campaign_id, status);

INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES
 ('review_hold_hours',        '24', datetime('now')),   -- advertiser review window before auto-approval
 ('max_rejections_per_week',  '3',  datetime('now'));   -- members with this many recent rejections cannot start like/follow/comment/share tasks
