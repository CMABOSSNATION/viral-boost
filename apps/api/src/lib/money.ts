import { getSetting } from './settings';

/** UGX earnings wallet (marketplace sales, refunds, withdrawals). Separate from Social Coins. */
export type MoneyType = 'sale' | 'refund' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment';
export type MoneyResult = 'applied' | 'duplicate' | 'insufficient';

export async function moneyBalance(db: D1Database, userId: string): Promise<number> {
  const r = await db.prepare(`SELECT COALESCE(SUM(amount_ugx),0) AS b FROM money_ledger WHERE user_id=?`).bind(userId).first<{ b: number }>();
  return r?.b ?? 0;
}

/**
 * Apply one ledger entry exactly once (UNIQUE reference). A debit is refused in the same statement if it would take the balance below zero,
 * so two simultaneous withdrawals can never overdraw the wallet.
 */
export async function applyMoney(db: D1Database, e: { userId: string; amount: number; type: MoneyType; reference: string; description: string }): Promise<MoneyResult> {
  const res = await db.prepare(
    `INSERT OR IGNORE INTO money_ledger (id,user_id,amount_ugx,type,reference,description,created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
      WHERE (SELECT COALESCE(SUM(amount_ugx),0) FROM money_ledger WHERE user_id=?2) + ?3 >= 0`,
  ).bind(crypto.randomUUID(), e.userId, e.amount, e.type, e.reference, e.description, new Date().toISOString()).run();
  if (res.meta.changes === 1) return 'applied';
  const dup = await db.prepare(`SELECT 1 FROM money_ledger WHERE reference=?`).bind(e.reference).first();
  return dup ? 'duplicate' : 'insufficient';
}

export interface MarketSettings { commissionPercent: number; autoReleaseDays: number; minWithdrawal: number }
export async function marketSettings(db: D1Database): Promise<MarketSettings> {
  const [commissionPercent, autoReleaseDays, minWithdrawal] = await Promise.all([
    getSetting<number>(db, 'market_commission_percent', 7),
    getSetting<number>(db, 'market_auto_release_days', 7),
    getSetting<number>(db, 'min_withdrawal_ugx', 5000),
  ]);
  return { commissionPercent, autoReleaseDays, minWithdrawal };
}
