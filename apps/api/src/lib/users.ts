import { notify } from './notify';

export type ModResult = 'ok' | 'not_found' | 'is_admin' | 'is_self' | 'not_suspended';

/** Suspend: block login (sessions deleted), and put the user's live campaigns on admin hold so they stop spending. */
export async function suspendUser(db: D1Database, targetId: string, actorId: string, reason: string): Promise<ModResult> {
  if (targetId === actorId) return 'is_self';
  const u = await db.prepare(`SELECT id FROM users WHERE id=? AND status<>'deleted'`).bind(targetId).first();
  if (!u) return 'not_found';
  if (await db.prepare(`SELECT 1 FROM user_roles WHERE user_id=? AND role='admin'`).bind(targetId).first()) return 'is_admin';
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`UPDATE users SET status='suspended', suspended_reason=?2, updated_at=?3 WHERE id=?1`).bind(targetId, reason, now),
    db.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(targetId),
    db.prepare(`UPDATE campaigns SET status='paused', admin_hold=1, updated_at=?2 WHERE owner_id=?1 AND status='active'`).bind(targetId, now),
  ]);
  return 'ok';
}

/** Restore access. Campaigns that were put on hold stay on hold until an admin releases each one deliberately. */
export async function restoreUser(db: D1Database, targetId: string): Promise<ModResult> {
  const r = await db.prepare(`UPDATE users SET status='active', suspended_reason=NULL, updated_at=? WHERE id=? AND status='suspended'`).bind(new Date().toISOString(), targetId).run();
  if (!r.meta.changes) return 'not_suspended';
  await notify(db, targetId, 'security_alert', 'Account restored', 'Your account access has been restored.');
  return 'ok';
}
