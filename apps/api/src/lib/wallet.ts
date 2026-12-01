/**
 * General ledger writer for everything except purchases (those go through payments/ledger.ts).
 * One atomic D1 batch. Idempotent on `reference` (UNIQUE). Debits can never take balance below 0.
 * Callers pick deterministic references, e.g. `welcome:<userId>`, `campaign:<id>:user:<id>`, `referral:<referredId>`.
 */
export type LedgerType = 'reward' | 'spend' | 'bonus' | 'admin_adjustment' | 'reversal' | 'expiry' | 'refund';
export type LedgerResult = 'applied' | 'duplicate' | 'insufficient';

export async function applyLedger(db: D1Database, e: {
  userId: string; type: LedgerType; amount: number; reference: string; description: string;
  campaignId?: string; paymentId?: string;
}): Promise<LedgerResult> {
  if (!Number.isSafeInteger(e.amount) || e.amount === 0) throw new Error('ledger amount must be a non-zero integer');
  const txId = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id, balance, updated_at) VALUES (?1, 0, ?2)`).bind(e.userId, now),
    // OR IGNORE: swallows the UNIQUE(reference) replay AND the balance guard (0 rows selected).
    db.prepare(`INSERT OR IGNORE INTO coin_transactions
                  (id,user_id,type,amount,balance_before,balance_after,reference,description,payment_id,campaign_id,created_at)
                SELECT ?1, w.user_id, ?3, ?4, w.balance, w.balance + ?4, ?5, ?6, ?7, ?8, ?9
                FROM wallets w WHERE w.user_id = ?2 AND w.balance + ?4 >= 0`)
      .bind(txId, e.userId, e.type, e.amount, e.reference, e.description, e.paymentId ?? null, e.campaignId ?? null, now),
    db.prepare(`UPDATE wallets SET balance = balance + ?2, updated_at = ?3
                WHERE user_id = ?4 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id = ?1)`)
      .bind(txId, e.amount, now, e.userId),
  ]);

  if (await db.prepare(`SELECT 1 FROM coin_transactions WHERE id=?`).bind(txId).first()) return 'applied';
  if (await db.prepare(`SELECT 1 FROM coin_transactions WHERE reference=?`).bind(e.reference).first()) return 'duplicate';
  return 'insufficient';
}
