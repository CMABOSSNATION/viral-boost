/**
 * Business documents: stamps, invoices, quotations, certificates, one verification system for all of them.
 * Money is the existing wallet (lib/money.ts) and the free trial and prices are admin settings. Totals come from the receipts maths (compute), never from a browser.
 * A document is charged only AFTER it has been saved, and the charge is undone if saving the charge fails: a failed generation never costs anything.
 */
import { randomCode, randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { getSetting } from '../lib/settings';
import { applyMoney, moneyBalance } from '../lib/money';
import { compute, EXP, GUEST_RECEIPT_USER, verifyReceipt } from '../receipts/service';
import { certificateSchema, invoiceSchema, quotationSchema, stampSchema, type BulkCertificateInput, type CertificateInput, type InvoiceInput, type QuotationInput, type StampInput } from './schema';

export type Kind = 'invoice' | 'quotation' | 'certificate';
export const KINDS: Kind[] = ['invoice', 'quotation', 'certificate'];
export const PRICE_KEYS: Record<Kind, string> = { invoice: 'doc_price_invoice_ugx', quotation: 'doc_price_quotation_ugx', certificate: 'doc_price_certificate_ugx' };
export const TRIAL_KEY = 'doc_free_trial';          // free documents per person for EACH of invoice, quotation, certificate
export const STAMP_PRICE_KEY = 'doc_price_stamp_ugx';  // unlocking the download of one stamp design
export const DISABLED_KEY = 'doc_disabled_templates';
export const MAX_STAMPS = 20;

/** Built-in templates. The drawings live in the web app; an admin can switch any of them off (setting doc_disabled_templates). */
export const TEMPLATES: { id: string; label: string; group: 'stamp' | 'certificate' | 'document' }[] = [
  { id: 'stamp-general', label: 'General business', group: 'stamp' }, { id: 'stamp-retail', label: 'Shops and retail', group: 'stamp' }, { id: 'stamp-school', label: 'Schools and training', group: 'stamp' },
  { id: 'stamp-clinic', label: 'Clinics and pharmacies', group: 'stamp' }, { id: 'stamp-ngo', label: 'NGOs and community groups', group: 'stamp' }, { id: 'stamp-consulting', label: 'Consulting and legal', group: 'stamp' },
  { id: 'stamp-transport', label: 'Transport and logistics', group: 'stamp' }, { id: 'stamp-events', label: 'Hotels and events', group: 'stamp' },
  { id: 'cert-classic', label: 'Classic gold border', group: 'certificate' }, { id: 'cert-modern', label: 'Modern colour band', group: 'certificate' }, { id: 'cert-elegant', label: 'Elegant double frame', group: 'certificate' }, { id: 'cert-bold', label: 'Bold corners', group: 'certificate' },
  { id: 'doc-classic', label: 'Classic', group: 'document' }, { id: 'doc-modern', label: 'Modern', group: 'document' }, { id: 'doc-minimal', label: 'Minimal', group: 'document' },
];
export async function disabledTemplates(db: D1Database): Promise<string[]> { const v = await getSetting<unknown>(db, DISABLED_KEY, []); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; }
export async function templateAllowed(db: D1Database, id: string): Promise<boolean> { return TEMPLATES.some((t) => t.id === id) && !(await disabledTemplates(db)).includes(id); }

const iso = () => new Date().toISOString();
const j = (s: string | null) => { try { return JSON.parse(s ?? 'null'); } catch { return null; } };
const EAT_MS = 3 * 3600_000;
/** Today in Uganda (YYYY-MM-DD): validity and expiry dates are calendar days there. */
export const todayEat = (now = Date.now()) => new Date(now + EAT_MS).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);

// ───────────────────────── prices, free trial and what a person would pay ─────────────────────────
export async function docPrice(db: D1Database, kind: Kind): Promise<number> { const v = await getSetting<number>(db, PRICE_KEYS[kind], 0); return Number.isInteger(v) && v >= 0 ? v : 0; }
export async function docTrial(db: D1Database): Promise<number> { const v = await getSetting<number>(db, TRIAL_KEY, 3); return Number.isInteger(v) && v >= 0 ? Math.min(v, 1000) : 0; }
export async function stampPrice(db: D1Database): Promise<number> { const v = await getSetting<number>(db, STAMP_PRICE_KEY, 0); return Number.isInteger(v) && v >= 0 ? v : 0; }
export async function docPrices(db: D1Database) { const [invoice, quotation, certificate] = await Promise.all(KINDS.map((k) => docPrice(db, k))); return { invoice, quotation, certificate, stamp: await stampPrice(db) }; }

