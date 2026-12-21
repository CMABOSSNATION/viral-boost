import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAdmin, requireAuth, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { ipHash } from '../lib/request';
import { safePage } from '../lib/security';
import { csvResponse } from '../lib/csv';
import { audit } from '../lib/audit';
import { verifyTurnstile } from '../lib/turnstile';
import { DirectPayError, directView, planDocGuest, refreshForViewer, startDirect, type DirectRow } from '../payments/direct';
import { EXP } from '../receipts/service';
import { bulkCertificateSchema, certificateSchema, day, invoiceSchema, quotationSchema, savedStampSchema } from './schema';
import {
  createGuestDocOrder, guestDocOrderOf, issueDocOrder, TEMPLATES, adminDeleteStamp, adminList, adminStamps, adminStats, buildCertificate, buildInvoice, buildQuotation, convertQuotation, deleteStamp, disabledTemplates, docBilling, docPrices, docTrial, documentChecks,
  getDocument, issueCertificates, issueDocument, listDocuments, listStamps, revokeDocument, saveStamp, unlockStamp, setInvoicePayment, setQuotationAnswer, templateAllowed, verifyAny, MAX_STAMPS, type IssueResult,
} from './service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const docRoutes = new Hono<Ctx>();
const bad = (c: any, m: string, s = 400) => c.json({ error: m }, s);
const UUID = /^[0-9a-f-]{36}$/;

/** A refused charge becomes a plain message and a 402 the web app turns into "add money". */
const payNeeded = (c: any, r: { needed: number; balance: number }) =>
  c.json({ error: `This costs UGX ${r.needed.toLocaleString('en-US')} and your wallet has UGX ${r.balance.toLocaleString('en-US')}. Add money to your wallet to continue.`, needsPayment: true, priceUgx: r.needed, balance: r.balance }, 402);
const done = (c: any, r: IssueResult) => ('error' in r ? payNeeded(c, r) : c.json({ document: r.doc, billing: r.billing }, 201));
const badTemplate = async (db: D1Database, ...ids: (string | undefined)[]) => { for (const id of ids) if (id && !(await templateAllowed(db, id))) return true; return false; };

// ───────── public ─────────
// What each document costs (set by an admin; 0 means free), the free allowance and which templates are on.
docRoutes.get('/config', async (c) => {
  const off = await disabledTemplates(c.env.DB);
  return c.json({ prices: await docPrices(c.env.DB), trialTotal: await docTrial(c.env.DB), templates: TEMPLATES.filter((t) => !off.includes(t.id)), currencies: Object.keys(EXP).map((code) => ({ code, exp: EXP[code] })), maxStamps: MAX_STAMPS }, 200, { 'Cache-Control': 'public, max-age=60' });
});

// Anyone can check a code. 12 characters is a document made with these tools, 10 is a Receipts receipt. Nothing else is claimed.
docRoutes.get('/verify/:code', async (c) => {
  const ip = await ipHash(c);
  if (!(await rateLimit(c.env.DB, `dvc:${ip}`, 60, 600))) return bad(c, 'Too many checks. Please wait a few minutes.', 429);
  const v = await verifyAny(c.env.DB, c.req.param('code') ?? '', { fingerprint: (c.req.query('fp') ?? '').slice(0, 20), ipHash: ip });
  return v ? c.json(v, 200, { 'Cache-Control': 'no-store' }) : c.json({ found: false, status: 'not_found' }, 404, { 'Cache-Control': 'no-store' });
});

