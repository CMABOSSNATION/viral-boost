// Shared types and helpers for the business document tools (stamps, invoices, quotations, certificates, verification).
// Money maths and picture shrinking are the Receipts ones (lib/receipt.ts): one set of rules for every document.
export { calc, expOf, fmtMoney, toMinor, CURRENCIES, fmtDateTime, imageToDataUrl, logoToDataUrl, signatureToDataUrl } from './receipt';

export type Kind = 'invoice' | 'quotation' | 'certificate';
export type Standing = 'valid' | 'revoked' | 'expired';
export const KIND_LABEL: Record<Kind, string> = { invoice: 'Invoice', quotation: 'Quotation', certificate: 'Certificate' };

export interface Biz { name: string; address?: string; phone?: string; email?: string; taxId?: string; website?: string; logo?: string; signature?: string; signatory?: string; signatoryTitle?: string }
export interface DocLine { name: string; qty: number; unit: number; total: number; detail?: string | null }
export interface StampCfg { shape: 'round' | 'oval' | 'rect' | 'square'; line1: string; line2: string; center: string[]; color: string; font: 'sans' | 'serif' | 'mono' | 'condensed' | 'rounded'; border: 'single' | 'double' | 'dotted' | 'thick'; star: boolean; tilt: number; logo?: string; template: string }
export interface DocRec {
  id?: string; kind: Kind; number: string; code?: string | null; currency: string; exp: number; party: string; data: any;
  subtotal: number; discount: number; tax: number; total: number; paid: number; balance: number; workflow: string; standing: Standing;
  validUntil: string | null; issuedAt: string; fingerprint?: string | null; sourceId?: string | null; feeUgx?: number; revokedAt?: string | null; revokedReason?: string | null;
}

export const WORKFLOW: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'mute' }> = {
  unpaid: { label: 'Unpaid', tone: 'bad' }, part_paid: { label: 'Part paid', tone: 'warn' }, paid: { label: 'Paid', tone: 'ok' }, cancelled: { label: 'Cancelled', tone: 'mute' },
  open: { label: 'Waiting for answer', tone: 'warn' }, accepted: { label: 'Accepted', tone: 'ok' }, declined: { label: 'Declined', tone: 'bad' }, converted: { label: 'Made into an invoice', tone: 'ok' },
};
export const STANDING: Record<Standing, { label: string; tone: 'ok' | 'warn' | 'bad' }> = { valid: { label: 'Valid', tone: 'ok' }, expired: { label: 'Expired', tone: 'warn' }, revoked: { label: 'Revoked', tone: 'bad' } };
export const TONE = { ok: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300', warn: 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200', bad: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300', mute: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300' } as const;

export const CERT_TYPES = [
  { id: 'completion', label: 'Completion', heading: 'Certificate of Completion', text: 'for successfully completing the course and meeting all of its requirements.' },
  { id: 'participation', label: 'Participation', heading: 'Certificate of Participation', text: 'for taking part with commitment and a positive spirit.' },
  { id: 'achievement', label: 'Achievement', heading: 'Certificate of Achievement', text: 'in recognition of outstanding achievement and effort.' },
  { id: 'appreciation', label: 'Appreciation', heading: 'Certificate of Appreciation', text: 'in sincere appreciation of valuable support and service.' },
] as const;
export const certType = (id: string) => CERT_TYPES.find((c) => c.id === id) ?? CERT_TYPES[0];

export const CERT_TEMPLATES = [{ id: 'cert-classic', label: 'Classic gold border' }, { id: 'cert-modern', label: 'Modern colour band' }, { id: 'cert-elegant', label: 'Elegant double frame' }, { id: 'cert-bold', label: 'Bold corners' }];
export const DOC_TEMPLATES = [{ id: 'doc-classic', label: 'Classic', accent: '#1e3a8a' }, { id: 'doc-modern', label: 'Modern', accent: '#0f766e' }, { id: 'doc-minimal', label: 'Minimal', accent: '#111827' }];
export const accentOf = (id: string) => DOC_TEMPLATES.find((t) => t.id === id)?.accent ?? '#1e3a8a';

export const STAMP_FONTS: [StampCfg['font'], string][] = [['sans', 'Clean sans'], ['serif', 'Classic serif'], ['mono', 'Typewriter'], ['condensed', 'Condensed'], ['rounded', 'Friendly']];
export const STAMP_SHAPES: [StampCfg['shape'], string][] = [['round', 'Round'], ['oval', 'Oval'], ['rect', 'Rectangle'], ['square', 'Square']];
export const STAMP_BORDERS: [StampCfg['border'], string][] = [['double', 'Double line'], ['single', 'Single line'], ['thick', 'Thick line'], ['dotted', 'Dotted']];
export const INK = ['#1e3a8a', '#b91c1c', '#047857', '#111827', '#7c3aed', '#9a3412'];