export interface DocBilling { admin: boolean; trialTotal: number; trialUsed: Record<Kind, number>; trialLeft: Record<Kind, number>; balance: number; prices: Record<Kind | 'stamp', number> }
export async function docBilling(db: D1Database, userId: string, admin: boolean): Promise<DocBilling> {
  const [trialTotal, rows, balance, prices] = await Promise.all([docTrial(db), db.prepare(`SELECT kind, used FROM doc_trial WHERE user_id=?`).bind(userId).all<{ kind: Kind; used: number }>(), moneyBalance(db, userId), docPrices(db)]);
  const trialUsed = { invoice: 0, quotation: 0, certificate: 0 } as Record<Kind, number>; for (const r of rows.results) if (r.kind in trialUsed) trialUsed[r.kind] = r.used;
  const trialLeft = Object.fromEntries(KINDS.map((k) => [k, Math.max(0, trialTotal - trialUsed[k])])) as Record<Kind, number>;
  return { admin, trialTotal, trialUsed, trialLeft, balance, prices };
}
/** One free generation of this kind, taken only if some are left. Atomic: two taps at once cannot take more than the trial allows. */
async function claimTrial(db: D1Database, userId: string, kind: Kind, trial: number): Promise<boolean> {
  if (trial <= 0) return false;
  await db.prepare(`INSERT OR IGNORE INTO doc_trial (user_id,kind,used) VALUES (?,?,0)`).bind(userId, kind).run();
  const r = await db.prepare(`UPDATE doc_trial SET used=used+1 WHERE user_id=? AND kind=? AND used<?`).bind(userId, kind, trial).run();
  return !!r.meta.changes;
}
const releaseTrial = (db: D1Database, userId: string, kind: Kind) => db.prepare(`UPDATE doc_trial SET used=MAX(0,used-1) WHERE user_id=? AND kind=?`).bind(userId, kind).run();

// ───────────────────────── views and verification state ─────────────────────────
export type Standing = 'valid' | 'revoked' | 'expired';
export const standing = (r: { status: string; valid_until: string | null }, today = todayEat()): Standing => (r.status === 'revoked' ? 'revoked' : r.valid_until && today > r.valid_until ? 'expired' : 'valid');

export function docView(r: any) {
  const data = j(r.data);
  return {
    id: r.id, kind: r.kind as Kind, number: r.number, code: r.code, currency: r.currency, exp: EXP[r.currency] ?? 0, party: r.party, data,
    subtotal: r.subtotal, discount: r.discount, tax: r.tax, total: r.total, paid: r.paid, balance: Math.max(0, r.total - r.paid), workflow: r.workflow,
    status: r.status, standing: standing(r), revokedReason: r.revoked_reason, revokedAt: r.revoked_at, validUntil: r.valid_until, sourceId: r.source_id,
    feeUgx: r.fee_ugx, fingerprint: String(r.hash).slice(0, 12).toUpperCase(), issuedAt: r.issued_at, updatedAt: r.updated_at,
  };
}
export type DocView = ReturnType<typeof docView>;

/** The hash covers what is printed and never changes (not the payment or revoked state), so it can be recomputed and compared at any time. */
const hashRow = (r: { id: string; kind: string; number: string; code: string; issued_at: string; currency: string; party: string; subtotal: number; discount: number; tax: number; total: number; valid_until: string | null; data: string }) =>
  sha256Hex(JSON.stringify([r.id, r.kind, r.number, r.code, r.issued_at, r.currency, r.party, r.subtotal, r.discount, r.tax, r.total, r.valid_until, r.data]));

// ───────────────────────── building a document from validated input ─────────────────────────
export interface Spec { kind: Kind; prefix: string; currency: string; party: string; data: Record<string, unknown>; subtotal: number; discount: number; tax: number; total: number; paid: number; workflow: string; validUntil: string | null; sourceId?: string | null }

