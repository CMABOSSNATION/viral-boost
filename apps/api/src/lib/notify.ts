/** In-app notification. Never throws: a failed notification must not break the money/auth flow it follows. */
export async function notify(db: D1Database, userId: string, type: string, title: string, body: string) {
  try {
    await db.prepare(`INSERT INTO notifications (id,user_id,type,title,body,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), userId, type, title, body, new Date().toISOString()).run();
  } catch (e) { console.error('notify failed', e); }
}
