/**
 * Card top-ups (Visa / Mastercard) for customers outside Uganda.
 *  - Prices are USD packages an admin controls (card_packages_usd). The wallet stays in UGX: credit = USD x card_credit_ugx_per_usd (+ bonus), fixed when the payment starts.
 *  - Card details are typed on the payment provider's own page, never here. We only keep a reference, the amount and the status.
 *  - A payment is trusted only after the provider's status check says successful (a webhook alone never credits), and money is added once only (UNIQUE ledger reference).
 *  - Money added by card can be spent on VIRAL BOOST but not withdrawn (card_lock_withdrawals), and a first card purchase is capped, to blunt stolen-card fraud and chargebacks.
 *  - Same LivePay API and key as mobile money, card endpoint POST /card-collection (USD, $1 to $5,000). The feature is OFF until an admin switches card_enabled on. card_checkout_path is optional (empty = /card-collection).
 */
import { getSetting } from '../lib/settings';
import { applyLedger, creditStatements } from '../lib/wallet';
import { moneyBalance } from '../lib/money';
import { randomCode } from '../lib/crypto';
import { getGateway, type PaymentEnv, type StatusResult } from '../payments/gateway';

export interface Pkg { usd: number; bonusPercent: number }
export const DEFAULT_PACKAGES: Pkg[] = [{ usd: 5, bonusPercent: 0 }, { usd: 10, bonusPercent: 0 }, { usd: 25, bonusPercent: 0 }, { usd: 50, bonusPercent: 5 }, { usd: 100, bonusPercent: 5 }];
const iso = (d = Date.now()) => new Date(d).toISOString();
const PATH_OK = /^\/[A-Za-z0-9/_-]{1,80}$/;
export const DEFAULT_CARD_PATH = '/card-collection';      // LivePay's card endpoint, same API and key as mobile money

export function cleanPackages(v: unknown): Pkg[] {
  const out = new Map<number, Pkg>();
  if (Array.isArray(v)) for (const p of v) { const usd = Number((p as any)?.usd), b = Number((p as any)?.bonusPercent ?? 0); if (Number.isInteger(usd) && usd >= 1 && usd <= 1000 && Number.isInteger(b) && b >= 0 && b <= 100) out.set(usd, { usd, bonusPercent: b }); }
  const list = [...out.values()].sort((a, b) => a.usd - b.usd).slice(0, 8);
  return list.length ? list : DEFAULT_PACKAGES;
}
export const creditFor = (usd: number, bonusPercent: number, rate: number) => Math.round((usd * rate * (100 + bonusPercent)) / 100);

export async function cardConfig(db: D1Database) {
  const [on, rate, pk, firstMax, dailyMax, lock, path] = await Promise.all([
    getSetting<boolean>(db, 'card_enabled', false), getSetting<number>(db, 'card_credit_ugx_per_usd', 2400), getSetting<unknown>(db, 'card_packages_usd', DEFAULT_PACKAGES),
    getSetting<number>(db, 'card_first_max_usd', 50), getSetting<number>(db, 'card_daily_max_usd', 200), getSetting<boolean>(db, 'card_lock_withdrawals', true), getSetting<string>(db, 'card_checkout_path', ''),
  ]);
  const r = Number.isInteger(rate) && rate > 0 ? rate : 2400;
  const useJ = typeof path === 'string' && path.trim() && path.trim() !== '/collect-money' ? path.trim() : DEFAULT_CARD_PATH;      // '/collect-money' is the mobile-money call and can never take cards
  return {
    enabled: on === true && PATH_OK.test(useJ), rate: r, packages: cleanPackages(pk).map((p) => ({ ...p, creditUgx: creditFor(p.usd, p.bonusPercent, r) })),
    firstMaxUsd: Number.isInteger(firstMax) && firstMax > 0 ? firstMax : 50, dailyMaxUsd: Number.isInteger(dailyMax) && dailyMax > 0 ? dailyMax : 200, lockWithdrawals: lock !== false, path: useJ,
  };
}
export type CardConfig = Awaited<ReturnType<typeof cardConfig>>;

export interface CardRow {
  id: string; user_id: string; provider: string; reference: string; usd_cents: number; credit_ugx: number; rate_ugx: number; bonus_percent: number; status: 'pending' | 'successful' | 'failed' | 'expired' | 'cancelled';
  checkout_url: string | null; provider_ref: string | null; provider_status: string | null; failure_reason: string | null; needs_review: number; review_note: string | null; credited_at: string | null; provider_reply: string | null; reversed_ugx: number; reversed_at: string | null; reversal_note: string | null; expires_at: string;
  last_checked_at: string | null; check_count: number; created_at: string; updated_at: string;
}
export const cardView = (p: CardRow) => ({ id: p.id, usd: p.usd_cents / 100, creditUgx: p.credit_ugx, bonusPercent: p.bonus_percent, status: p.status, credited: !!p.credited_at, checkoutUrl: p.status === 'pending' ? p.checkout_url : null, createdAt: p.created_at, creditedAt: p.credited_at, expiresAt: p.expires_at });
const getRow = (db: D1Database, id: string) => db.prepare(`SELECT * FROM card_payments WHERE id=?`).bind(id).first<CardRow>();

