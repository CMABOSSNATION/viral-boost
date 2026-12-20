import { applyLedger } from './wallet';
import { notify } from './notify';
import { utcDay } from '../campaigns/config';

export interface LedgerRow { type: string; amount: number; created_at: string }
const EARNED = new Set(['reward', 'bonus']);          // only coins the user EARNED can expire; purchased coins never do
const DAY = 86400_000;

/**
 * FIFO lot accounting over the immutable ledger: every credit is a lot, every debit consumes the oldest lots first.
 * What is left of earned lots older than the cutoff is what expires. Purchased/refunded/adjusted coins never expire.
 * Because expiry debits are themselves consumption, running this twice cannot expire the same coins twice.
 */
export function computeExpiry(rows: LedgerRow[], now: number, expiryDays: number, warnDays = 7): { expirable: number; expiringSoon: number } {
  if (expiryDays <= 0) return { expirable: 0, expiringSoon: 0 };
  const lots: { earned: boolean; at: number; left: number }[] = [];
  let head = 0;
  for (const r of rows) {
    if (r.amount > 0) { lots.push({ earned: EARNED.has(r.type), at: Date.parse(r.created_at), left: r.amount }); continue; }
    let need = -r.amount;
    while (need > 0 && head < lots.length) {
      const take = Math.min(need, lots[head].left);
      lots[head].left -= take; need -= take;
      if (lots[head].left === 0) head++;
    }
  }
  const cutoff = now - expiryDays * DAY, soon = now - (expiryDays - warnDays) * DAY;
  let expirable = 0, within = 0;
  for (let i = head; i < lots.length; i++) {
    const l = lots[i]; if (!l.earned || l.left <= 0) continue;
    if (l.at <= cutoff) expirable += l.left; else if (l.at <= soon) within += l.left;
  }
  return { expirable, expiringSoon: within };
}

export async function ledgerRows(db: D1Database, userId: string): Promise<LedgerRow[]> {
  const { results } = await db.prepare(`SELECT type, amount, created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at, rowid LIMIT 20000`).bind(userId).all<LedgerRow>();
  return results;
}

/** Daily job. At most one expiry entry per user per day (UNIQUE reference); amount can never exceed the balance. */
export async function runCoinExpiry(db: D1Database, expiryDays: number, limit = 500): Promise<number> {
  if (expiryDays <= 0) return 0;
  const cutoffIso = new Date(Date.now() - expiryDays * DAY).toISOString();
  const { results } = await db.prepare(
    `SELECT DISTINCT t.user_id FROM coin_transactions t JOIN wallets w ON w.user_id=t.user_id
     WHERE t.type IN ('reward','bonus') AND t.amount > 0 AND t.created_at <= ? AND w.balance > 0 LIMIT ?`,
  ).bind(cutoffIso, limit).all<{ user_id: string }>();
  let n = 0;
  for (const { user_id } of results) {
    const { expirable } = computeExpiry(await ledgerRows(db, user_id), Date.now(), expiryDays);
    const bal = (await db.prepare(`SELECT balance FROM wallets WHERE user_id=?`).bind(user_id).first<{ balance: number }>())?.balance ?? 0;
    const amount = Math.min(expirable, bal);
    if (amount <= 0) continue;
    const r = await applyLedger(db, { userId: user_id, type: 'expiry', amount: -amount, reference: `expiry:${user_id}:${utcDay()}`, description: `Expired earned coins (older than ${expiryDays} days)` });
    if (r === 'applied') { n++; await notify(db, user_id, 'coins_expired', 'Coins expired', `${amount} earned SC expired after ${expiryDays} days. Purchased coins never expire.`); }
  }
  return n;
}