// ───────── guests: no account. They pay by mobile money, then the document is issued once (or the stamp download is unlocked). ─────────
const guestKinds = z.enum(['invoice', 'quotation', 'certificate', 'stamp']);
const guestMomo = z.object({ phoneNumber: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']), orderToken: z.string().min(10).max(100), turnstileToken: z.string().max(2048).optional() });
const guestIdem = (v: string | undefined) => (v && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined);

docRoutes.post('/guest/orders', async (c) => {
  const ip = await ipHash(c);
  if (!(await rateLimit(c.env.DB, `dgo:${ip}`, 200, 3600)) || !(await rateLimit(c.env.DB, `dgod:${ip}`, 1500, 86400))) return bad(c, 'Too many orders from this connection. Please try again later.', 429);
  const b: any = await c.req.json().catch(() => null);
  const k = guestKinds.safeParse(b?.kind); if (!k.success) return bad(c, 'Choose what you want to make');
  const d = (b?.data ?? null) as any;
  if (await badTemplate(c.env.DB, d?.template, d?.stamp?.template ?? d?.template)) return bad(c, 'That template is not available.');
  const o = await createGuestDocOrder(c.env.DB, k.data, d, ip);
  if ('error' in o) return o.error === 'free' ? bad(c, 'This is free right now. You can make it without paying.', 409) : bad(c, 'Check the details and try again.');
  return c.json({ orderId: o.orderId, amountUgx: o.amountUgx, orderToken: o.token }, 201);
});

docRoutes.post('/guest/orders/:id/pay-momo', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Not found', 404);
  const b = guestMomo.safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Invalid request');
  if (!(await verifyTurnstile(c.env, b.data.turnstileToken, c.req.header('CF-Connecting-IP')))) return bad(c, 'Please complete the security check');
  try {
    const plan = await planDocGuest(c.env.DB, { orderId: id, token: b.data.orderToken });
    const r = await startDirect(c.env, { userId: null, ipHash: await ipHash(c), phone: b.data.phoneNumber, network: b.data.network, idempotencyKey: guestIdem(c.req.header('Idempotency-Key')) }, plan);
    return c.json({ payment: directView(r.payment), ...(r.guestToken ? { guestToken: r.guestToken } : {}), message: 'Approve the prompt on your phone to complete the payment.' }, 202);
  } catch (e) { if (e instanceof DirectPayError) return c.json({ error: e.message }, e.status as 400); throw e; }
});

/** Follow a guest order. Only the holder of its secret can see it. Once paid it returns the issued document (or the stamp unlock). */
docRoutes.get('/guest/orders/:id', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Not found', 404);
  if (!(await rateLimit(c.env.DB, `dgo:poll:${id}`, 400, 600))) return bad(c, 'Too many checks. Wait a moment.', 429);
  let o = await guestDocOrderOf(c.env.DB, id, c.req.header('X-Order-Token'));
  if (!o) return bad(c, 'Not found', 404);
  if (o.status === 'awaiting_payment') {
    const p = await c.env.DB.prepare(`SELECT * FROM direct_payments WHERE purpose='document' AND target_id=? ORDER BY created_at DESC LIMIT 1`).bind(id).first<DirectRow>();
    if (p && p.status === 'pending') { await refreshForViewer(c.env, p); o = (await guestDocOrderOf(c.env.DB, id, c.req.header('X-Order-Token')))!; }
  }
  if (o.status === 'paid' || o.status === 'issuing' || o.status === 'issued') return c.json(await issueDocOrder(c.env.DB, id));
  return c.json({ status: o.status });
});

docRoutes.use('*', requireAuth);

docRoutes.get('/billing', async (c) => { const u = c.get('user')!; return c.json(await docBilling(c.env.DB, u.id, u.role === 'admin')); });

// ───────── stamps ─────────
docRoutes.get('/stamps', async (c) => c.json({ stamps: await listStamps(c.env.DB, c.get('user')!.id) }));
docRoutes.post('/stamps', async (c) => {
  const p = savedStampSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the stamp: it needs a business name.');
  if (await badTemplate(c.env.DB, p.data.config.template)) return bad(c, 'That stamp template is not available.');
  const r = await saveStamp(c.env.DB, c.get('user')!.id, p.data.name, p.data.config);
  return 'error' in r ? bad(c, `You can keep up to ${MAX_STAMPS} saved stamps. Delete one first.`, 409) : c.json(r, 201);
});
docRoutes.put('/stamps/:id', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Stamp not found', 404);
  const p = savedStampSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the stamp: it needs a business name.');
  if (await badTemplate(c.env.DB, p.data.config.template)) return bad(c, 'That stamp template is not available.');
  const r = await saveStamp(c.env.DB, c.get('user')!.id, p.data.name, p.data.config, id);
  return 'error' in r ? bad(c, 'Stamp not found', 404) : c.json(r);
});
// Downloading a stamp (PNG, PDF, or on Receipts) is unlocked by paying once for that exact design. Designing and seeing it is free.
docRoutes.post('/stamps/:id/unlock', async (c) => {
  const user = c.get('user')!; const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Stamp not found', 404);
  if (!(await rateLimit(c.env.DB, `dsu:${user.id}`, 60, 3600))) return bad(c, 'Too many attempts. Please try again soon.', 429);
  const r = await unlockStamp(c.env.DB, user.id, id, user.role === 'admin');
  if ('error' in r) return r.error === 'missing' ? bad(c, 'Stamp not found', 404) : payNeeded(c, r);
  return c.json({ ok: true, feeUgx: r.feeUgx });
});
docRoutes.delete('/stamps/:id', async (c) => { const id = c.req.param('id') ?? ''; return UUID.test(id) && (await deleteStamp(c.env.DB, c.get('user')!.id, id)) ? c.json({ ok: true }) : bad(c, 'Stamp not found', 404); });

// ───────── issuing ─────────
const guard = async (c: any, key: string, max: number) => (await rateLimit(c.env.DB, `${key}:${c.get('user')!.id}`, max, 3600)) ? null : bad(c, 'You have made a lot of documents this hour. Please try again soon.', 429);

