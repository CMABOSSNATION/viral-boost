import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { ipHash } from '../lib/request';
import { safePage } from '../lib/security';
import { myReviewOfOrder } from './services';
import { DirectPayError, directView, planGig, refreshForViewer, startDirect, type DirectRow } from '../payments/direct';
import {
  CATEGORIES, GIG_MAX_UGX, GIG_MIN_UGX, GigError, accept, chat, closeGig, confirmOrder, counter, createGig, createOffer, decline, disputeOrder, getGig, getOrderFor, getThread, gigSettings, listGigs,
  markDelivered, mine, moderateGig, orderView, payWithWallet, refundOrder, releaseOrder, reportGig,
} from './service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const gigRoutes = new Hono<Ctx>();
export const adminGigRoutes = new Hono<Ctx>();
const UUID = /^[0-9a-f-]{36}$/;
const fail = (c: any, e: unknown) => { if (e instanceof GigError || e instanceof DirectPayError) return c.json({ error: e.message }, e.status as 400); throw e; };
const bad = (c: any) => c.json({ error: 'Not found' }, 404);
const idem = (v: string | undefined) => (v && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : undefined);

gigRoutes.get('/meta', async (c) => {
  const s = await gigSettings(c.env.DB);
  return c.json({ categories: Object.entries(CATEGORIES).map(([id, label]) => ({ id, label })), minUgx: GIG_MIN_UGX, maxUgx: GIG_MAX_UGX, commissionPercent: s.commissionPercent, autoReleaseDays: s.autoReleaseDays });
});
gigRoutes.get('/', async (c) => c.json(await listGigs(c.env.DB, { category: c.req.query('category'), q: c.req.query('q'), location: c.req.query('location'), page: safePage(c.req.query('page')) })));
gigRoutes.get('/mine', requireAuth, async (c) => c.json(await mine(c.env.DB, c.get('user')!.id)));

gigRoutes.post('/', requireAuth, requireVerified, async (c) => {
  const b = z.object({ category: z.string().max(30), title: z.string().max(300), description: z.string().max(4000), location: z.string().max(200), budgetUgx: z.number().int(), deadline: z.string().max(10).nullable().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Check the details' }, 400);
  try { const g = await createGig(c.env.DB, c.get('user')!.id, b.data); return c.json({ id: g.id }, 201); } catch (e) { return fail(c, e); }
});

// ── offers and negotiation ──
gigRoutes.get('/offers/:id', requireAuth, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { return c.json(await getThread(c.env.DB, id, c.get('user')!.id)); } catch (e) { return fail(c, e); } });
gigRoutes.post('/offers/:id/counter', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ priceUgx: z.number().int(), message: z.string().max(600).optional() }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Enter a price' }, 400);
  try { await counter(c.env.DB, id, c.get('user')!.id, b.data); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
gigRoutes.post('/offers/:id/messages', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ body: z.string().max(1000) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Write a message' }, 400);
  try { await chat(c.env.DB, id, c.get('user')!.id, b.data.body); return c.json({ ok: true }, 201); } catch (e) { return fail(c, e); }
});
gigRoutes.post('/offers/:id/accept', requireAuth, requireVerified, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { return c.json({ orderId: await accept(c.env.DB, id, c.get('user')!.id) }); } catch (e) { return fail(c, e); } });
gigRoutes.post('/offers/:id/decline', requireAuth, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { await decline(c.env.DB, id, c.get('user')!.id); return c.json({ ok: true }); } catch (e) { return fail(c, e); } });