function saleData(i: InvoiceInput | QuotationInput, lines: ReturnType<typeof compute>['lines']) {
  return {
    business: i.business, stamp: i.stamp ?? null, customer: i.customer,
    lines: lines.map((l, n) => ({ ...l, detail: i.items[n]?.detail ?? null })),
    meta: { taxRate: i.taxRate, taxMode: i.taxMode, discount: i.discount, template: i.template, reference: i.reference ?? null, paymentInstructions: i.paymentInstructions ?? null, terms: i.terms ?? null, note: i.note ?? null },
  };
}
export function buildInvoice(i: InvoiceInput): Spec {
  const c = compute({ items: i.items, discount: i.discount, taxRate: i.taxRate, taxMode: i.taxMode, paid: 0 });
  const paid = Math.min(i.paid ?? 0, c.total);
  const data = saleData(i, c.lines); (data.meta as any).dueDate = i.dueDate ?? null;
  return { kind: 'invoice', prefix: i.prefix, currency: i.currency, party: i.customer.name, data, subtotal: c.subtotal, discount: c.discount, tax: c.tax, total: c.total, paid, workflow: invoiceWorkflow(c.total, paid), validUntil: null };
}
export function buildQuotation(i: QuotationInput, today = todayEat()): Spec {
  const c = compute({ items: i.items, discount: i.discount, taxRate: i.taxRate, taxMode: i.taxMode, paid: 0 });
  const validUntil = addDays(today, i.validDays);
  const data = saleData(i, c.lines); (data.meta as any).validDays = i.validDays;
  return { kind: 'quotation', prefix: i.prefix, currency: i.currency, party: i.customer.name, data, subtotal: c.subtotal, discount: c.discount, tax: c.tax, total: c.total, paid: 0, workflow: 'open', validUntil };
}
export function buildCertificate(i: Omit<CertificateInput, 'recipient'> & { recipient: string }, today = todayEat()): Spec {
  const data = { business: i.business, stamp: i.stamp ?? null, certType: i.certType, title: i.title ?? null, recipient: i.recipient, description: i.description ?? null, issueDate: i.issueDate ?? today, expiresOn: i.expiresOn ?? null, signatories: i.signatories, template: i.template };
  return { kind: 'certificate', prefix: i.prefix, currency: 'UGX', party: i.recipient, data, subtotal: 0, discount: 0, tax: 0, total: 0, paid: 0, workflow: '', validUntil: i.expiresOn ?? null };
}
export const invoiceWorkflow = (total: number, paid: number) => (paid >= total ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid');

// ───────────────────────── issuing: number, code, charge ─────────────────────────
export type BillingKind = 'admin' | 'trial' | 'free' | 'wallet' | 'momo';
export type IssueResult = { doc: DocView; billing: { kind: BillingKind; feeUgx: number } } | { error: 'insufficient'; needed: number; balance: number };

export async function issueDocument(db: D1Database, userId: string, spec: Spec, opts: { admin?: boolean; prepaid?: { amountUgx: number } } = {}): Promise<IssueResult> {
  const id = crypto.randomUUID(); const now = iso();
  let kind: BillingKind; let fee = 0;
  if (opts.prepaid) { kind = 'momo'; fee = opts.prepaid.amountUgx; }                   // already paid by mobile money and verified: no trial, no wallet
  else if (opts.admin) kind = 'admin';
  else if (await claimTrial(db, userId, spec.kind, await docTrial(db))) kind = 'trial';
  else {
    const price = await docPrice(db, spec.kind);
    if (price === 0) kind = 'free';
    else { const balance = await moneyBalance(db, userId); if (balance < price) return { error: 'insufficient', needed: price, balance }; kind = 'wallet'; fee = price; }
  }
  let saved: any = null; let n = 0;
  try {
    n = (await db.prepare(`INSERT INTO doc_counters (user_id,kind,last) VALUES (?1,?2,1) ON CONFLICT(user_id,kind) DO UPDATE SET last=last+1 RETURNING last`).bind(userId, spec.kind).first<{ last: number }>())!.last;
    const number = `${spec.prefix}${String(n).padStart(5, '0')}`; const data = JSON.stringify(spec.data);
    for (let tries = 0; ; tries++) {
      const code = randomCode(12);
      const row = { id, kind: spec.kind, number, code, issued_at: now, currency: spec.currency, party: spec.party, subtotal: spec.subtotal, discount: spec.discount, tax: spec.tax, total: spec.total, valid_until: spec.validUntil, data };
      const hash = await hashRow(row);
      try {
        await db.prepare(`INSERT INTO documents (id,user_id,kind,number,code,currency,party,data,subtotal,discount,tax,total,paid,workflow,status,valid_until,source_id,fee_ugx,waived,hash,issued_at,updated_at)
                          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,'valid',?15,?16,?17,?18,?19,?20,?20)`)
          .bind(id, userId, spec.kind, number, code, spec.currency, spec.party, data, spec.subtotal, spec.discount, spec.tax, spec.total, spec.paid, spec.workflow, spec.validUntil, spec.sourceId ?? null, fee, kind === 'wallet' || kind === 'momo' ? null : kind, hash, now).run();
        saved = { ...row, hash, user_id: userId, paid: spec.paid, workflow: spec.workflow, status: 'valid', revoked_reason: null, revoked_at: null, source_id: spec.sourceId ?? null, fee_ugx: fee, updated_at: now };
        break;
      } catch (e) { if (tries >= 2 || !String((e as Error)?.message).includes('documents.code')) throw e; }
    }
  } catch (e) {
    if (kind === 'trial') await releaseTrial(db, userId, spec.kind);
    throw e;
  }
  if (kind === 'wallet') {
    const r = await applyMoney(db, { userId, amount: -fee, type: 'withdrawal', reference: `doc:${id}`, description: `${spec.kind[0].toUpperCase()}${spec.kind.slice(1)} ${saved.number}` });
    if (r === 'insufficient') {                                   // the balance changed between the check and the charge: undo the document, nothing is taken
      await db.prepare(`DELETE FROM documents WHERE id=?`).bind(id).run();
      await db.prepare(`UPDATE doc_counters SET last=last-1 WHERE user_id=? AND kind=? AND last=?`).bind(userId, spec.kind, n).run();
      return { error: 'insufficient', needed: fee, balance: await moneyBalance(db, userId) };
    }
  }
  return { doc: docView(saved), billing: { kind, feeUgx: fee } };
}

export interface BulkOutcome { created: { id: string; number: string; code: string; recipient: string }[]; failed: { recipient: string; reason: string }[]; stopped: 'insufficient' | null; chargedUgx: number; needed?: number; balance?: number }
/** Many certificates from one list. Each one is issued, and charged, on its own: if the money runs out the rest are left alone and reported. */
export async function issueCertificates(db: D1Database, userId: string, input: BulkCertificateInput, opts: { admin?: boolean } = {}, today = todayEat()): Promise<BulkOutcome> {
  const out: BulkOutcome = { created: [], failed: [], stopped: null, chargedUgx: 0 };
  const { rows, ...common } = input;
  for (const row of rows) {
    try {
      const r = await issueDocument(db, userId, buildCertificate({ ...common, recipient: row.recipient, description: row.description ?? common.description }, today), opts);
      if ('error' in r) { out.stopped = 'insufficient'; out.needed = r.needed; out.balance = r.balance; break; }
      out.created.push({ id: r.doc.id, number: r.doc.number, code: r.doc.code, recipient: row.recipient }); out.chargedUgx += r.billing.feeUgx;
    } catch (e) { console.error('bulk certificate failed', e); out.failed.push({ recipient: row.recipient, reason: 'Could not be created' }); }
  }
  return out;
}

// ───────────────────────── reading, listing, changing ─────────────────────────
export async function getDocument(db: D1Database, userId: string, id: string) {
  const r = await db.prepare(`SELECT * FROM documents WHERE id=? AND user_id=?`).bind(id, userId).first<any>();
  return r ? docView(r) : null;
}
export async function listDocuments(db: D1Database, userId: string, o: { kind?: string; q?: string; status?: string; page: number }) {
  const where = [`user_id=?1`]; const args: unknown[] = [userId];
  if (o.kind && (KINDS as string[]).includes(o.kind)) { args.push(o.kind); where.push(`kind=?${args.length}`); }
  if (o.q) { args.push(`%${o.q.replace(/[%_\\]/g, ' ')}%`); where.push(`(number LIKE ?${args.length} OR party LIKE ?${args.length})`); }
  if (o.status === 'valid' || o.status === 'revoked') { args.push(o.status); where.push(`status=?${args.length}`); }
  const { results } = await db.prepare(`SELECT * FROM documents WHERE ${where.join(' AND ')} ORDER BY issued_at DESC, rowid DESC LIMIT 21 OFFSET ${(Math.max(1, o.page) - 1) * 20}`).bind(...args).all<any>();
  return { items: results.slice(0, 20).map(docView), hasMore: results.length > 20 };
}
export async function documentChecks(db: D1Database, userId: string, id: string) {
  const own = await db.prepare(`SELECT id FROM documents WHERE id=? AND user_id=?`).bind(id, userId).first();
  if (!own) return null;
  const [{ results }, total] = await Promise.all([db.prepare(`SELECT result,integrity,created_at FROM doc_checks WHERE doc_id=? ORDER BY created_at DESC LIMIT 30`).bind(id).all<any>(), db.prepare(`SELECT COUNT(*) n FROM doc_checks WHERE doc_id=?`).bind(id).first<{ n: number }>()]);
  return { total: total?.n ?? 0, recent: results.map((r) => ({ result: r.result, integrity: r.integrity, at: r.created_at })) };
}

/** Invoices only. `paid` is the total received so far (never above the invoice total). */
export async function setInvoicePayment(db: D1Database, userId: string, id: string, change: { paid?: number; cancel?: boolean }): Promise<'ok' | 'missing' | 'not_allowed'> {
  const r = await db.prepare(`SELECT total,workflow,status FROM documents WHERE id=? AND user_id=? AND kind='invoice'`).bind(id, userId).first<{ total: number; workflow: string; status: string }>();
  if (!r) return 'missing';
  if (r.status !== 'valid' || r.workflow === 'cancelled') return 'not_allowed';
  if (change.cancel) { const u = await db.prepare(`UPDATE documents SET workflow='cancelled', updated_at=? WHERE id=? AND user_id=? AND workflow IN ('unpaid','part_paid')`).bind(iso(), id, userId).run(); return u.meta.changes ? 'ok' : 'not_allowed'; }
  if (change.paid === undefined) return 'not_allowed';
  const paid = Math.min(Math.max(0, Math.round(change.paid)), r.total);
  await db.prepare(`UPDATE documents SET paid=?, workflow=?, updated_at=? WHERE id=? AND user_id=?`).bind(paid, invoiceWorkflow(r.total, paid), iso(), id, userId).run();
  return 'ok';
}

/** Quotations only: the customer's answer. A converted quotation is final. */
export async function setQuotationAnswer(db: D1Database, userId: string, id: string, answer: 'open' | 'accepted' | 'declined'): Promise<'ok' | 'missing' | 'not_allowed' | 'expired'> {
  const r = await db.prepare(`SELECT workflow,status,valid_until FROM documents WHERE id=? AND user_id=? AND kind='quotation'`).bind(id, userId).first<{ workflow: string; status: string; valid_until: string | null }>();
  if (!r) return 'missing';
  if (r.status !== 'valid' || r.workflow === 'converted') return 'not_allowed';
  if (answer === 'accepted' && standing(r) === 'expired') return 'expired';
  await db.prepare(`UPDATE documents SET workflow=?, updated_at=? WHERE id=? AND user_id=? AND workflow<>'converted'`).bind(answer, iso(), id, userId).run();
  return 'ok';
}

/** Turns an ACCEPTED quotation into an invoice with the same business, customer, lines and terms. The quotation is claimed first, so two taps cannot make two invoices. */
export async function convertQuotation(db: D1Database, userId: string, id: string, o: { dueDate?: string | null; admin?: boolean }, today = todayEat()): Promise<IssueResult | { error: 'missing' | 'not_accepted' | 'revoked' }> {
  const q = await db.prepare(`SELECT * FROM documents WHERE id=? AND user_id=? AND kind='quotation'`).bind(id, userId).first<any>();
  if (!q) return { error: 'missing' };
  if (q.status === 'revoked') return { error: 'revoked' };
  const claim = await db.prepare(`UPDATE documents SET workflow='converted', updated_at=? WHERE id=? AND user_id=? AND workflow='accepted'`).bind(iso(), id, userId).run();
  if (!claim.meta.changes) return { error: 'not_accepted' };
  const undo = () => db.prepare(`UPDATE documents SET workflow='accepted', updated_at=? WHERE id=? AND user_id=? AND workflow='converted'`).bind(iso(), id, userId).run();
  try {
    const d = j(q.data); const meta = { ...d.meta, dueDate: o.dueDate ?? addDays(today, 14), reference: d.meta?.reference ?? q.number, validDays: undefined };
    const spec: Spec = { kind: 'invoice', prefix: 'INV-', currency: q.currency, party: q.party, data: { ...d, meta }, subtotal: q.subtotal, discount: q.discount, tax: q.tax, total: q.total, paid: 0, workflow: invoiceWorkflow(q.total, 0), validUntil: null, sourceId: id };
    const r = await issueDocument(db, userId, spec, { admin: o.admin });
    if ('error' in r) await undo();
    return r;
  } catch (e) { await undo(); throw e; }
}

/** Revoking keeps the record and its number and cannot be undone: records stay honest. The public check then says Revoked. */
export async function revokeDocument(db: D1Database, id: string, by: string, reason: string, ownerId?: string): Promise<boolean> {
  const r = ownerId
    ? await db.prepare(`UPDATE documents SET status='revoked', revoked_reason=?1, revoked_at=?2, revoked_by=?3, updated_at=?2 WHERE id=?4 AND user_id=?5 AND status='valid'`).bind(reason, iso(), by, id, ownerId).run()
    : await db.prepare(`UPDATE documents SET status='revoked', revoked_reason=?1, revoked_at=?2, revoked_by=?3, updated_at=?2 WHERE id=?4 AND status='valid'`).bind(reason, iso(), by, id).run();
  return !!r.meta.changes;
}

// ───────────────────────── stamps ─────────────────────────
export const stampView = (r: any, unlocked = false) => ({ id: r.id, name: r.name, config: j(r.config) as StampInput, unlocked, createdAt: r.created_at, updatedAt: r.updated_at });
/** A stamp is unlocked for download only while its design is exactly the one that was paid for. */
export async function listStamps(db: D1Database, userId: string) {
  const { results } = await db.prepare(`SELECT s.*, u.config_hash unlock_hash FROM doc_stamps s LEFT JOIN doc_stamp_unlocks u ON u.stamp_id=s.id WHERE s.user_id=? ORDER BY s.updated_at DESC LIMIT 50`).bind(userId).all<any>();
  return Promise.all(results.map(async (r) => stampView(r, !!r.unlock_hash && r.unlock_hash === (await sha256Hex(r.config)))));
}
/** Pay once to download this exact stamp design (PNG, PDF, or use on Receipts). Admins and a price of 0 are free. Charged only after the unlock is saved. */
export async function unlockStamp(db: D1Database, userId: string, stampId: string, admin: boolean): Promise<{ ok: true; feeUgx: number } | { error: 'missing' } | { error: 'insufficient'; needed: number; balance: number }> {
  const st = await db.prepare(`SELECT id,config FROM doc_stamps WHERE id=? AND user_id=?`).bind(stampId, userId).first<{ id: string; config: string }>();
  if (!st) return { error: 'missing' };
  const hash = await sha256Hex(st.config);
  const have = await db.prepare(`SELECT config_hash FROM doc_stamp_unlocks WHERE stamp_id=?`).bind(stampId).first<{ config_hash: string }>();
  if (have?.config_hash === hash) return { ok: true, feeUgx: 0 };
  const price = admin ? 0 : await stampPrice(db); const waived = admin ? 'admin' : price === 0 ? 'free' : null;
  if (price > 0) { const balance = await moneyBalance(db, userId); if (balance < price) return { error: 'insufficient', needed: price, balance }; }
  await db.prepare(`INSERT INTO doc_stamp_unlocks (stamp_id,user_id,config_hash,fee_ugx,waived,created_at) VALUES (?1,?2,?3,?4,?5,?6) ON CONFLICT(stamp_id) DO UPDATE SET config_hash=?3, fee_ugx=?4, waived=?5, created_at=?6`).bind(stampId, userId, hash, price, waived, iso()).run();
  if (price > 0) {
    const r = await applyMoney(db, { userId, amount: -price, type: 'withdrawal', reference: `stamp:${stampId}:${hash.slice(0, 8)}`, description: 'Stamp download' });
    if (r === 'insufficient') { await db.prepare(`DELETE FROM doc_stamp_unlocks WHERE stamp_id=?`).bind(stampId).run(); return { error: 'insufficient', needed: price, balance: await moneyBalance(db, userId) }; }
  }
  return { ok: true, feeUgx: price };
}
export async function saveStamp(db: D1Database, userId: string, name: string, config: StampInput, id?: string): Promise<{ stamp: ReturnType<typeof stampView> } | { error: 'limit' | 'missing' }> {
  const now = iso();
  if (id) { const r = await db.prepare(`UPDATE doc_stamps SET name=?1, config=?2, updated_at=?3 WHERE id=?4 AND user_id=?5`).bind(name, JSON.stringify(config), now, id, userId).run(); if (!r.meta.changes) return { error: 'missing' };
    const u = await db.prepare(`SELECT config_hash FROM doc_stamp_unlocks WHERE stamp_id=?`).bind(id).first<{ config_hash: string }>();
    return { stamp: stampView({ id, name, config: JSON.stringify(config), created_at: now, updated_at: now }, !!u && u.config_hash === (await sha256Hex(JSON.stringify(config)))) }; }
  const have = await db.prepare(`SELECT COUNT(*) n FROM doc_stamps WHERE user_id=?`).bind(userId).first<{ n: number }>();
  if ((have?.n ?? 0) >= MAX_STAMPS) return { error: 'limit' };
  const nid = crypto.randomUUID();
  await db.prepare(`INSERT INTO doc_stamps (id,user_id,name,config,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?5)`).bind(nid, userId, name, JSON.stringify(config), now).run();
  return { stamp: stampView({ id: nid, name, config: JSON.stringify(config), created_at: now, updated_at: now }) };
}
export async function deleteStamp(db: D1Database, userId: string, id: string): Promise<boolean> { return !!(await db.prepare(`DELETE FROM doc_stamps WHERE id=? AND user_id=?`).bind(id, userId).run()).meta.changes; }

// ───────────────────────── public verification ─────────────────────────
const KIND_LABEL: Record<Kind, string> = { invoice: 'Invoice', quotation: 'Quotation', certificate: 'Certificate' };
/**
 * What anyone holding a code may see. It confirms that this exact record was issued on VIRAL BOOST and whether it is still in force.
 * It does NOT prove that what the issuer wrote is true, and it says nothing about documents made anywhere else.
 * `fingerprint` is optional: the person types the one printed on their copy and we say whether it matches the record.
 */
export async function verifyDocument(db: D1Database, code: string, o: { fingerprint?: string; ipHash?: string } = {}) {
  if (!/^[A-Z2-9]{12}$/.test(code)) return null;
  const r = await db.prepare(`SELECT * FROM documents WHERE code=?`).bind(code).first<any>();
  if (!r) return null;
  const st = standing(r);
  const intact = (await hashRow(r)) === r.hash;                       // the stored record still matches the hash taken when it was issued
  const fp = String(r.hash).slice(0, 12).toUpperCase();
  const typed = (o.fingerprint ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  try { await db.prepare(`INSERT INTO doc_checks (id,doc_id,result,integrity,ip_hash,created_at) VALUES (?,?,?,?,?,?)`).bind(crypto.randomUUID(), r.id, st, intact ? 'intact' : 'altered', o.ipHash ?? null, iso()).run(); } catch (e) { console.error('check log failed', e); }
  const d = j(r.data) ?? {}; const b = d.business ?? {};
  return {
    found: true as const, source: 'document' as const, kind: r.kind as Kind, kindLabel: KIND_LABEL[r.kind as Kind], status: st, integrity: intact ? ('intact' as const) : ('altered' as const),
    fingerprintMatch: typed ? typed === fp : null, number: r.number, issuedAt: r.issued_at, validUntil: r.valid_until, revokedAt: r.status === 'revoked' ? r.revoked_at : null,
    issuer: { name: b.name ?? '', address: b.address ?? null, phone: b.phone ?? null, signatory: b.signatory ?? null, signatoryTitle: b.signatoryTitle ?? null, signature: b.signature ?? null, stamp: d.stamp ?? null },
    recipient: r.kind === 'certificate' ? { name: r.party, certType: d.certType ?? null, title: d.title ?? null } : null,
    amount: r.kind === 'certificate' ? null : { currency: r.currency, exp: EXP[r.currency] ?? 0, total: r.total },
    fingerprint: fp,
  };
}
/** The one lookup behind /verify: a 12-character code is a document, a 10-character code is a receipt made with the Receipts tool. */
export async function verifyAny(db: D1Database, code: string, o: { fingerprint?: string; ipHash?: string } = {}) {
  const c = code.trim().toUpperCase();
  if (c.length === 12) return verifyDocument(db, c, o);
  if (c.length === 10) {
    const v = await verifyReceipt(db, c); if (!v) return null;
    return { found: true as const, source: 'receipt' as const, kind: 'receipt', kindLabel: 'Receipt', status: v.status === 'void' ? ('revoked' as const) : ('valid' as const), integrity: 'intact' as const, fingerprintMatch: null, number: v.number, issuedAt: v.issuedAt, validUntil: null, revokedAt: null,
      issuer: { name: v.businessName, address: v.businessAddress, phone: v.businessPhone, signatory: v.signatory, signatoryTitle: v.signatoryTitle, signature: v.signature, stamp: null, stampImage: v.stamp }, recipient: null, amount: { currency: v.currency, exp: v.exp, total: v.total }, fingerprint: v.fingerprint };
  }
  return null;
}

// ───────────────────────── administration ─────────────────────────
export async function adminStats(db: D1Database) {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString(); const day = new Date(Date.now() - 86400_000).toISOString();
  const [byKind, money, checks, stamps, series] = await Promise.all([
    db.prepare(`SELECT kind, COUNT(*) n, SUM(status='revoked') revoked FROM documents GROUP BY kind`).all<any>(),
    db.prepare(`SELECT COALESCE(SUM(fee_ugx),0) total, COALESCE(SUM(CASE WHEN issued_at>=? THEN fee_ugx END),0) last30, SUM(waived='trial') trial, SUM(waived='admin') admin FROM documents`).bind(since).first<any>(),
    db.prepare(`SELECT COUNT(*) total, SUM(created_at>=?) last24h, SUM(integrity='altered') altered FROM doc_checks`).bind(day).first<any>(),
    db.prepare(`SELECT (SELECT COUNT(*) FROM doc_stamps) n, (SELECT COUNT(DISTINCT user_id) FROM doc_stamps) owners, (SELECT COALESCE(SUM(fee_ugx),0) FROM doc_stamp_unlocks) fees`).first<any>(),
    db.prepare(`SELECT substr(issued_at,1,10) day, COUNT(*) n FROM documents WHERE issued_at>=? GROUP BY day ORDER BY day`).bind(since).all<any>(),
  ]);
  const kinds = Object.fromEntries(KINDS.map((k) => [k, { count: 0, revoked: 0 }])) as Record<Kind, { count: number; revoked: number }>;
  for (const r of byKind.results) if (r.kind in kinds) kinds[r.kind as Kind] = { count: r.n, revoked: r.revoked ?? 0 };
  return { kinds, feesUgx: (money?.total ?? 0) + (stamps?.fees ?? 0), feesLast30Ugx: money?.last30 ?? 0, freeTrialIssued: money?.trial ?? 0, adminIssued: money?.admin ?? 0, checks: { total: checks?.total ?? 0, last24h: checks?.last24h ?? 0, altered: checks?.altered ?? 0 }, stamps: { count: stamps?.n ?? 0, owners: stamps?.owners ?? 0, feesUgx: stamps?.fees ?? 0 }, series: series.results.map((r) => ({ day: r.day, count: r.n })) };
}
export async function adminList(db: D1Database, o: { kind?: string; status?: string; q?: string; page: number }) {
  const where = [`1=1`]; const args: unknown[] = [];
  if (o.kind && (KINDS as string[]).includes(o.kind)) { args.push(o.kind); where.push(`d.kind=?${args.length}`); }
  if (o.status === 'valid' || o.status === 'revoked') { args.push(o.status); where.push(`d.status=?${args.length}`); }
  if (o.q) { args.push(`%${o.q.replace(/[%_\\]/g, ' ')}%`); where.push(`(d.number LIKE ?${args.length} OR d.party LIKE ?${args.length} OR d.code LIKE ?${args.length} OR u.username LIKE ?${args.length} OR u.email LIKE ?${args.length})`); }
  const { results } = await db.prepare(`SELECT d.*, u.username owner, (SELECT COUNT(*) FROM doc_checks c WHERE c.doc_id=d.id) checks FROM documents d JOIN users u ON u.id=d.user_id WHERE ${where.join(' AND ')} ORDER BY d.issued_at DESC, d.rowid DESC LIMIT 31 OFFSET ${(Math.max(1, o.page) - 1) * 30}`).bind(...args).all<any>();
  return { items: results.slice(0, 30).map((r) => ({ ...docView(r), data: undefined, owner: r.owner, checks: r.checks })), hasMore: results.length > 30 };
}
export async function adminStamps(db: D1Database, page: number) {
  const { results } = await db.prepare(`SELECT s.id,s.name,s.config,s.created_at,u.username owner FROM doc_stamps s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 31 OFFSET ${(Math.max(1, page) - 1) * 30}`).all<any>();
  return { items: results.slice(0, 30).map((r) => ({ id: r.id, name: r.name, owner: r.owner, shape: j(r.config)?.shape ?? '', business: j(r.config)?.line1 ?? '', createdAt: r.created_at })), hasMore: results.length > 30 };
}
export async function adminDeleteStamp(db: D1Database, id: string): Promise<boolean> { return !!(await db.prepare(`DELETE FROM doc_stamps WHERE id=?`).bind(id).run()).meta.changes; }


// ───────────────────────── guests: pay by mobile money, no account ─────────────────────────
export type GuestDocKind = Kind | 'stamp';
const guestSchemas = { invoice: invoiceSchema, quotation: quotationSchema, certificate: certificateSchema, stamp: stampSchema } as const;
const iso3 = (ms: number) => new Date(ms).toISOString();

/** A guest orders one document (or the right to download one stamp design). The price is fixed here and the details are held until the payment is verified. */
export async function createGuestDocOrder(db: D1Database, kind: GuestDocKind, raw: unknown, ipHash: string): Promise<{ orderId: string; amountUgx: number; token: string } | { error: 'free' | 'invalid' }> {
  const parsed = guestSchemas[kind].safeParse(raw); if (!parsed.success) return { error: 'invalid' };
  const price = kind === 'stamp' ? await stampPrice(db) : await docPrice(db, kind);
  if (price <= 0) return { error: 'free' };
  const id = crypto.randomUUID(); const token = randomToken(32);
  await db.prepare(`INSERT INTO doc_orders (id,user_id,kind,input,amount_ugx,status,expires_at,created_at,guest_token_hash,ip_hash) VALUES (?,?,?,?,?, 'awaiting_payment', ?,?,?,?)`)
    .bind(id, GUEST_RECEIPT_USER, kind, JSON.stringify(parsed.data), price, iso3(Date.now() + 30 * 60_000), iso(), await sha256Hex(token), ipHash).run();
  return { orderId: id, amountUgx: price, token };
}

/** Does this secret belong to this guest order? */
export async function guestDocOrderOf(db: D1Database, orderId: string, token: string | null | undefined) {
  if (!token || token.length > 100) return null;
  const o = await db.prepare(`SELECT id, kind, status, amount_ugx, expires_at, guest_token_hash FROM doc_orders WHERE id=? AND user_id=?`).bind(orderId, GUEST_RECEIPT_USER).first<{ id: string; kind: GuestDocKind; status: string; amount_ugx: number; expires_at: string; guest_token_hash: string | null }>();
  if (!o?.guest_token_hash) return null;
  const enc = new TextEncoder();
  return timingSafeEqual(enc.encode(await sha256Hex(token)), enc.encode(o.guest_token_hash)) ? o : null;
}

/** Once the payment is verified, issue the document exactly once (or unlock the stamp). Safe to call again and again: a finished order just returns its result. */
export async function issueDocOrder(db: D1Database, orderId: string): Promise<{ status: string; document?: DocView; stampUnlocked?: boolean }> {
  const o = await db.prepare(`SELECT * FROM doc_orders WHERE id=?`).bind(orderId).first<any>();
  if (!o) return { status: 'missing' };
  if (o.status === 'issued') return o.kind === 'stamp' ? { status: 'issued', stampUnlocked: true } : { status: 'issued', document: (await getDocument(db, o.user_id, o.doc_id)) ?? undefined };
  if (o.status !== 'paid' && o.status !== 'issuing') return { status: o.status };
  const now = iso(); const stale = iso3(Date.now() - 120_000);
  const claim = await db.prepare(`UPDATE doc_orders SET status='issuing', claimed_at=?1 WHERE id=?2 AND (status='paid' OR (status='issuing' AND claimed_at<?3))`).bind(now, orderId, stale).run();
  if (!claim.meta.changes) return { status: 'issuing' };
  try {
    if (o.kind === 'stamp') { await db.prepare(`UPDATE doc_orders SET status='issued' WHERE id=?`).bind(orderId).run(); return { status: 'issued', stampUnlocked: true }; }
    const input = JSON.parse(o.input);
    const spec = o.kind === 'invoice' ? buildInvoice(invoiceSchema.parse(input)) : o.kind === 'quotation' ? buildQuotation(quotationSchema.parse(input)) : buildCertificate(certificateSchema.parse(input));
    const r = await issueDocument(db, o.user_id, spec, { prepaid: { amountUgx: o.amount_ugx } });
    if (!('doc' in r)) throw new Error('order could not be issued');
    await db.prepare(`UPDATE doc_orders SET status='issued', doc_id=? WHERE id=?`).bind(r.doc.id, orderId).run();
    return { status: 'issued', document: r.doc };
  } catch (e) {
    console.error('document order issue failed', orderId, e);
    await db.prepare(`UPDATE doc_orders SET status='paid' WHERE id=? AND status='issuing'`).bind(orderId).run();   // the next check or the cron tries again
    return { status: 'paid' };
  }
}
