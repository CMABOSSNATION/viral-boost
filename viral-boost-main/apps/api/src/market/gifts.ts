import { applyLedger, creditStatements } from '../lib/wallet';
import { notify } from '../lib/notify';

const iso = () => new Date().toISOString();

/** Credit the artist for a gift whose payment from the fan already went through. Atomic and once-only. */
export async function completeGift(db: D1Database, giftId: string): Promise<boolean> {
  const res = await db.batch([
    db.prepare(`UPDATE gifts SET status='paid' WHERE id=?1 AND status='pending'`).bind(giftId),
    ...creditStatements(db, { type: 'reward', reference: `giftcredit:${giftId}`, description: 'Gift from a fan', fromSql: "gifts g WHERE g.id=?S AND g.status='paid'", userCol: 'g.to_user_id', amountCol: 'g.artist_amount_ugx', sourceId: giftId }),
  ]);
  if (res[0].meta.changes !== 1) return false;
  const g = await db.prepare(`SELECT g.to_user_id, g.amount_ugx, g.artist_amount_ugx, g.message, t.title, u.username FROM gifts g JOIN tracks t ON t.id=g.track_id JOIN users u ON u.id=g.from_user_id WHERE g.id=?`).bind(giftId).first<any>();
  if (g) await notify(db, g.to_user_id, 'gift_received', 'You received a gift!', `@${g.username} gifted you UGX ${g.artist_amount_ugx.toLocaleString('en-US')} for "${g.title}".${g.message ? ` "${g.message}"` : ''}`);
  return true;
}

/** A fan gifts money to the artist of a song, from their own wallet. The platform keeps a small admin-set commission. */
export async function sendGift(db: D1Database, a: { trackId: string; fromUserId: string; amount: number; message?: string | null; commissionPercent: number }):
  Promise<{ ok: true; giftId: string; artistAmount: number } | { ok: false; code: 'not_found' | 'own' | 'insufficient' | 'too_small' }> {
  const t = await db.prepare(`SELECT owner_id, title, artist_name, status FROM tracks WHERE id=?`).bind(a.trackId).first<any>();
  if (!t || t.status !== 'live') return { ok: false, code: 'not_found' };
  if (t.owner_id === a.fromUserId) return { ok: false, code: 'own' };
  const commission = Math.round((a.amount * a.commissionPercent) / 100); const artistAmount = a.amount - commission;
  if (artistAmount <= 0) return { ok: false, code: 'too_small' };
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO gifts (id,track_id,from_user_id,to_user_id,amount_ugx,commission_ugx,artist_amount_ugx,message,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .bind(id, a.trackId, a.fromUserId, t.owner_id, a.amount, commission, artistAmount, a.message || null, iso()).run();
  const r = await applyLedger(db, { userId: a.fromUserId, type: 'spend', amount: -a.amount, reference: `gift:${id}`, description: `Gift to ${t.artist_name}` });
  if (r === 'insufficient') { await db.prepare(`DELETE FROM gifts WHERE id=?`).bind(id).run(); return { ok: false, code: 'insufficient' }; }
  await completeGift(db, id);
  return { ok: true, giftId: id, artistAmount };
}

/** Cron: finish gifts that were paid for but not yet credited (interrupted request), and drop abandoned ones. */
export async function settleGifts(db: D1Database) {
  const { results } = await db.prepare(
    `SELECT g.id FROM gifts g WHERE g.status='pending' AND g.created_at < ? AND EXISTS (SELECT 1 FROM coin_transactions c WHERE c.reference='gift:'||g.id) LIMIT 25`,
  ).bind(new Date(Date.now() - 60_000).toISOString()).all<{ id: string }>();
  for (const r of results) await completeGift(db, r.id);
  await db.prepare(`DELETE FROM gifts WHERE status='pending' AND created_at < ? AND NOT EXISTS (SELECT 1 FROM coin_transactions c WHERE c.reference='gift:'||gifts.id)`)
    .bind(new Date(Date.now() - 10 * 60_000).toISOString()).run();
}