/** Starting points for different kinds of business. Choosing one fills the shape, colour and middle words; everything stays editable. */
export const STAMP_TEMPLATES: { id: string; label: string; hint: string; preset: Pick<StampCfg, 'shape' | 'color' | 'border' | 'font' | 'center' | 'star'> }[] = [
  { id: 'stamp-general', label: 'General business', hint: 'Official company seal', preset: { shape: 'round', color: '#1e3a8a', border: 'double', font: 'sans', center: ['OFFICIAL'], star: true } },
  { id: 'stamp-retail', label: 'Shops and retail', hint: 'Paid and received marks', preset: { shape: 'rect', color: '#b91c1c', border: 'thick', font: 'condensed', center: ['PAID'], star: false } },
  { id: 'stamp-school', label: 'Schools and training', hint: 'Office and head teacher', preset: { shape: 'round', color: '#1e3a8a', border: 'double', font: 'serif', center: ['SCHOOL', 'OFFICE'], star: true } },
  { id: 'stamp-clinic', label: 'Clinics and pharmacies', hint: 'Dispensed and approved', preset: { shape: 'oval', color: '#047857', border: 'single', font: 'sans', center: ['DISPENSED'], star: false } },
  { id: 'stamp-ngo', label: 'NGOs and community groups', hint: 'Community seal', preset: { shape: 'round', color: '#047857', border: 'double', font: 'rounded', center: ['COMMUNITY', 'SEAL'], star: true } },
  { id: 'stamp-consulting', label: 'Consulting and legal', hint: 'Approved and certified', preset: { shape: 'rect', color: '#111827', border: 'double', font: 'serif', center: ['APPROVED'], star: false } },
  { id: 'stamp-transport', label: 'Transport and logistics', hint: 'Received in good order', preset: { shape: 'rect', color: '#9a3412', border: 'thick', font: 'condensed', center: ['RECEIVED', 'IN GOOD ORDER'], star: false } },
  { id: 'stamp-events', label: 'Hotels and events', hint: 'Confirmed bookings', preset: { shape: 'oval', color: '#7c3aed', border: 'dotted', font: 'rounded', center: ['CONFIRMED'], star: true } },
];
export const newStamp = (templateId = 'stamp-general'): StampCfg => { const t = STAMP_TEMPLATES.find((x) => x.id === templateId) ?? STAMP_TEMPLATES[0]; return { line1: '', line2: '', tilt: -6, template: t.id, ...t.preset }; };

export const fmtDay = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: d.length === 10 ? 'UTC' : 'Africa/Kampala' });
export const todayKampala = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
export const plusDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);

/** Names from a CSV file, or cells pasted from Excel (tab separated). Column 1 is the name, column 2 an optional line of text for that person. A header row is skipped. */
export function parseNames(text: string): { rows: { recipient: string; description?: string }[]; skipped: number } {
  const rows: { recipient: string; description?: string }[] = []; let skipped = 0;
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim());
  lines.forEach((line, i) => {
    const sep = line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ',';
    const cells: string[] = []; let cur = ''; let q = false;
    for (let k = 0; k < line.length; k++) { const ch = line[k]; if (ch === '"') { if (q && line[k + 1] === '"') { cur += '"'; k++; } else q = !q; } else if (ch === sep && !q) { cells.push(cur); cur = ''; } else cur += ch; }
    cells.push(cur);
    const name = (cells[0] ?? '').trim().slice(0, 80); const extra = (cells[1] ?? '').trim().slice(0, 400);
    if (i === 0 && /^(names?|recipients?|full ?names?|participants?|students?|awardees?)$/i.test(name)) return;
    if (!name) { skipped++; return; }
    rows.push(extra ? { recipient: name, description: extra } : { recipient: name });
  });
  return { rows: rows.slice(0, 100), skipped: skipped + Math.max(0, rows.length - 100) };
}

export const verifyLink = (code: string) => `${window.location.origin}/verify/${code}`;
export function saleText(d: DocRec, url?: string): string {
  const m = (n: number) => `${d.currency} ${(n / 10 ** d.exp).toLocaleString('en-US', { minimumFractionDigits: d.exp, maximumFractionDigits: d.exp })}`;
  const b = d.data.business as Biz;
  return [`*${b.name}*`, `${KIND_LABEL[d.kind]} ${d.number}`, `For: ${d.party}`, '', ...d.data.lines.map((l: DocLine) => `${l.qty} x ${l.name}  ${m(l.total)}`), '', `*TOTAL: ${m(d.total)}*`,
    d.kind === 'invoice' && d.balance > 0 ? `Balance due: ${m(d.balance)}` : '', d.kind === 'invoice' && d.data.meta.dueDate ? `Due: ${fmtDay(d.data.meta.dueDate)}` : '', d.kind === 'quotation' && d.validUntil ? `Valid until: ${fmtDay(d.validUntil)}` : '',
    d.data.meta.paymentInstructions ? `\nHow to pay:\n${d.data.meta.paymentInstructions}` : '', url ? `\nVerify: ${url}` : ''].filter((x) => typeof x === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Opens the print dialog for just the document held in #doc-print-root. "Save as PDF" is in that dialog. */
export function printDoc(page: 'a4' | 'a4-landscape' | 'square') {
  const css = page === 'a4' ? '@page { size: A4 portrait; margin: 12mm; }' : page === 'a4-landscape' ? '@page { size: A4 landscape; margin: 0; }' : '@page { size: A4 portrait; margin: 20mm; }';
  const style = document.createElement('style'); style.id = 'vbd-page'; style.textContent = css; document.head.appendChild(style);
  document.body.classList.add('print-doc');
  const done = () => { document.body.classList.remove('print-doc'); style.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); window.print();
}
export function saveBlob(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
export const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
export const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is optional */ } };