docRoutes.post('/invoice', async (c) => {
  const user = c.get('user')!; const limited = await guard(c, 'dinv', 150); if (limited) return limited;
  const p = invoiceSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the invoice: a business name, a customer name and at least one item are needed.');
  if (await badTemplate(c.env.DB, p.data.template, p.data.stamp?.template)) return bad(c, 'That template is not available.');
  return done(c, await issueDocument(c.env.DB, user.id, buildInvoice(p.data), { admin: user.role === 'admin' }));
});
docRoutes.post('/quotation', async (c) => {
  const user = c.get('user')!; const limited = await guard(c, 'dquo', 150); if (limited) return limited;
  const p = quotationSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the quotation: a business name, a customer name and at least one item are needed.');
  if (await badTemplate(c.env.DB, p.data.template, p.data.stamp?.template)) return bad(c, 'That template is not available.');
  return done(c, await issueDocument(c.env.DB, user.id, buildQuotation(p.data), { admin: user.role === 'admin' }));
});
docRoutes.post('/certificate', async (c) => {
  const user = c.get('user')!; const limited = await guard(c, 'dcer', 300); if (limited) return limited;
  const p = certificateSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the certificate: an organisation name and the recipient\u2019s name are needed.');
  if (await badTemplate(c.env.DB, p.data.template, p.data.stamp?.template)) return bad(c, 'That template is not available.');
  return done(c, await issueDocument(c.env.DB, user.id, buildCertificate(p.data), { admin: user.role === 'admin' }));
});
// Many certificates from a list of names (the web app reads the CSV or pasted Excel cells). Each is issued and charged on its own.
docRoutes.post('/certificate/bulk', async (c) => {
  const user = c.get('user')!;
  if (!(await rateLimit(c.env.DB, `dcb:${user.id}`, 20, 3600))) return bad(c, 'Too many bulk runs this hour. Please try again soon.', 429);
  const p = bulkCertificateSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the list: each row needs a name, and a run can hold up to 100 people.');
  if (await badTemplate(c.env.DB, p.data.template, p.data.stamp?.template)) return bad(c, 'That template is not available.');
  const out = await issueCertificates(c.env.DB, user.id, p.data, { admin: user.role === 'admin' });
  return c.json(out, out.created.length ? 201 : out.stopped ? 402 : 400);
});

// ───────── own documents ─────────
const csvRange = z.object({ kind: z.enum(['invoice', 'quotation', 'certificate']).optional() });
docRoutes.get('/export.csv', async (c) => {
  const k = csvRange.safeParse({ kind: c.req.query('kind') || undefined }); const all: any[] = [];
  for (let page = 1; page <= 25; page++) { const r = await listDocuments(c.env.DB, c.get('user')!.id, { kind: k.success ? k.data.kind : undefined, page }); all.push(...r.items); if (!r.hasMore) break; }
  const fm = (n: number, e: number) => (n / 10 ** e).toFixed(e);
  return csvResponse('documents.csv', [{ key: 'kind', label: 'Type' }, { key: 'number', label: 'Number' }, { key: 'date', label: 'Issued' }, { key: 'party', label: 'Customer / recipient' }, { key: 'currency', label: 'Currency' }, { key: 'total', label: 'Total' }, { key: 'paid', label: 'Paid' }, { key: 'workflow', label: 'Progress' }, { key: 'standing', label: 'Verification status' }, { key: 'code', label: 'Verification code' }],
    all.map((r) => ({ kind: r.kind, number: r.number, date: r.issuedAt, party: r.party, currency: r.kind === 'certificate' ? '' : r.currency, total: r.kind === 'certificate' ? '' : fm(r.total, r.exp), paid: r.kind === 'invoice' ? fm(r.paid, r.exp) : '', workflow: r.workflow, standing: r.standing, code: r.code })));
});
docRoutes.get('/', async (c) => c.json(await listDocuments(c.env.DB, c.get('user')!.id, { kind: c.req.query('kind'), q: (c.req.query('q') ?? '').trim().slice(0, 60) || undefined, status: c.req.query('status'), page: safePage(c.req.query('page'), 500) })));
docRoutes.get('/:id', async (c) => { const id = c.req.param('id') ?? ''; const d = UUID.test(id) ? await getDocument(c.env.DB, c.get('user')!.id, id) : null; return d ? c.json({ document: d }) : bad(c, 'Document not found', 404); });
docRoutes.get('/:id/checks', async (c) => { const id = c.req.param('id') ?? ''; const r = UUID.test(id) ? await documentChecks(c.env.DB, c.get('user')!.id, id) : null; return r ? c.json(r) : bad(c, 'Document not found', 404); });

