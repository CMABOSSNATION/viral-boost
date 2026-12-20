/** Receipts: validation, exact integer arithmetic, numbering, the admin-set fee, voiding, verification and reports. */
import { z } from 'zod';
import { randomCode, randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { getSetting } from '../lib/settings';
import { applyMoney, moneyBalance } from '../lib/money';

/** Digits after the decimal point for each currency. Amounts are stored as whole numbers of the smallest unit. */
export const EXP: Record<string, number> = { UGX: 0, KES: 2, TZS: 0, RWF: 0, USD: 2, EUR: 2, GBP: 2, NGN: 2, GHS: 2, ZAR: 2, ETB: 2 };
export const METHODS = ['cash', 'mtn_momo', 'airtel_money', 'card', 'bank', 'cheque', 'other'] as const;
export const TEMPLATES = ['retail', 'restaurant', 'salon', 'services', 'rent', 'school', 'transport', 'custom'] as const;
export const PRICE_KEY = 'receipt_price_ugx';

const t = (max: number) => z.string().trim().max(max);
const img = (max: number) => z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(max);
const money = z.number().int().min(0).max(1_000_000_000_000);
export const inputSchema = z.object({
  business: z.object({
    name: t(80).min(1), address: t(160).optional(), phone: t(30).optional(), email: t(80).optional(), taxId: t(40).optional(),
    logo: img(16_000).optional(),                          // the three pictures together stay under the 64 KB request limit
    stamp: img(16_000).optional(), signature: img(12_000).optional(), signatory: t(60).optional(), signatoryTitle: t(60).optional(),
  }),
  customer: z.object({ name: t(80).optional(), phone: t(30).optional(), email: t(80).optional(), address: t(160).optional() }).default({}),
  currency: z.enum(Object.keys(EXP) as [string, ...string[]]),
  items: z.array(z.object({ name: t(100).min(1), qty: z.number().positive().max(1_000_000), unit: money })).min(1).max(60),
  discount: z.object({ type: z.enum(['percent', 'amount']), value: z.number().min(0).max(1_000_000_000_000) }).default({ type: 'amount', value: 0 }),
  taxRate: z.number().min(0).max(100).default(0),
  taxMode: z.enum(['none', 'exclusive', 'inclusive']).default('none'),
  paid: money.optional(),
  method: z.enum(METHODS).default('cash'),
  reference: t(60).optional(), note: t(300).optional(),
  template: z.enum(TEMPLATES).default('retail'),
  extra: z.array(z.object({ label: t(30).min(1), value: t(80) })).max(6).default([]),
  footer: t(200).optional(),
  prefix: z.string().trim().regex(/^[A-Za-z0-9-]{0,8}$/).default('RC-'),
});
export type ReceiptInput = z.infer<typeof inputSchema>;

export interface Totals { lines: { name: string; qty: number; unit: number; total: number }[]; subtotal: number; discount: number; tax: number; total: number; paid: number; changeDue: number; balance: number }
/** Every figure is computed here from the inputs; totals sent by a browser are never trusted. */
export function compute(i: Pick<ReceiptInput, 'items' | 'discount' | 'taxRate' | 'taxMode' | 'paid'>): Totals {
  const lines = i.items.map((it) => { const milli = Math.round(it.qty * 1000); return { name: it.name, qty: milli / 1000, unit: it.unit, total: Math.round((milli * it.unit) / 1000) }; });
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const discount = i.discount.type === 'percent' ? Math.round((subtotal * Math.min(100, i.discount.value)) / 100) : Math.min(Math.round(i.discount.value), subtotal);
  const net = subtotal - discount;
  let tax = 0, total = net;
  if (i.taxMode === 'exclusive') { tax = Math.round((net * i.taxRate) / 100); total = net + tax; }
  else if (i.taxMode === 'inclusive') tax = Math.round(net - net / (1 + i.taxRate / 100));
  const paid = i.paid ?? total;
  return { lines, subtotal, discount, tax, total, paid, changeDue: Math.max(0, paid - total), balance: Math.max(0, total - paid) };
}

const iso = () => new Date().toISOString();
const j = (s: string | null) => { try { return JSON.parse(s ?? 'null'); } catch { return null; } };

export const receiptView = (r: any) => ({
  id: r.id, number: r.number, code: r.code, currency: r.currency, exp: EXP[r.currency] ?? 0, business: j(r.business), customer: j(r.customer), items: j(r.items), meta: j(r.meta),
  subtotal: r.subtotal, discount: r.discount, tax: r.tax, total: r.total, paid: r.paid, changeDue: r.change_due, balance: r.balance, method: r.method, reference: r.reference, note: r.note,
  status: r.status, voidReason: r.void_reason, voidedAt: r.voided_at, feeUgx: r.fee_ugx, issuedAt: r.issued_at, fingerprint: String(r.hash).slice(0, 12).toUpperCase(),
});

export async function receiptPrice(db: D1Database): Promise<number> {
  const v = await getSetting<number>(db, PRICE_KEY, 0);
  return Number.isInteger(v) && v >= 0 ? v : 0;
}

export const TRIAL_KEY = 'receipt_free_trial';
export async function receiptTrial(db: D1Database): Promise<number> {
  const v = await getSetting<number>(db, TRIAL_KEY, 3);
  return Number.isInteger(v) && v >= 0 ? Math.min(v, 1000) : 0;
}

/** Takes one free trial receipt for this account, only if some are left. Atomic: two taps at once cannot take more than the trial allows. */
async function claimTrial(db: D1Database, userId: string, trial: number): Promise<boolean> {
  if (trial <= 0) return false;
  await db.prepare(`INSERT OR IGNORE INTO receipt_counters (user_id,last,trial_used) VALUES (?,0,0)`).bind(userId).run();
  const r = await db.prepare(`UPDATE receipt_counters SET trial_used=trial_used+1 WHERE user_id=? AND trial_used<?`).bind(userId, trial).run();
  return !!r.meta.changes;
}
const releaseTrial = (db: D1Database, userId: string) => db.prepare(`UPDATE receipt_counters SET trial_used=MAX(0,trial_used-1) WHERE user_id=?`).bind(userId).run();

export interface BillingStatus { admin: boolean; priceUgx: number; trialTotal: number; trialUsed: number; trialLeft: number; balance: number; paymentNeeded: boolean }
export async function billingStatus(db: D1Database, userId: string, admin: boolean): Promise<BillingStatus> {
  const [priceUgx, trialTotal, row, balance] = await Promise.all([receiptPrice(db), receiptTrial(db), db.prepare(`SELECT trial_used FROM receipt_counters WHERE user_id=?`).bind(userId).first<{ trial_used: number }>(), moneyBalance(db, userId)]);
  const trialUsed = row?.trial_used ?? 0; const trialLeft = Math.max(0, trialTotal - trialUsed);
  return { admin, priceUgx, trialTotal, trialUsed, trialLeft, balance, paymentNeeded: !admin && trialLeft === 0 && priceUgx > 0 };
}

export type BillingKind = 'admin' | 'trial' | 'free' | 'wallet' | 'momo';
export type CreateResult =
  | { receipt: ReturnType<typeof receiptView>; billing: { kind: BillingKind; feeUgx: number } }
  | { error: 'payment_required'; priceUgx: number; balance: number }
  | { error: 'insufficient'; needed: number; balance: number };
export interface CreateOpts { admin?: boolean; payWith?: 'wallet'; order?: { id: string; amountUgx: number } }

/**
 * Issue a receipt. How it is paid for, in order:
 *   a paid order (mobile money already verified) -> admin (free) -> free trial -> price 0 -> wallet if asked -> otherwise payment is required.
 * Money is taken once, and given back if the receipt cannot be saved.
 */
export async function createReceipt(db: D1Database, userId: string, input: ReceiptInput, opts: CreateOpts = {}): Promise<CreateResult> {
  const id = crypto.randomUUID(); const now = iso();
  let kind: BillingKind; let fee = 0;
  if (opts.order) { kind = 'momo'; fee = opts.order.amountUgx; }
  else if (opts.admin) kind = 'admin';
  else if (await claimTrial(db, userId, await receiptTrial(db))) kind = 'trial';
  else {
    const price = await receiptPrice(db);
    if (price === 0) kind = 'free';
    else if (opts.payWith === 'wallet') {
      const balance = await moneyBalance(db, userId);
      if (balance < price) return { error: 'insufficient', needed: price, balance };
      const r = await applyMoney(db, { userId, amount: -price, type: 'withdrawal', reference: `receipt:${id}`, description: 'Receipt issued' });
      if (r === 'insufficient') return { error: 'insufficient', needed: price, balance: await moneyBalance(db, userId) };
      kind = 'wallet'; fee = price;
    } else return { error: 'payment_required', priceUgx: price, balance: await moneyBalance(db, userId) };
  }
  try {
    const c = compute(input);
    const n = (await db.prepare(`INSERT INTO receipt_counters (user_id,last) VALUES (?1,1) ON CONFLICT(user_id) DO UPDATE SET last=last+1 RETURNING last`).bind(userId).first<{ last: number }>())!.last;
    const number = `${input.prefix}${String(n).padStart(5, '0')}`;
    const meta = { taxRate: input.taxRate, taxMode: input.taxMode, discount: input.discount, template: input.template, extra: input.extra, footer: input.footer ?? null };
    const hash = await sha256Hex(JSON.stringify([userId, number, now, input.currency, c.lines, c.discount, c.tax, c.total, c.paid]));
    const row = { id, user_id: userId, number, currency: input.currency, business: JSON.stringify(input.business), customer: JSON.stringify(input.customer), items: JSON.stringify(c.lines), meta: JSON.stringify(meta),
      subtotal: c.subtotal, discount: c.discount, tax: c.tax, total: c.total, paid: c.paid, change_due: c.changeDue, balance: c.balance, method: input.method, reference: input.reference ?? null, note: input.note ?? null, status: 'issued', void_reason: null, voided_at: null, fee_ugx: fee, hash, issued_at: now };
    const waived = kind === 'trial' || kind === 'admin' || kind === 'free' ? kind : null;
    for (let tries = 0; ; tries++) {
      const code = randomCode(10);
      try {
        await db.prepare(`INSERT INTO receipts (id,user_id,number,code,currency,business,customer,items,meta,subtotal,discount,tax,total,paid,change_due,balance,method,reference,note,status,fee_ugx,hash,issued_at,waived,order_id)
                          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,'issued',?20,?21,?22,?23,?24)`)
          .bind(id, userId, number, code, input.currency, row.business, row.customer, row.items, row.meta, c.subtotal, c.discount, c.tax, c.total, c.paid, c.changeDue, c.balance, input.method, row.reference, row.note, fee, hash, now, waived, opts.order?.id ?? null).run();
        return { receipt: receiptView({ ...row, code }), billing: { kind, feeUgx: fee } };
      } catch (e) { if (tries >= 2 || String((e as Error)?.message).includes('idx_receipts_order')) throw e; }
    }
  } catch (e) {
    if (kind === 'trial') await releaseTrial(db, userId);
    if (kind === 'wallet') await applyMoney(db, { userId, amount: fee, type: 'refund', reference: `receipt-refund:${id}`, description: 'Receipt could not be issued' });
    throw e;
  }
}

// ───────────── paying by mobile money: an order holds the receipt details until the payment is verified ─────────────
const ORDER_MINUTES = 30;
export async function createOrder(db: D1Database, userId: string, input: ReceiptInput): Promise<{ orderId: string; amountUgx: number } | { error: 'not_needed' }> {
  const b = await billingStatus(db, userId, false);
  if (!b.paymentNeeded) return { error: 'not_needed' };
  const id = crypto.randomUUID(); const now = iso();
  await db.prepare(`INSERT INTO receipt_orders (id,user_id,input,amount_ugx,status,expires_at,created_at) VALUES (?,?,?,?, 'awaiting_payment', ?,?)`)
    .bind(id, userId, JSON.stringify(input), b.priceUgx, iso2(Date.now() + ORDER_MINUTES * 60_000), now).run();
  return { orderId: id, amountUgx: b.priceUgx };
}
const iso2 = (ms: number) => new Date(ms).toISOString();

/** The hidden account that owns every guest receipt (see migration 0027). Nobody can sign in to it. */
export const GUEST_RECEIPT_USER = '00000000-0000-4000-8000-0000000000a1';

/** A person with no account orders one receipt. The price is fixed here; the details are held until the mobile money payment is verified. */
export async function createGuestOrder(db: D1Database, input: ReceiptInput, ipHash: string): Promise<{ orderId: string; amountUgx: number; token: string } | { error: 'free' }> {
  const price = await receiptPrice(db);
  if (price <= 0) return { error: 'free' };
  const id = crypto.randomUUID(); const token = randomToken(32); const now = iso();
  await db.prepare(`INSERT INTO receipt_orders (id,user_id,input,amount_ugx,status,expires_at,created_at,guest_token_hash,ip_hash) VALUES (?,?,?,?, 'awaiting_payment', ?,?,?,?)`)
    .bind(id, GUEST_RECEIPT_USER, JSON.stringify(input), price, iso2(Date.now() + ORDER_MINUTES * 60_000), now, await sha256Hex(token), ipHash).run();
  return { orderId: id, amountUgx: price, token };
}

/** Does this secret belong to this guest order? Only guest orders can be opened this way. */
export async function guestOrderOf(db: D1Database, orderId: string, token: string | null | undefined) {
  if (!token || token.length > 100) return null;
  const o = await db.prepare(`SELECT id, user_id, status, amount_ugx, guest_token_hash FROM receipt_orders WHERE id=? AND user_id=?`).bind(orderId, GUEST_RECEIPT_USER).first<{ id: string; user_id: string; status: string; amount_ugx: number; guest_token_hash: string | null }>();
  if (!o?.guest_token_hash) return null;
  return timingSafeEqual(new TextEncoder().encode(await sha256Hex(token)), new TextEncoder().encode(o.guest_token_hash)) ? o : null;
}

/** Once the payment is verified, issue the receipt exactly once. Safe to call again and again: a finished order just returns its receipt. */
export async function issueOrder(db: D1Database, orderId: string): Promise<{ status: string; receipt?: ReturnType<typeof receiptView> }> {
  const o = await db.prepare(`SELECT * FROM receipt_orders WHERE id=?`).bind(orderId).first<any>();
  if (!o) return { status: 'missing' };
  if (o.status === 'issued' || o.receipt_id) { const r = await getReceipt(db, o.user_id, o.receipt_id); return { status: 'issued', receipt: r ?? undefined }; }
  if (o.status !== 'paid' && o.status !== 'issuing') return { status: o.status };
  const now = iso(); const stale = iso2(Date.now() - 120_000);
  const claim = await db.prepare(`UPDATE receipt_orders SET status='issuing', claimed_at=?1 WHERE id=?2 AND (status='paid' OR (status='issuing' AND claimed_at<?3))`).bind(now, orderId, stale).run();
  if (!claim.meta.changes) return { status: 'issuing' };
  try {
    const input = inputSchema.parse(JSON.parse(o.input));
    const r = await createReceipt(db, o.user_id, input, { order: { id: orderId, amountUgx: o.amount_ugx } });
    if (!('receipt' in r)) throw new Error('order could not be issued');
    await db.prepare(`UPDATE receipt_orders SET status='issued', receipt_id=? WHERE id=?`).bind(r.receipt.id, orderId).run();
    return { status: 'issued', receipt: r.receipt };
  } catch (e) {
    console.error('receipt order issue failed', orderId, e);
    const done = await db.prepare(`SELECT id FROM receipts WHERE order_id=?`).bind(orderId).first<{ id: string }>();     // a retry after a crash finds the receipt it already made
    if (done) { await db.prepare(`UPDATE receipt_orders SET status='issued', receipt_id=? WHERE id=?`).bind(done.id, orderId).run(); return { status: 'issued', receipt: (await getReceipt(db, o.user_id, done.id)) ?? undefined }; }
    await db.prepare(`UPDATE receipt_orders SET status='paid' WHERE id=? AND status='issuing'`).bind(orderId).run();
    return { status: 'paid' };
  }
}
export async function orderStatus(db: D1Database, userId: string, orderId: string) {
  const o = await db.prepare(`SELECT user_id,status FROM receipt_orders WHERE id=?`).bind(orderId).first<{ user_id: string; status: string }>();
  if (!o || o.user_id !== userId) return null;
  return o.status === 'paid' || o.status === 'issuing' || o.status === 'issued' ? issueOrder(db, orderId) : { status: o.status };
}

export async function getReceipt(db: D1Database, userId: string, id: string) {
  const r = await db.prepare(`SELECT * FROM receipts WHERE id=? AND user_id=?`).bind(id, userId).first<any>();
  return r ? receiptView(r) : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const cleanDay = (s: unknown): string | null => (typeof s === 'string' && DAY.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);

export async function listReceipts(db: D1Database, userId: string, o: { q?: string; from?: string | null; to?: string | null; status?: string; page: number }) {
  const where = [`user_id=?1`]; const args: unknown[] = [userId];
  if (o.q) { args.push(`%${o.q.replace(/[%_\\]/g, ' ')}%`); where.push(`(number LIKE ?${args.length} OR customer LIKE ?${args.length})`); }
  if (o.from) { args.push(`${o.from}T00:00:00.000Z`); where.push(`issued_at >= ?${args.length}`); }
  if (o.to) { args.push(`${o.to}T23:59:59.999Z`); where.push(`issued_at <= ?${args.length}`); }
  if (o.status === 'issued' || o.status === 'void') { args.push(o.status); where.push(`status = ?${args.length}`); }
  const { results } = await db.prepare(`SELECT * FROM receipts WHERE ${where.join(' AND ')} ORDER BY issued_at DESC LIMIT 21 OFFSET ${(Math.max(1, o.page) - 1) * 20}`).bind(...args).all<any>();
  return { items: results.slice(0, 20).map(receiptView), hasMore: results.length > 20 };
}

/** Voiding keeps the receipt and its number, marks it void with a reason, and cannot be undone: records stay honest. */
export async function voidReceipt(db: D1Database, userId: string, id: string, reason: string): Promise<boolean> {
  const r = await db.prepare(`UPDATE receipts SET status='void', void_reason=?1, voided_at=?2 WHERE id=?3 AND user_id=?4 AND status='issued'`).bind(reason, iso(), id, userId).run();
  return !!r.meta.changes;
}

/** What anyone holding the code may see: that the receipt exists and its headline facts. Never the customer or the items. */
export async function verifyReceipt(db: D1Database, code: string) {
  if (!/^[A-Z2-9]{10}$/.test(code)) return null;
  const r = await db.prepare(`SELECT number,currency,business,total,status,issued_at,hash FROM receipts WHERE code=?`).bind(code).first<any>();
  if (!r) return null;
  const b = j(r.business) ?? {};
  // the stamp and signature are printed on every copy of the receipt, so showing them here lets a customer compare the paper with the record
  return { valid: true, number: r.number, businessName: b.name ?? '', businessAddress: b.address ?? null, businessPhone: b.phone ?? null, stamp: b.stamp ?? null, signature: b.signature ?? null, signatory: b.signatory ?? null, signatoryTitle: b.signatoryTitle ?? null, currency: r.currency, exp: EXP[r.currency] ?? 0, total: r.total, status: r.status, issuedAt: r.issued_at, fingerprint: String(r.hash).slice(0, 12).toUpperCase() };
}

const EAT_MS = 3 * 3600_000;
export async function report(db: D1Database, userId: string, from: string, to: string) {
  const { results } = await db.prepare(`SELECT currency,status,subtotal,discount,tax,total,method,items,issued_at FROM receipts WHERE user_id=?1 AND issued_at>=?2 AND issued_at<=?3 ORDER BY issued_at LIMIT 5000`)
    .bind(userId, `${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`).all<any>();
  const out: Record<string, { exp: number; count: number; voided: number; sales: number; tax: number; discounts: number; byMethod: Record<string, { count: number; total: number }>; byDay: Record<string, number>; topItems: { name: string; qty: number; total: number }[] }> = {};
  const items: Record<string, Map<string, { name: string; qty: number; total: number }>> = {};
  for (const r of results) {
    const o = (out[r.currency] ??= { exp: EXP[r.currency] ?? 0, count: 0, voided: 0, sales: 0, tax: 0, discounts: 0, byMethod: {}, byDay: {}, topItems: [] });
    if (r.status === 'void') { o.voided++; continue; }
    o.count++; o.sales += r.total; o.tax += r.tax; o.discounts += r.discount;
    (o.byMethod[r.method] ??= { count: 0, total: 0 }).count++; o.byMethod[r.method].total += r.total;
    const day = new Date(Date.parse(r.issued_at) + EAT_MS).toISOString().slice(0, 10); o.byDay[day] = (o.byDay[day] ?? 0) + r.total;
    const m = (items[r.currency] ??= new Map());
    for (const l of j(r.items) ?? []) { const k = String(l.name).toLowerCase(); const e = m.get(k) ?? { name: l.name, qty: 0, total: 0 }; e.qty += l.qty; e.total += l.total; m.set(k, e); }
  }
  for (const [cur, m] of Object.entries(items)) out[cur].topItems = [...m.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  return out;
}

export async function getProfile(db: D1Database, userId: string) { const r = await db.prepare(`SELECT data FROM receipt_profiles WHERE user_id=?`).bind(userId).first<{ data: string }>(); return r ? j(r.data) : null; }
export async function saveProfile(db: D1Database, userId: string, data: unknown) {
  await db.prepare(`INSERT INTO receipt_profiles (user_id,data,updated_at) VALUES (?1,?2,?3) ON CONFLICT(user_id) DO UPDATE SET data=?2, updated_at=?3`).bind(userId, JSON.stringify(data), iso()).run();
}
export const profileSchema = z.object({
  business: inputSchema.shape.business, currency: inputSchema.shape.currency, taxRate: inputSchema.shape.taxRate, taxMode: inputSchema.shape.taxMode,
  template: inputSchema.shape.template, prefix: inputSchema.shape.prefix, footer: inputSchema.shape.footer, method: inputSchema.shape.method,
});
