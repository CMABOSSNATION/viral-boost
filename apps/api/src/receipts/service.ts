/** Receipts: validation, exact integer arithmetic, numbering, the admin-set fee, voiding, verification and reports. */
import { z } from 'zod';
import { randomCode, sha256Hex } from '../lib/crypto';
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

export type CreateResult = { receipt: ReturnType<typeof receiptView> } | { error: 'insufficient'; needed: number; balance: number };

/** Save a receipt. The admin-set price is taken from the wallet first, exactly once, and given back if saving fails. */
export async function createReceipt(db: D1Database, userId: string, input: ReceiptInput): Promise<CreateResult> {
  const price = await receiptPrice(db); const id = crypto.randomUUID(); const now = iso();
  if (price > 0) {
    const balance = await moneyBalance(db, userId);
    if (balance < price) return { error: 'insufficient', needed: price, balance };
    const r = await applyMoney(db, { userId, amount: -price, type: 'withdrawal', reference: `receipt:${id}`, description: 'Saved receipt' });
    if (r === 'insufficient') return { error: 'insufficient', needed: price, balance: await moneyBalance(db, userId) };
  }
  try {
    const c = compute(input);
    const n = (await db.prepare(`INSERT INTO receipt_counters (user_id,last) VALUES (?1,1) ON CONFLICT(user_id) DO UPDATE SET last=last+1 RETURNING last`).bind(userId).first<{ last: number }>())!.last;
    const number = `${input.prefix}${String(n).padStart(5, '0')}`;
    const meta = { taxRate: input.taxRate, taxMode: input.taxMode, discount: input.discount, template: input.template, extra: input.extra, footer: input.footer ?? null };
    const hash = await sha256Hex(JSON.stringify([userId, number, now, input.currency, c.lines, c.discount, c.tax, c.total, c.paid]));
    const row = { id, user_id: userId, number, currency: input.currency, business: JSON.stringify(input.business), customer: JSON.stringify(input.customer), items: JSON.stringify(c.lines), meta: JSON.stringify(meta),
      subtotal: c.subtotal, discount: c.discount, tax: c.tax, total: c.total, paid: c.paid, change_due: c.changeDue, balance: c.balance, method: input.method, reference: input.reference ?? null, note: input.note ?? null, status: 'issued', void_reason: null, voided_at: null, fee_ugx: price, hash, issued_at: now };
    for (let tries = 0; ; tries++) {
      const code = randomCode(10);
      try {
        await db.prepare(`INSERT INTO receipts (id,user_id,number,code,currency,business,customer,items,meta,subtotal,discount,tax,total,paid,change_due,balance,method,reference,note,status,fee_ugx,hash,issued_at)
                          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,'issued',?20,?21,?22)`)
          .bind(id, userId, number, code, input.currency, row.business, row.customer, row.items, row.meta, c.subtotal, c.discount, c.tax, c.total, c.paid, c.changeDue, c.balance, input.method, row.reference, row.note, price, hash, now).run();
        return { receipt: receiptView({ ...row, code }) };
      } catch (e) { if (tries >= 2) throw e; }
    }
  } catch (e) {
    if (price > 0) await applyMoney(db, { userId, amount: price, type: 'refund', reference: `receipt-refund:${id}`, description: 'Receipt could not be saved' });
    throw e;
  }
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
