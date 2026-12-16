// Receipt maths and helpers. The server recomputes every saved receipt with the same rules (apps/api/src/receipts/service.ts), so numbers always match.

export const CURRENCIES: { code: string; exp: number; name: string }[] = [
  { code: 'UGX', exp: 0, name: 'Uganda shilling' }, { code: 'KES', exp: 2, name: 'Kenya shilling' }, { code: 'TZS', exp: 0, name: 'Tanzania shilling' }, { code: 'RWF', exp: 0, name: 'Rwanda franc' },
  { code: 'USD', exp: 2, name: 'US dollar' }, { code: 'EUR', exp: 2, name: 'Euro' }, { code: 'GBP', exp: 2, name: 'British pound' }, { code: 'NGN', exp: 2, name: 'Nigerian naira' },
  { code: 'GHS', exp: 2, name: 'Ghana cedi' }, { code: 'ZAR', exp: 2, name: 'South African rand' }, { code: 'ETB', exp: 2, name: 'Ethiopian birr' },
];
export const expOf = (c: string) => CURRENCIES.find((x) => x.code === c)?.exp ?? 0;
export const METHODS: [string, string][] = [['cash', 'Cash'], ['mtn_momo', 'MTN MoMo'], ['airtel_money', 'Airtel Money'], ['card', 'Card'], ['bank', 'Bank transfer'], ['cheque', 'Cheque'], ['other', 'Other']];
export const methodLabel = (m: string) => METHODS.find(([k]) => k === m)?.[1] ?? m;

export interface TemplateDef { id: string; label: string; hint: string; extra: string[]; itemLabel: string }
export const TEMPLATES: TemplateDef[] = [
  { id: 'retail', label: 'Shop / retail', hint: 'Goods sold over the counter', extra: ['Served by'], itemLabel: 'Item' },
  { id: 'restaurant', label: 'Restaurant / cafe', hint: 'Food and drink orders', extra: ['Table', 'Served by'], itemLabel: 'Dish or drink' },
  { id: 'salon', label: 'Salon / barber', hint: 'Beauty and grooming services', extra: ['Stylist'], itemLabel: 'Service' },
  { id: 'services', label: 'Services / freelance', hint: 'Work done for a client', extra: ['Job reference'], itemLabel: 'Service' },
  { id: 'rent', label: 'Rent', hint: 'Rent paid by a tenant', extra: ['Property / unit', 'Period covered'], itemLabel: 'Description' },
  { id: 'school', label: 'School fees', hint: 'Fees paid for a student', extra: ['Student', 'Class', 'Term'], itemLabel: 'Fee' },
  { id: 'transport', label: 'Transport', hint: 'Fares and deliveries', extra: ['Route', 'Vehicle'], itemLabel: 'Trip' },
  { id: 'custom', label: 'Blank', hint: 'Start from nothing', extra: [], itemLabel: 'Item' },
];
export const templateOf = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

export interface Line { name: string; qty: number; unit: number; total: number }
export interface Calc { lines: Line[]; subtotal: number; discount: number; tax: number; total: number; paid: number; changeDue: number; balance: number }
export interface CalcIn { items: { name: string; qty: number; unit: number }[]; discount: { type: 'percent' | 'amount'; value: number }; taxRate: number; taxMode: 'none' | 'exclusive' | 'inclusive'; paid?: number }
export function calc(i: CalcIn): Calc {
  const lines = i.items.map((it) => { const milli = Math.round(it.qty * 1000); return { name: it.name, qty: milli / 1000, unit: it.unit, total: Math.round((milli * it.unit) / 1000) }; });
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const discount = i.discount.type === 'percent' ? Math.round((subtotal * Math.min(100, i.discount.value)) / 100) : Math.min(Math.round(i.discount.value), subtotal);
  const net = subtotal - discount; let tax = 0, total = net;
  if (i.taxMode === 'exclusive') { tax = Math.round((net * i.taxRate) / 100); total = net + tax; } else if (i.taxMode === 'inclusive') tax = Math.round(net - net / (1 + i.taxRate / 100));
  const paid = i.paid ?? total;
  return { lines, subtotal, discount, tax, total, paid, changeDue: Math.max(0, paid - total), balance: Math.max(0, total - paid) };
}

