-- Task reminders: at most one email and one in-app notice per person per day, only when there are NEW tasks they can do. Every email has a one-click unsubscribe.
CREATE TABLE reminder_state (
  user_id          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  optout           INTEGER NOT NULL DEFAULT 0,
  optout_at        TEXT,
  last_checked_day TEXT,                 -- YYYY-MM-DD (UTC): the person was looked at today, so they are not looked at again
  last_sent_at     TEXT,                 -- the last time they were told about tasks (email or in-app): "new" means newer than this
  last_email_at    TEXT                  -- the last email (counts toward the daily email cap)
);
CREATE INDEX idx_reminder_checked ON reminder_state(last_checked_day);
CREATE INDEX idx_reminder_email   ON reminder_state(last_email_at);