/** <=30 chars, no spaces (LivePay rule): 'CP' + 8 + 14 = 24. */
export function newCardReference(): string { return 'CP' + Date.now().toString(36).toUpperCase() + randomCode(14); }

export type StartResult = { ok: true; payment: CardRow; checkoutUrl: string } | { ok: false; status: number; message: string };
export async function startCardCheckout(env: PaymentEnv & { APP_URL: string }, userId: string, usd: number, ipHash: string): Promise<StartResult> {
  const db = env.DB; const cfg = await cardConfig(db);
  if (!cfg.enabled) return { ok: false, status: 503, message: 'Card payments are not available yet.' };
  const pkg = cfg.packages.find((p) => p.usd === usd);
  if (!pkg) return { ok: false, status: 400, message: 'Choose one of the listed amounts.' };
  const done = await db.prepare(`SELECT COUNT(*) n FROM card_payments WHERE user_id=? AND status='successful'`).bind(userId).first<{ n: number }>();
  if ((done?.n ?? 0) === 0 && usd > cfg.firstMaxUsd) return { ok: false, status: 400, message: `For your first card payment the most you can add is $${cfg.firstMaxUsd}. After that you can add more.` };
  const day = await db.prepare(`SELECT COALESCE(SUM(usd_cents),0) c FROM card_payments WHERE user_id=? AND status IN ('pending','successful') AND created_at>?`).bind(userId, iso(Date.now() - 24 * 3600_000)).first<{ c: number }>();
  if ((day?.c ?? 0) + usd * 100 > cfg.dailyMaxUsd * 100) return { ok: false, status: 400, message: `The most you can add by card in one day is $${cfg.dailyMaxUsd}. Try again tomorrow.` };
  const open = await db.prepare(`SELECT * FROM card_payments WHERE user_id=? AND status='pending' AND usd_cents=? AND checkout_url IS NOT NULL AND created_at>? ORDER BY created_at DESC LIMIT 1`).bind(userId, usd * 100, iso(Date.now() - 10 * 60_000)).first<CardRow>();
  if (open) return { ok: true, payment: open, checkoutUrl: open.checkout_url! };       // a tap on the same package again opens the same checkout, never a second charge

  const gw = getGateway(env); if (!gw.createCardCheckout) return { ok: false, status: 503, message: 'Card payments are not available yet.' };
  const id = crypto.randomUUID(); const now = iso(); const reference = newCardReference(); const credit = pkg.creditUgx;
  await db.prepare(`INSERT INTO card_payments (id,user_id,provider,reference,usd_cents,credit_ugx,rate_ugx,bonus_percent,status,ip_hash,expires_at,created_at,updated_at) VALUES (?1,?2,'livepay',?3,?4,?5,?6,?7,'pending',?8,?9,?10,?10)`)
    .bind(id, userId, reference, usd * 100, credit, cfg.rate, pkg.bonusPercent, ipHash, iso(Date.now() + 30 * 60_000), now).run();
  const who = await db.prepare(`SELECT email, phone_norm FROM users WHERE id=?`).bind(userId).first<{ email: string; phone_norm: string | null }>();
  const r = await gw.createCardCheckout({ reference, amountUsd: usd.toFixed(2), description: 'VIRAL BOOST wallet top-up', returnUrl: `${env.APP_URL.replace(/\/+$/, '')}/my-card/${id}`, path: cfg.path, email: who?.email, phone: who?.phone_norm ?? undefined });
  if (!r.ok || !r.url) {
    // Nothing was charged: the provider gave no checkout page. An ambiguous failure stays pending so a late payment is still found by the status check.
    await db.prepare(`UPDATE card_payments SET ${r.ambiguous ? '' : `status='failed', `}failure_reason=?, provider_reply=?, updated_at=? WHERE id=?`).bind(String(r.errorMessage ?? 'no checkout').slice(0, 200), r.reply ?? null, iso(), id).run();
    return { ok: false, status: 502, message: 'We could not start the card payment. Nothing was charged. Please try again in a few minutes.' };
  }
  await db.prepare(`UPDATE card_payments SET checkout_url=?, provider_ref=?, provider_reply=?, updated_at=? WHERE id=?`).bind(r.url, r.providerRef ?? null, r.reply ?? null, iso(), id).run();
  return { ok: true, payment: (await getRow(db, id))!, checkoutUrl: r.url };
}