docRoutes.patch('/:id/payment', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Invoice not found', 404);
  const b = z.object({ paid: z.number().int().min(0).max(1_000_000_000_000).optional(), cancel: z.literal(true).optional() }).refine((x) => (x.paid === undefined) !== (x.cancel === undefined)).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Send the amount received so far, or cancel');
  const r = await setInvoicePayment(c.env.DB, c.get('user')!.id, id, b.data);
  return r === 'ok' ? c.json({ document: await getDocument(c.env.DB, c.get('user')!.id, id) }) : r === 'missing' ? bad(c, 'Invoice not found', 404) : bad(c, 'This invoice can no longer be changed (it is cancelled or revoked)', 409);
});
docRoutes.patch('/:id/quotation', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Quotation not found', 404);
  const b = z.object({ answer: z.enum(['open', 'accepted', 'declined']) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Choose open, accepted or declined');
  const r = await setQuotationAnswer(c.env.DB, c.get('user')!.id, id, b.data.answer);
  return r === 'ok' ? c.json({ document: await getDocument(c.env.DB, c.get('user')!.id, id) }) : r === 'missing' ? bad(c, 'Quotation not found', 404) : r === 'expired' ? bad(c, 'This quotation has expired, so it can no longer be accepted', 409) : bad(c, 'This quotation can no longer be changed (it is already an invoice, or revoked)', 409);
});
docRoutes.post('/:id/convert', async (c) => {
  const user = c.get('user')!; const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Quotation not found', 404);
  if (!(await rateLimit(c.env.DB, `dcv:${user.id}`, 60, 3600))) return bad(c, 'Too many attempts. Please try again soon.', 429);
  const b = z.object({ dueDate: day.optional() }).safeParse(await c.req.json().catch(() => ({}))); if (!b.success) return bad(c, 'Check the due date');
  const r = await convertQuotation(c.env.DB, user.id, id, { dueDate: b.data.dueDate, admin: user.role === 'admin' });
  if ('error' in r) {
    if (r.error === 'insufficient') return payNeeded(c, r as any);
    return bad(c, r.error === 'missing' ? 'Quotation not found' : r.error === 'revoked' ? 'This quotation was revoked' : 'Only an accepted quotation that has not been converted yet can become an invoice', r.error === 'missing' ? 404 : 409);
  }
  return done(c, r);
});
docRoutes.post('/:id/revoke', async (c) => {
  const user = c.get('user')!; const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Document not found', 404);
  const b = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Give a short reason (3 to 200 characters)');
  return (await revokeDocument(c.env.DB, id, user.id, b.data.reason, user.id)) ? c.json({ ok: true }) : bad(c, 'This document is already revoked or does not exist', 409);
});

// ───────── administration (mounted at /api/admin/docs) ─────────
export const adminDocRoutes = new Hono<Ctx>();
adminDocRoutes.use('*', requireAuth, requireAdmin);
const actor = (c: any) => (c.get('user') as SessionUser).id;
adminDocRoutes.get('/stats', async (c) => {
  const off = await disabledTemplates(c.env.DB);
  return c.json({ ...(await adminStats(c.env.DB)), prices: await docPrices(c.env.DB), trialTotal: await docTrial(c.env.DB), templates: TEMPLATES.map((t) => ({ ...t, enabled: !off.includes(t.id) })) });
});
adminDocRoutes.get('/records', async (c) => c.json(await adminList(c.env.DB, { kind: c.req.query('kind'), status: c.req.query('status'), q: (c.req.query('q') ?? '').trim().slice(0, 60) || undefined, page: safePage(c.req.query('page'), 500) })));
adminDocRoutes.get('/records/:id/checks', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Document not found', 404);
  const { results } = await c.env.DB.prepare(`SELECT result,integrity,created_at FROM doc_checks WHERE doc_id=? ORDER BY created_at DESC LIMIT 50`).bind(id).all<any>();
  return c.json({ recent: results.map((r) => ({ result: r.result, integrity: r.integrity, at: r.created_at })) });
});
adminDocRoutes.post('/records/:id/revoke', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id)) return bad(c, 'Document not found', 404);
  const b = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Give a short reason (3 to 200 characters)');
  if (!(await revokeDocument(c.env.DB, id, actor(c), b.data.reason))) return bad(c, 'This document is already revoked or does not exist', 409);
  await audit(c.env.DB, actor(c), 'document.revoke', 'document', id, { reason: b.data.reason });
  return c.json({ ok: true });
});
adminDocRoutes.get('/stamps', async (c) => c.json(await adminStamps(c.env.DB, safePage(c.req.query('page'), 500))));
adminDocRoutes.delete('/stamps/:id', async (c) => {
  const id = c.req.param('id') ?? ''; if (!UUID.test(id) || !(await adminDeleteStamp(c.env.DB, id))) return bad(c, 'Stamp not found', 404);
  await audit(c.env.DB, actor(c), 'stamp.delete', 'doc_stamp', id); return c.json({ ok: true });
});
