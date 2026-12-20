import { applyLedger, type LedgerType } from './wallet';
import { getSetting } from './settings';

/**
 * The wallet is real money: `wallets.balance` is Uganda shillings. Marketplace sales, refunds, withdrawals, gifts, task pay,
 * deposits and campaign budgets all use this one balance and the same atomic, idempotent ledger (lib/wallet.ts).
 */
export type MoneyType = 'sale' | 'refund' | 'withdrawal' | 'withdrawal_reversal' | 'adjustment' | 'gift';
export type MoneyResult = 'applied' | 'duplicate' | 'insufficient';

const LEDGER_TYPE: Record<MoneyType, LedgerType> = {
  sale: 'reward', gift: 'reward', refund: 'refund', withdrawal_reversal: 'refund', withdrawal: 'spend', adjustment: 'admin_adjustment',
};

export async function moneyBalance(db: D1Database, userId: string): Promise<number> {
  const r = await db.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(userId).first<{ balance: number }>();
  return r?.balance ?? 0;
}

/** One ledger entry, applied exactly once per `reference`. A debit is refused if it would take the balance below zero. */
export function applyMoney(db: D1Database, e: { userId: string; amount: number; type: MoneyType; reference: string; description: string }): Promise<MoneyResult> {
  return applyLedger(db, { userId: e.userId, type: LEDGER_TYPE[e.type], amount: e.amount, reference: e.reference, description: e.description });
}

export interface MarketSettings { commissionPercent: number; autoReleaseDays: number; minWithdrawal: number; giftCommissionPercent: number; boostUgx: number }
export async function marketSettings(db: D1Database): Promise<MarketSettings> {
  const [commissionPercent, autoReleaseDays, minWithdrawal, giftCommissionPercent, boostUgx] = await Promise.all([
    getSetting<number>(db, 'market_commission_percent', 7),
    getSetting<number>(db, 'market_auto_release_days', 7),
    getSetting<number>(db, 'min_withdrawal_ugx', 5000),
    getSetting<number>(db, 'gift_commission_percent', 10),
    getSetting<number>(db, 'market_boost_ugx', 1000),
  ]);
  return { commissionPercent, autoReleaseDays, minWithdrawal, giftCommissionPercent, boostUgx };
}

/**
 * What a person may withdraw: money EARNED on the platform (marketplace sales, gig and service payouts, gifts) that has not been
 * withdrawn yet. Money they added by mobile money or card is spendable but never withdrawable, so a top-up cannot be cashed out.
 * Spending uses top-up money first; only the part of spending beyond their top-ups is counted against earnings. Computed from the ledger,
 * so it needs no extra table. Never more than the current balance.
 */
export async function withdrawableUgx(db: D1Database, userId: string): Promise<number> {
  const r = await db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN type='reward' AND amount>0 THEN amount END),0) AS earned,
       COALESCE(SUM(CASE WHEN type='reversal' THEN amount END),0) AS reversals,
       COALESCE(SUM(CASE WHEN type='purchase' AND amount>0 THEN amount END),0) AS topups,
       COALESCE(SUM(CASE WHEN type='spend' AND reference LIKE 'wd:%' THEN -amount END),0) AS withdrawn,
       COALESCE(SUM(CASE WHEN type='refund' AND reference LIKE 'wdrev:%' THEN amount END),0) AS returned,
       COALESCE(SUM(CASE WHEN type='spend' AND reference NOT LIKE 'wd:%' THEN -amount END),0) AS spent,
       COALESCE(SUM(CASE WHEN type='refund' AND reference NOT LIKE 'wdrev:%' THEN amount END),0) AS refunded
     FROM coin_transactions WHERE user_id=?`,
  ).bind(userId).first<{ earned: number; reversals: number; topups: number; withdrawn: number; returned: number; spent: number; refunded: number }>();
  if (!r) return 0;
  const netSpent = Math.max(0, r.spent - r.refunded);
  const spentFromEarnings = Math.max(0, netSpent - r.topups);
  const earnedLeft = r.earned + r.reversals - (r.withdrawn - r.returned) - spentFromEarnings;
  return Math.max(0, Math.min(await moneyBalance(db, userId), earnedLeft));
}