/** Ask the provider what happened, then change our record. The only place a card payment can become money. */
export async function refreshCard(env: PaymentEnv, id: string): Promise<CardRow | null> {
  const db = env.DB; const p = await getRow(db, id); if (!p) return null;
  if (p.credited_at || p.status === 'failed' || (p.status === 'cancelled' && !p.checkout_url)) return p;
  let st: StatusResult; const now = iso();
  try { st = await getGateway(env).getStatus(p.reference, 'USD'); } catch { return p; }          // provider unreachable: keep as is, the cron tries again
  await db.prepare(`UPDATE card_payments SET last_checked_at=?, check_count=check_count+1, provider_status=? WHERE id=?`).bind(now, st.providerStatus ?? null, id).run();
  if (st.status === 'successful') {
    const usd = p.usd_cents / 100;
    if (st.amount !== undefined && Math.abs(st.amount - usd) > 0.011) {      // the provider says a different amount was paid: no credit, an admin looks at it
      await db.prepare(`UPDATE card_payments SET needs_review=1, review_note=?, updated_at=? WHERE id=?`).bind(`provider amount ${st.amount} differs from ${usd.toFixed(2)}`, now, id).run();
      return getRow(db, id);
    }
    if (p.needs_review) return getRow(db, id);
    await db.batch([
      db.prepare(`UPDATE card_payments SET status='successful', credited_at=?1, failure_reason=NULL, updated_at=?1 WHERE id=?2 AND credited_at IS NULL`).bind(now, id),
      ...creditStatements(db, { type: 'purchase', reference: `card:${id}`, description: `Card top-up $${usd.toFixed(2)}`, fromSql: `card_payments c WHERE c.id=?S AND c.credited_at IS NOT NULL`, userCol: 'c.user_id', amountCol: 'c.credit_ugx', sourceId: id }),
    ]);
  } else if (st.status === 'failed' || st.status === 'cancelled') {
    await db.prepare(`UPDATE card_payments SET status=?, failure_reason='payment was not completed', updated_at=? WHERE id=? AND credited_at IS NULL AND status IN ('pending','expired')`).bind(st.status, now, id).run();
  } else if (p.status === 'pending' && p.expires_at < now) {
    await db.prepare(`UPDATE card_payments SET status='expired', updated_at=? WHERE id=? AND status='pending'`).bind(now, id).run();
  }
  return getRow(db, id);
}

/**
 * A bank disputed or refunded the payment: take the credit back out of the wallet, as much as is still there (cash already spent or withdrawn cannot be pulled back,
 * so the shortfall is reported and the admin decides what to do with the account). Can be repeated for the remainder.
 */
export async function reverseCard(db: D1Database, id: string, note: string): Promise<{ ok: true; reversedUgx: number; shortfallUgx: number } | { error: 'missing' | 'not_credited' | 'nothing_left' }> {
  const p = await getRow(db, id); if (!p) return { error: 'missing' }; if (!p.credited_at) return { error: 'not_credited' };
  const remaining = p.credit_ugx - p.reversed_ugx; if (remaining <= 0) return { error: 'nothing_left' };
  const amount = Math.min(await moneyBalance(db, p.user_id), remaining);
  if (amount > 0) {
    const r = await applyLedger(db, { userId: p.user_id, type: 'reversal', amount: -amount, reference: `cardrev:${id}:${p.reversed_ugx}`, description: `Card payment reversed: ${note.slice(0, 80)}` });
    if (r === 'applied') await db.prepare(`UPDATE card_payments SET reversed_ugx=reversed_ugx+?1, reversed_at=?2, reversal_note=?3, updated_at=?2 WHERE id=?4`).bind(amount, iso(), note.slice(0, 200), id).run();
    else if (r === 'insufficient') return { ok: true, reversedUgx: 0, shortfallUgx: remaining };
  } else await db.prepare(`UPDATE card_payments SET reversal_note=?, updated_at=? WHERE id=?`).bind(note.slice(0, 200), iso(), id).run();
  const after = await getRow(db, id);
  return { ok: true, reversedUgx: amount > 0 ? amount : 0, shortfallUgx: Math.max(0, p.credit_ugx - (after?.reversed_ugx ?? p.reversed_ugx)) };
}

export async function cancelCard(db: D1Database, userId: string, id: string): Promise<boolean> {
  return !!(await db.prepare(`UPDATE card_payments SET status='cancelled', failure_reason='cancelled by member', updated_at=? WHERE id=? AND user_id=? AND status='pending'`).bind(iso(), id, userId).run()).meta.changes;
}

