import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { verifyTurnstile } from '../lib/turnstile';
import { DirectPayError, directView, planReceiptGuest, refreshForViewer, startDirect, type DirectRow } from '../payments/direct';
import { ipHash } from '../lib/request';
import { safePage } from '../lib/security';
import { csvResponse } from '../lib/csv';
import { EXP, METHODS, TEMPLATES, billingStatus, cleanDay, createGuestOrder, createOrder, createReceipt, guestOrderOf, issueOrder, orderStatus, receiptTrial, getProfile, getReceipt, inputSchema, listReceipts, profileSchema, receiptPrice, report, saveProfile, verifyReceipt, voidReceipt } from './service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const receiptRoutes = new Hono<Ctx>();
const CURRENCIES = Object.keys(EXP);
const bad = (c: any, m: string, s = 400) => c.json({ error: m }, s);
const range = (c: any) => {
  const to = cleanDay(c.req.query('to')) ?? new Date().toISOString().slice(0, 10);
  const from = cleanDay(c.req.query('from')) ?? new Date(Date.parse(to) - 29 * 86400_000).toISOString().slice(0, 10);
  return { from, to };
};

// Public: what a saved receipt costs (set by an admin; 0 means free) and the choices the form offers.
receiptRoutes.get('/config', async (c) => c.json({ priceUgx: await receiptPrice(c.env.DB), trialTotal: await receiptTrial(c.env.DB), currencies: CURRENCIES.map((code) => ({ code, exp: EXP[code] })), methods: METHODS, templates: TEMPLATES }, 200, { 'Cache-Control': 'public, max-age=60' }));

// Public: anyone holding a receipt's code can check it is genuine.
receiptRoutes.get('/verify/:code', async (c) => {
  if (!(await rateLimit(c.env.DB, `rcv:${await ipHash(c)}`, 60, 600))) return bad(c, 'Too many checks. Please wait a few minutes.', 429);
  const v = await verifyReceipt(c.env.DB, (c.req.param('code') ?? '').toUpperCase());
  return v ? c.json(v) : c.json({ valid: false }, 404);
});

// ── Guests: no account. They pay by mobile money, then the receipt is issued once and anyone can check it with its code. ──
const GUEST_UUID = /^[0-9a-f-]{36}$/;
const guestMomo = z.object({ phoneNumber: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']), orderToken: z.string().min(10).max(100), turnstileToken: z.string().max(2048).optional() });
const guestIdem = (v: string | undefined) => (v && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined);

receiptRoutes.post('/guest/orders', async (c) => {
  const ip = await ipHash(c);
  if (!(await rateLimit(c.env.DB, `rcg:${ip}`, 200, 3600)) || !(await rateLimit(c.env.DB, `rcgd:${ip}`, 1500, 86400))) return bad(c, 'Too many receipts from this connection. Please try again later.', 429);
  const p = inputSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'Check the receipt details: a business name and at least one item are needed.');
  const o = await createGuestOrder(c.env.DB, p.data, ip);
  if ('error' in o) return bad(c, 'Receipts are free right now. You can print yours without paying.', 409);
  return c.json({ orderId: o.orderId, amountUgx: o.amountUgx, orderToken: o.token }, 201);
});

receiptRoutes.post('/guest/orders/:id/pay-momo', async (c) => {
  const id = c.req.param('id')!; if (!GUEST_UUID.test(id)) return bad(c, 'Not found', 404);
  const b = guestMomo.safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Invalid request');
  if (!(await verifyTurnstile(c.env, b.data.turnstileToken, c.req.header('CF-Connecting-IP')))) return bad(c, 'Please complete the security check');
  try {
    const plan = await planReceiptGuest(c.env.DB, { orderId: id, token: b.data.orderToken });
    const r = await startDirect(c.env, { userId: null, ipHash: await ipHash(c), phone: b.data.phoneNumber, network: b.data.network, idempotencyKey: guestIdem(c.req.header('Idempotency-Key')) }, plan);
    return c.json({ payment: directView(r.payment), ...(r.guestToken ? { guestToken: r.guestToken } : {}), message: 'Approve the prompt on your phone to complete the payment.' }, 202);
  } catch (e) { if (e instanceof DirectPayError) return c.json({ error: e.message }, e.status as 400); throw e; }
});

/** Follow a guest order. Only the holder of its secret can see it. Once paid it returns the issued receipt. */
receiptRoutes.get('/guest/orders/:id', async (c) => {
  const id = c.req.param('id')!; if (!GUEST_UUID.test(id)) return bad(c, 'Not found', 404);
  if (!(await rateLimit(c.env.DB, `rcg:poll:${id}`, 400, 600))) return bad(c, 'Too many checks. Wait a moment.', 429);
  let o = await guestOrderOf(c.env.DB, id, c.req.header('X-Order-Token'));
  if (!o) return bad(c, 'Not found', 404);
  if (o.status === 'awaiting_payment') {                       // a payment may have just been confirmed: look at it now
    const p = await c.env.DB.prepare(`SELECT * FROM direct_payments WHERE purpose='receipt' AND target_id=? ORDER BY created_at DESC LIMIT 1`).bind(id).first<DirectRow>();
    if (p && p.status === 'pending') { await refreshForViewer(c.env, p); o = (await guestOrderOf(c.env.DB, id, c.req.header('X-Order-Token')))!; }
  }
  if (o.status === 'paid' || o.status === 'issuing' || o.status === 'issued') { const r = await issueOrder(c.env.DB, id); return c.json({ status: r.status, receipt: r.receipt }); }
  return c.json({ status: o.status });
});

receiptRoutes.use('*', requireAuth);

receiptRoutes.get('/profile', async (c) => c.json({ profile: await getProfile(c.env.DB, c.get('user')!.id) }));
receiptRoutes.put('/profile', async (c) => {
  const p = profileSchema.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, 'Check the business details');
  await saveProfile(c.env.DB, c.get('user')!.id, p.data); return c.json({ ok: true });
});

