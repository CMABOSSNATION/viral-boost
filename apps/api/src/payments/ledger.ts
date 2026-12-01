/**
 * Atomic purchase credit. D1 runs db.batch() as one transaction.
 * Every statement is guarded so replays / concurrent calls change nothing:
 *  - payments status flip only from pending/expired
 *  - ledger insert only while payments.ledger_tx_id IS NULL (+ UNIQUE reference 'purchase:<id>')
 *  - wallet update only if THIS call's ledger row exists
 * CALLER MUST HAVE VERIFIED SUCCESS WITH THE PROVIDER (transaction-status) BEFORE CALLING.
 */
export type CreditOutcome = 'credited' | 'already_credited' | 'not_eligible';

export async function creditPurchase(db: D1Database, paymentId: string, providerStatus: string): Promise<CreditOutcome> {
  const txId = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.batch([
    db.prepare(`UPDATE payments SET status='successful', provider_status=?3, updated_at=?2
                WHERE id=?1 AND kind='coins' AND status IN ('pending','expired')`).bind(paymentId, now, providerStatus),
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id, balance, updated_at)
                SELECT user_id, 0, ?2 FROM payments WHERE id=?1`).bind(paymentId, now),
    db.prepare(`INSERT INTO coin_transactions
                  (id, user_id, type, amount, balance_before, balance_after, reference, description, payment_id, created_at)
                SELECT ?1, p.user_id, 'purchase', p.coins, w.balance, w.balance + p.coins,
                       'purchase:' || p.id, 'Coin purchase ' || p.reference, p.id, ?3
                FROM payments p JOIN wallets w ON w.user_id = p.user_id
                WHERE p.id=?2 AND p.kind='coins' AND p.status='successful' AND p.ledger_tx_id IS NULL`).bind(txId, paymentId, now),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?1), updated_at=?3
                WHERE user_id = (SELECT user_id FROM payments WHERE id=?2)
                  AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(txId, paymentId, now),
    db.prepare(`UPDATE payments SET ledger_tx_id=?1, credited_at=?3, updated_at=?3
                WHERE id=?2 AND ledger_tx_id IS NULL AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?1)`).bind(txId, paymentId, now),
  ]);

  const row = await db.prepare(`SELECT status, ledger_tx_id FROM payments WHERE id=?`).bind(paymentId)
    .first<{ status: string; ledger_tx_id: string | null }>();
  if (row?.ledger_tx_id === txId) return 'credited';
  if (row?.ledger_tx_id) return 'already_credited';
  return 'not_eligible';
}
