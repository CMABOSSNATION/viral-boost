/** Input rules for stamps, invoices, quotations and certificates. Everything a browser sends is checked here; totals are never taken from the browser. */
import { z } from 'zod';
import { EXP } from '../receipts/service';

const t = (max: number) => z.string().trim().max(max);
const img = (max: number) => z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(max);
const money = z.number().int().min(0).max(1_000_000_000_000);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'Not a date');
const templateId = z.string().regex(/^[a-z0-9-]{1,30}$/);
const currency = z.enum(Object.keys(EXP) as [string, ...string[]]);

export const STAMP_SHAPES = ['round', 'oval', 'rect', 'square'] as const;
export const STAMP_FONTS = ['sans', 'serif', 'mono', 'condensed', 'rounded'] as const;
export const STAMP_BORDERS = ['single', 'double', 'dotted', 'thick'] as const;
export const CERT_TYPES = ['completion', 'participation', 'achievement', 'appreciation'] as const;

export const stampSchema = z.object({
  shape: z.enum(STAMP_SHAPES),
  line1: t(40).min(1),                                   // business name
  line2: t(40).default(''),                              // registration, place or motto
  center: z.array(t(24)).max(3).default([]),             // the middle lines, for example PAID or REG NO. 1234
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1e3a8a'),
  font: z.enum(STAMP_FONTS).default('sans'),
  border: z.enum(STAMP_BORDERS).default('double'),
  star: z.boolean().default(true),
  tilt: z.number().int().min(-20).max(20).default(0),
  logo: img(12_000).optional(),
  template: templateId.default('stamp-general'),
});
export type StampInput = z.infer<typeof stampSchema>;
export const savedStampSchema = z.object({ name: t(40).min(1), config: stampSchema });

const business = z.object({
  name: t(80).min(1), address: t(160).optional(), phone: t(30).optional(), email: t(80).optional(), taxId: t(40).optional(), website: t(80).optional(),
  logo: img(16_000).optional(), signature: img(12_000).optional(), signatory: t(60).optional(), signatoryTitle: t(60).optional(),
});
const party = z.object({ name: t(80).min(1), phone: t(30).optional(), email: t(80).optional(), address: t(160).optional(), taxId: t(40).optional() });
const item = z.object({ name: t(100).min(1), detail: t(160).optional(), qty: z.number().positive().max(1_000_000), unit: money });
const prefix = (d: string) => z.string().trim().regex(/^[A-Za-z0-9-]{0,8}$/).default(d);

const sale = z.object({
  business, stamp: stampSchema.optional(), customer: party, currency,
  items: z.array(item).min(1).max(60),
  discount: z.object({ type: z.enum(['percent', 'amount']), value: z.number().min(0).max(1_000_000_000_000) }).default({ type: 'amount', value: 0 }),
  taxRate: z.number().min(0).max(100).default(0),
  taxMode: z.enum(['none', 'exclusive', 'inclusive']).default('none'),
  template: templateId.default('doc-classic'),
  reference: t(60).optional(), paymentInstructions: t(500).optional(), terms: t(800).optional(), note: t(300).optional(),
});
export const invoiceSchema = sale.extend({ prefix: prefix('INV-'), dueDate: day.optional(), paid: money.optional() });
export const quotationSchema = sale.extend({ prefix: prefix('QUO-'), validDays: z.number().int().min(1).max(365).default(30) });
export type InvoiceInput = z.infer<typeof invoiceSchema>;
export type QuotationInput = z.infer<typeof quotationSchema>;

const certCommon = z.object({
  business, stamp: stampSchema.optional(), certType: z.enum(CERT_TYPES),
  title: t(80).optional(), description: t(400).optional(), issueDate: day.optional(), expiresOn: day.optional(),
  signatories: z.array(z.object({ name: t(60).min(1), title: t(60).optional() })).max(2).default([]),
  template: templateId.default('cert-classic'), prefix: prefix('CERT-'),
});
export const certificateSchema = certCommon.extend({ recipient: t(80).min(1) });
export const bulkCertificateSchema = certCommon.extend({ rows: z.array(z.object({ recipient: t(80).min(1), description: t(400).optional() })).min(1).max(100) });
export type CertificateInput = z.infer<typeof certificateSchema>;
export type BulkCertificateInput = z.infer<typeof bulkCertificateSchema>;
