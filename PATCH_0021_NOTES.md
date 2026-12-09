# Patch 0021: Task reminders (email + in-app)

- Once a day (09:00 to 19:00 Uganda time) every verified member who has NEW tasks they can do gets one notice in the app and one email. Nothing when nothing is new. Never more than one a day.
- Members can switch it off in Notifications ("Daily task reminders"). Every email has a "Stop these emails" link and the one-click unsubscribe button mail apps show.
- Admin > Settings: `task_reminders_enabled`, `task_email_daily_cap` (default 200 emails a day: set it to what your email plan allows), `task_email_hour_utc` (default 6).
- Admin test: POST /api/admin/reminders/test sends YOU the email now.
- New migration 0017.