receiptRoutes.get('/report', async (c) => { const { from, to } = range(c); return c.json({ from, to, timezone: 'Africa/Kampala', byCurrency: await report(c.env.DB, c.get('user')!.id, from, to) }); });

receiptRoutes.get('/export.csv', async (c) => {
  const { from, to } = range(c); const all: any[] = [];
  for (let page = 1; page <= 25; page++) { const r = await listReceipts(c.env.DB, c.get('user')!.id, { from, to, page }); all.push(...r.items); if (!r.hasMore) break; }
  const fm = (n: number, e: number) => (n / 10 ** e).toFixed(e);
  return csvResponse(`receipts-${from}-to-${to}.csv`, [
    { key: 'number', label: 'Receipt no' }, { key: 'date', label: 'Date' }, { key: 'customer', label: 'Customer' }, { key: 'currency', label: 'Currency' }, { key: 'subtotal', label: 'Subtotal' }, { key: 'discount', label: 'Discount' },
    { key: 'tax', label: 'Tax' }, { key: 'total', label: 'Total' }, { key: 'paid', label: 'Paid' }, { key: 'balance', label: 'Balance' }, { key: 'method', label: 'Payment method' }, { key: 'reference', label: 'Reference' }, { key: 'status', label: 'Status' },
  ], all.map((r) => ({ number: r.number, date: r.issuedAt, customer: r.customer?.name ?? '', currency: r.currency, subtotal: fm(r.subtotal, r.exp), discount: fm(r.discount, r.exp), tax: fm(r.tax, r.exp), total: fm(r.total, r.exp), paid: fm(r.paid, r.exp), balance: fm(r.balance, r.exp), method: r.method, reference: r.reference ?? '', status: r.status })));
});

receiptRoutes.get('/', async (c) => {
  const status = c.req.query('status'); const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  return c.json(await listReceipts(c.env.DB, c.get('user')!.id, { q: q || undefined, from: cleanDay(c.req.query('from')), to: cleanDay(c.req.query('to')), status, page: safePage(c.req.query('page'), 500) }));
});

// What this account would pay right now: free trial left, price, wallet balance. Admins are always free.
receiptRoutes.get('/billing', async (c) => { const u = c.get('user')!; return c.json(await billingStatus(c.env.DB, u.id, u.role === 'admin')); });

// Issue a receipt. Free for admins and while the free trial lasts; otherwise it needs payment (mobile money via /orders, or the wallet if asked).
receiptRoutes.post('/', async (c) => {
  const user = c.get('user')!;
  if (!(await rateLimit(c.env.DB, `rcc:${user.id}`, 120, 3600))) return bad(c, 'You have made a lot of receipts this hour. Please try again soon.', 429);
  const body = await c.req.json().catch(() => null);
  const p = inputSchema.safeParse(body);
  if (!p.success) return bad(c, 'Check the receipt details: a business name and at least one item are needed.');
  const r = await createReceipt(c.env.DB, user.id, p.data, { admin: user.role === 'admin', payWith: (body as any)?.payWith === 'wallet' ? 'wallet' : undefined });
  if ('error' in r) {
    if (r.error === 'payment_required') return c.json({ error: `Issuing a receipt costs UGX ${r.priceUgx.toLocaleString('en-US')}. Pay with mobile money to continue.`, needsPayment: true, priceUgx: r.priceUgx, balance: r.balance }, 402);
    return c.json({ error: `Your wallet has UGX ${r.balance.toLocaleString('en-US')} and a receipt costs UGX ${r.needed.toLocaleString('en-US')}. Pay with mobile money instead.`, needsPayment: true, priceUgx: r.needed, balance: r.balance }, 402);
  }
  return c.json({ receipt: r.receipt, billing: r.billing }, 201);
});

// Start paying by mobile money: the details are held until the payment is verified, then the receipt is issued once.
receiptRoutes.post('/orders', async (c) => {
  const user = c.get('user')!;
  if (!(await rateLimit(c.env.DB, `rco:${user.id}`, 20, 3600))) return bad(c, 'Too many attempts. Please try again soon.', 429);
  if (user.role === 'admin') return bad(c, 'Admins do not pay for receipts.', 409);
  const p = inputSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'Check the receipt details: a business name and at least one item are needed.');
  const o = await createOrder(c.env.DB, user.id, p.data);
  return 'error' in o ? bad(c, 'No payment is needed: you still have free receipts, or receipts are free right now.', 409) : c.json(o, 201);
});
receiptRoutes.get('/orders/:id', async (c) => {
  const id = c.req.param('id') ?? ''; if (!/^[0-9a-f-]{36}$/.test(id)) return bad(c, 'Order not found', 404);
  const s = await orderStatus(c.env.DB, c.get('user')!.id, id);
  return s ? c.json(s) : bad(c, 'Order not found', 404);
});

receiptRoutes.get('/:id', async (c) => { const r = await getReceipt(c.env.DB, c.get('user')!.id, c.req.param('id') ?? ''); return r ? c.json({ receipt: r }) : bad(c, 'Receipt not found', 404); });
receiptRoutes.post('/:id/void', async (c) => {
  const b = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return bad(c, 'Give a short reason (3 to 200 characters)');
  return (await voidReceipt(c.env.DB, c.get('user')!.id, c.req.param('id') ?? '', b.data.reason)) ? c.json({ ok: true }) : bad(c, 'This receipt is already void or does not exist', 409);
});
