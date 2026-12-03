/** Fixed-window limiter in D1. Returns true if the call is allowed. */
export async function rateLimit(db: D1Database, key: string, max: number, windowSec: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key) DO UPDATE SET
       count        = CASE WHEN window_start <= ?2 - ?3 THEN 1  ELSE count + 1 END,
       window_start = CASE WHEN window_start <= ?2 - ?3 THEN ?2 ELSE window_start END
     RETURNING count`,
  ).bind(key, now, windowSec).first<{ count: number }>();
  return (row?.count ?? 1) <= max;
}

/** Read-only check: has this key already used up its allowance in the current window? (does not count a hit) */
export async function isLimited(db: D1Database, key: string, max: number, windowSec: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(`SELECT count, window_start FROM rate_limits WHERE key=?`).bind(key).first<{ count: number; window_start: number }>();
  return !!row && row.window_start > now - windowSec && row.count >= max;
}

/** Forget a key (e.g. after a successful login). */
export async function clearLimit(db: D1Database, key: string): Promise<void> {
  await db.prepare(`DELETE FROM rate_limits WHERE key=?`).bind(key).run();
}
