export async function audit(db: D1Database, actorId: string, action: string, targetType: string, targetId: string, detail?: unknown) {
  await db.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), actorId, action, targetType, targetId, detail === undefined ? null : JSON.stringify(detail), new Date().toISOString()).run();
}