// ── orders (escrow) ──
gigRoutes.get('/orders/:id', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); const me = c.get('user')!;
  let o = await getOrderFor(c.env.DB, id, me.id); if (!o) return bad(c);
  if (o.status === 'awaiting_payment' && o.customer_id === me.id) {                  // a mobile money payment may have just been confirmed: look now
    const p = await c.env.DB.prepare(`SELECT * FROM direct_payments WHERE purpose='gig' AND target_id=? ORDER BY created_at DESC LIMIT 1`).bind(id).first<DirectRow>();
    if (p && p.status === 'pending') { await refreshForViewer(c.env, p); o = (await getOrderFor(c.env.DB, id, me.id)) ?? o; }
  }
  return c.json({ order: orderView(o, me.id), review: o.status === 'completed' ? await myReviewOfOrder(c.env.DB, id) : null });
});
gigRoutes.post('/orders/:id/pay-wallet', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ contactPhone: z.string().max(30) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Enter your phone number' }, 400);
  try { await payWithWallet(c.env.DB, id, c.get('user')!.id, b.data.contactPhone); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
gigRoutes.post('/orders/:id/pay-momo', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); const me = c.get('user')!;
  const b = z.object({ phoneNumber: z.string().trim().min(9).max(20), network: z.enum(['MTN', 'AIRTEL']) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  try {
    const plan = await planGig(c.env.DB, { orderId: id, userId: me.id });
    const r = await startDirect(c.env, { userId: me.id, ipHash: await ipHash(c), phone: b.data.phoneNumber, network: b.data.network, idempotencyKey: idem(c.req.header('Idempotency-Key')) }, plan);
    return c.json({ payment: directView(r.payment), message: 'Approve the prompt on your phone to complete the payment.' }, 202);
  } catch (e) { return fail(c, e); }
});
gigRoutes.post('/orders/:id/delivered', requireAuth, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { await markDelivered(c.env.DB, id, c.get('user')!.id); return c.json({ ok: true }); } catch (e) { return fail(c, e); } });
gigRoutes.post('/orders/:id/confirm', requireAuth, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { await confirmOrder(c.env.DB, id, c.get('user')!.id); return c.json({ ok: true }); } catch (e) { return fail(c, e); } });
gigRoutes.post('/orders/:id/dispute', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ reason: z.string().max(600) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Describe the problem' }, 400);
  try { await disputeOrder(c.env.DB, id, c.get('user')!.id, b.data.reason); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

// ── a gig ──
gigRoutes.get('/:id', async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); const g = await getGig(c.env.DB, id, c.get('user')?.id ?? null); return g ? c.json(g) : bad(c); });
gigRoutes.post('/:id/offers', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ priceUgx: z.number().int(), message: z.string().max(1000), phone: z.string().max(30) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Check your offer' }, 400);
  try { return c.json({ offerId: await createOffer(c.env.DB, id, c.get('user')!.id, b.data) }, 201); } catch (e) { return fail(c, e); }
});
gigRoutes.post('/:id/close', requireAuth, async (c) => { const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c); try { await closeGig(c.env.DB, id, c.get('user')!.id); return c.json({ ok: true }); } catch (e) { return fail(c, e); } });
gigRoutes.post('/:id/report', requireAuth, async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ reason: z.string().max(300).optional() }).safeParse(await c.req.json().catch(() => ({})));
  try { await reportGig(c.env.DB, id, c.get('user')!.id, b.success ? b.data.reason : ''); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});

// ── admin: reported gigs, disputes ──
adminGigRoutes.use('*', requireAuth, requireAdmin);
adminGigRoutes.get('/', async (c) => {
  const status = ['hidden', 'open', 'removed'].includes(c.req.query('status') ?? '') ? c.req.query('status')! : 'hidden';
  const { results } = await c.env.DB.prepare(`SELECT g.*, u.username AS poster FROM gigs g JOIN users u ON u.id=g.user_id WHERE g.status=? ORDER BY g.report_count DESC, g.created_at DESC LIMIT 100`).bind(status).all<any>();
  return c.json({ gigs: results.map((g) => ({ ...({ id: g.id, title: g.title, description: g.description, location: g.location, budgetUgx: g.budget_ugx, poster: g.poster, reports: g.report_count, createdAt: g.created_at }) })) });
});
adminGigRoutes.post('/:id/status', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ status: z.enum(['open', 'hidden', 'removed']) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Invalid' }, 400);
  try { await moderateGig(c.env.DB, id, b.data.status); await audit(c, `gig.${b.data.status}`, 'gig', id, {}); return c.json({ ok: true }); } catch (e) { return fail(c, e); }
});
adminGigRoutes.get('/disputes', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT o.id, o.title, o.price_ugx, o.dispute_reason, o.disputed_at, uc.username AS customer, up.username AS provider FROM gig_orders o JOIN users uc ON uc.id=o.customer_id JOIN users up ON up.id=o.provider_id WHERE o.status='disputed' ORDER BY o.disputed_at ASC LIMIT 100`).all();
  return c.json({ disputes: results });
});
adminGigRoutes.post('/orders/:id/resolve', async (c) => {
  const id = c.req.param('id')!; if (!UUID.test(id)) return bad(c);
  const b = z.object({ action: z.enum(['release', 'refund']), note: z.string().min(3).max(300) }).safeParse(await c.req.json().catch(() => null)); if (!b.success) return c.json({ error: 'Choose an action and write a short note' }, 400);
  const ok = b.data.action === 'release' ? await releaseOrder(c.env.DB, id, 'admin', b.data.note) : await refundOrder(c.env.DB, id, b.data.note);
  if (!ok) return c.json({ error: 'This order cannot be resolved now.' }, 409);
  await audit(c, `gig_order.${b.data.action}`, 'gig_order', id, { note: b.data.note });
  return c.json({ ok: true });
});
async function audit(c: any, action: string, type: string, id: string, detail: object) {
  await c.env.DB.prepare(`INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), c.get('user')!.id, action, type, id, JSON.stringify(detail), new Date().toISOString()).run();
}
