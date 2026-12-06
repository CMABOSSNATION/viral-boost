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