/** "12.50" typed by a person to 1250 smallest units. Anything unreadable is 0. */
export const toMinor = (s: string | number, exp: number): number => { const n = typeof s === 'number' ? s : parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 10 ** exp) : 0; };
export const fmtMoney = (minor: number, currency: string, exp = expOf(currency)) => `${currency} ${(minor / 10 ** exp).toLocaleString('en-US', { minimumFractionDigits: exp, maximumFractionDigits: exp })}`;
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Kampala' });

/** The receipt as it is drawn and shared. Saved receipts come from the server; quick receipts are built on this device. */
export interface ReceiptDoc {
  number: string; issuedAt: string; currency: string; exp: number; status?: 'issued' | 'void'; voidReason?: string | null; code?: string | null; fingerprint?: string | null;
  business: { name: string; address?: string; phone?: string; email?: string; taxId?: string; logo?: string };
  customer: { name?: string; phone?: string; email?: string; address?: string };
  items: Line[]; subtotal: number; discount: number; tax: number; total: number; paid: number; changeDue: number; balance: number;
  method: string; reference?: string | null; note?: string | null; taxRate: number; taxMode: string; discountSpec?: { type: 'percent' | 'amount'; value: number };
  extra: { label: string; value: string }[]; footer?: string | null;
}
export const fromSaved = (r: any): ReceiptDoc => ({
  number: r.number, issuedAt: r.issuedAt, currency: r.currency, exp: r.exp, status: r.status, voidReason: r.voidReason, code: r.code, fingerprint: r.fingerprint, business: r.business, customer: r.customer ?? {},
  items: r.items, subtotal: r.subtotal, discount: r.discount, tax: r.tax, total: r.total, paid: r.paid, changeDue: r.changeDue, balance: r.balance, method: r.method, reference: r.reference, note: r.note,
  taxRate: r.meta?.taxRate ?? 0, taxMode: r.meta?.taxMode ?? 'none', discountSpec: r.meta?.discount, extra: r.meta?.extra ?? [], footer: r.meta?.footer ?? null,
});

export function receiptText(r: ReceiptDoc, verifyUrl?: string): string {
  const m = (n: number) => fmtMoney(n, r.currency, r.exp);
  const L = [`*${r.business.name}*`, r.business.address, r.business.phone && `Tel: ${r.business.phone}`, '', `Receipt ${r.number}${r.status === 'void' ? ' (VOID)' : ''}`, fmtDateTime(r.issuedAt), r.customer.name && `Customer: ${r.customer.name}`, ...r.extra.filter((e) => e.value).map((e) => `${e.label}: ${e.value}`), '',
    ...r.items.map((l) => `${l.qty} x ${l.name}  ${m(l.total)}`), '', r.discount ? `Discount: -${m(r.discount)}` : '', r.tax ? `Tax${r.taxMode === 'inclusive' ? ' (included)' : ''}: ${m(r.tax)}` : '', `*TOTAL: ${m(r.total)}*`,
    `Paid (${methodLabel(r.method)}): ${m(r.paid)}`, r.changeDue ? `Change: ${m(r.changeDue)}` : '', r.balance ? `Balance due: ${m(r.balance)}` : '', r.reference ? `Ref: ${r.reference}` : '', '', r.footer ?? 'Thank you!', verifyUrl ? `Verify: ${verifyUrl}` : ''];
  return L.filter((x): x is string => typeof x === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export type PaperSize = 'a4' | '80mm' | '58mm';
/** Opens the phone/computer print dialog for just the receipt, with the right paper size. "Save as PDF" is in that dialog. */
export function printReceipt(size: PaperSize) {
  const css = size === 'a4' ? '@page { size: A4; margin: 14mm; }' : `@page { size: ${size} auto; margin: 2mm; }`;
  const style = document.createElement('style'); style.id = 'vbr-page'; style.textContent = css; document.head.appendChild(style);
  document.body.classList.add('print-receipt');
  const done = () => { document.body.classList.remove('print-receipt'); style.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); window.print();
}

/** Shrinks a chosen logo to a small PNG so it fits in the receipt. */
export function logoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Choose a PNG, JPG or WebP image'));
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 160 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let out = c.toDataURL('image/png'); if (out.length > 28_000) out = c.toDataURL('image/jpeg', 0.7);
      out.length > 28_000 ? reject(new Error('That logo is too detailed. Try a simpler one.')) : resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); }; img.src = url;
  });
}