/** A webhook only tells us to look: the outcome always comes from refreshCard. Returns null when the reference is not a card payment. */
export async function processCardWebhook(env: PaymentEnv, reference: string, eventId: string): Promise<{ status: number; body: object } | null> {
  const p = await env.DB.prepare(`SELECT id, check_count FROM card_payments WHERE reference=?`).bind(reference).first<{ id: string; check_count: number }>();
  if (!p) return null;
  const after = await refreshCard(env, p.id);
  if (!after || after.check_count <= p.check_count) { await env.DB.prepare(`UPDATE payment_webhook_events SET outcome='error' WHERE id=?`).bind(eventId).run(); return { status: 500, body: { error: 'verification unavailable' } }; }
  await env.DB.prepare(`UPDATE payment_webhook_events SET outcome='processed' WHERE id=?`).bind(eventId).run();
  return { status: 200, body: { received: true } };
}

export async function reconcileCards(env: PaymentEnv, limit = 2): Promise<number> {
  const t20 = iso(Date.now() - 20_000), t30 = iso(Date.now() - 30_000), t300 = iso(Date.now() - 300_000), day = iso(Date.now() - 24 * 3600_000);
  const { results } = await env.DB.prepare(
    `SELECT id FROM card_payments WHERE credited_at IS NULL AND needs_review=0 AND checkout_url IS NOT NULL AND (
       (status='pending' AND created_at<?1 AND (last_checked_at IS NULL OR last_checked_at<?2))
    OR (status='expired' AND expires_at>?4 AND check_count<60 AND (last_checked_at IS NULL OR last_checked_at<?3))) ORDER BY COALESCE(last_checked_at,'') ASC LIMIT ?5`,
  ).bind(t20, t30, t300, day, limit).all<{ id: string }>();
  for (const r of results) await refreshCard(env, r.id);
  return results.length;
}

/**
 * How much of the wallet came from cards and has not been spent yet. Card money can be spent here but not withdrawn: spending uses it up first.
 * (Approximate on purpose: every 'spend' since the first card credit counts, which can only make the lock smaller after heavy spending.)
 */
export async function cardLockedUgx(db: D1Database, userId: string): Promise<number> {
  if ((await getSetting<boolean>(db, 'card_lock_withdrawals', true)) === false) return 0;
  const c = await db.prepare(`SELECT COALESCE(SUM(credit_ugx),0) total, MIN(credited_at) first FROM card_payments WHERE user_id=? AND credited_at IS NOT NULL`).bind(userId).first<{ total: number; first: string | null }>();
  if (!c?.total || !c.first) return 0;
  const s = await db.prepare(`SELECT COALESCE(-SUM(amount),0) spent FROM coin_transactions WHERE user_id=? AND type='spend' AND amount<0 AND created_at>=?`).bind(userId, c.first).first<{ spent: number }>();
  return Math.max(0, c.total - (s?.spent ?? 0));
}

export async function cardStats(db: D1Database) {
  const since = iso(Date.now() - 30 * 86400_000);
  const [by, money, review] = await Promise.all([
    db.prepare(`SELECT status, COUNT(*) n FROM card_payments GROUP BY status`).all<{ status: string; n: number }>(),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN credited_at IS NOT NULL THEN usd_cents END),0) usd, COALESCE(SUM(CASE WHEN credited_at IS NOT NULL THEN credit_ugx END),0) ugx, COALESCE(SUM(CASE WHEN credited_at>=? THEN usd_cents END),0) usd30 FROM card_payments`).bind(since).first<{ usd: number; ugx: number; usd30: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM card_payments WHERE needs_review=1 AND credited_at IS NULL`).first<{ n: number }>(),
  ]);
  return { byStatus: Object.fromEntries(by.results.map((r) => [r.status, r.n])), collectedUsd: (money?.usd ?? 0) / 100, creditedUgx: money?.ugx ?? 0, collectedUsd30: (money?.usd30 ?? 0) / 100, needsReview: review?.n ?? 0 };
}
export async function adminCardList(db: D1Database, o: { status?: string; page: number }) {
  const args: unknown[] = []; let where = '1=1';
  if (o.status && ['pending', 'successful', 'failed', 'expired', 'cancelled', 'review'].includes(o.status)) { if (o.status === 'review') where = 'c.needs_review=1'; else { args.push(o.status); where = 'c.status=?1'; } }
  const { results } = await db.prepare(`SELECT c.*, u.username owner FROM card_payments c JOIN users u ON u.id=c.user_id WHERE ${where} ORDER BY c.created_at DESC LIMIT 31 OFFSET ${(Math.max(1, o.page) - 1) * 30}`).bind(...args).all<CardRow & { owner: string }>();
  return { items: results.slice(0, 30).map((r) => ({ ...cardView(r), owner: r.owner, reference: r.reference, needsReview: !!r.needs_review, reviewNote: r.review_note, reversedUgx: r.reversed_ugx, providerReply: r.provider_reply, failureReason: r.failure_reason, providerStatus: r.provider_status, checks: r.check_count })), hasMore: results.length > 30 };
}
