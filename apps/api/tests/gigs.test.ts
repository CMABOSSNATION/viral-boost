// Gigs: posting rules, negotiation (whose move it is, counter limit), escrow payment from wallet and mobile money, release, refund, dispute, auto-release.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import * as G from '../src/gigs/service';
import { applyLedger } from '../src/lib/wallet';
import { planGig, startDirect, refreshDirect } from '../src/payments/direct';
import type { PaymentEnv } from '../src/payments/gateway';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'gigs.db'));
const db = d1 as unknown as D1Database;
const env = { DB: db, LIVEPAY_API_KEY: 'k', LIVEPAY_ACCOUNT_NUMBER: 'a', LIVEPAY_WEBHOOK_SECRET: 's', LIVEPAY_WEBHOOK_URL: 'https://x.test/h' } as PaymentEnv;
const now = () => new Date().toISOString(); let n = 0, ph = 0;
let lpStatus = 'pending'; let lpAmount: number | undefined;
globalThis.fetch = (async (url: any) => {
  const u = String(url);
  if (u.includes('collect-money')) return Response.json({ success: true, internal_reference: 'IR', network: 'MTN' });
  if (u.includes('transaction-status')) return Response.json({ status: lpStatus, ...(lpAmount !== undefined ? { amount: lpAmount } : {}) });
  throw new Error('unexpected fetch ' + u);
}) as typeof fetch;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
beforeEach(() => { lpStatus = 'pending'; lpAmount = undefined; raw.exec(`DELETE FROM rate_limits`); });

function user() { const id = crypto.randomUUID(); n++; raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `g${n}@t.test`, `gig${n}`, 'G', 'UG', `GG${n}`, now(), now(), now()); return id; }
const fund = (u: string, a: number) => applyLedger(db, { userId: u, type: 'purchase', amount: a, reference: `fund:${crypto.randomUUID()}`, description: 't' });
const bal = (u: string) => ((raw.prepare(`SELECT balance b FROM wallets WHERE user_id=?`).get(u) as any)?.b ?? 0) as number;
const one = (sql: string, ...a: any[]) => raw.prepare(sql).get(...a) as any;
const good = { category: 'home_repair', title: 'Fix a leaking kitchen sink', description: 'The kitchen sink in my house in Entebbe leaks under the cabinet and needs a plumber this week.', location: 'Entebbe', budgetUgx: 30000 };
const phone = () => `0770${String(1000000 + ++ph).slice(1)}`;
async function setup(price = 20000) { const c = user(), p = user(); const g = await G.createGig(db, c, good); const offer = await G.createOffer(db, g.id, p, { priceUgx: price, message: 'I am a plumber with five years experience in Entebbe', phone: phone() }); return { c, p, g, offer }; }

test('posting: clear gigs only; scams, adult, banned services, contact details and bad budgets are refused', () => {
  const bad = (o: object) => assert.throws(() => G.validateGig({ ...good, ...o } as any), G.GigError);
  bad({ budgetUgx: 5000 }); bad({ budgetUgx: 9_000_000 }); bad({ category: 'plumber' }); bad({ title: 'abc' }); bad({ description: 'short' });
  bad({ description: 'Call me on 0771234567 and I will explain what I need done at my house this week' });
  bad({ description: 'Pay me first outside the site and then I will tell you what to repair at the house' });
  bad({ description: 'Need a doctor to write me a prescription at my house in Entebbe this week please' });
  bad({ description: 'Need adult content video shot at my house in Entebbe this week for payment' });
  bad({ description: 'Message me on WhatsApp to agree how to repair the sink at my house this week' }); bad({ deadline: '2020-01-01' });
  assert.doesNotThrow(() => G.validateGig(good));
});

test('negotiation: offer, counter, counter, accept: only the side whose move it is can accept; the price on the table is the price paid', async () => {
  const { c, p, offer } = await setup(20000);
  await assert.rejects(() => G.accept(db, offer, p), (e: any) => e.status === 409);                 // provider cannot accept their own offer
  await assert.rejects(() => G.counter(db, offer, p, { priceUgx: 18000 }), (e: any) => e.status === 409);   // not their move
  await G.counter(db, offer, c, { priceUgx: 15000, message: 'My budget is a bit lower' });
  await assert.rejects(() => G.accept(db, offer, c), (e: any) => e.status === 409);                 // customer cannot accept their own counter
  await G.counter(db, offer, p, { priceUgx: 17000 });
  await assert.rejects(() => G.counter(db, offer, p, { priceUgx: 16000 }), (e: any) => e.status === 409);
  const orderId = await G.accept(db, offer, c);
  const o = one(`SELECT * FROM gig_orders WHERE id=?`, orderId); assert.equal(o.price_ugx, 17000); assert.equal(o.commission_ugx, 1700); assert.equal(o.provider_amount_ugx, 15300); assert.equal(o.status, 'awaiting_payment');
  const t = await G.getThread(db, offer, p); assert.equal(t.messages.map((m) => m.kind).join(','), 'offer,counter,counter,system');
  await assert.rejects(() => G.getThread(db, offer, user()), (e: any) => e.status === 404);          // strangers cannot read it
});

test('at most 6 counters, then accept or decline; prices and texts are checked', async () => {
  const { c, p, offer } = await setup(20000);
  for (let i = 0; i < 6; i++) await G.counter(db, offer, i % 2 === 0 ? c : p, { priceUgx: 19000 - i * 500 });
  await assert.rejects(() => G.counter(db, offer, c, { priceUgx: 12000 }), (e: any) => /No more counter/.test(e.message));
  const s = await setup(20000);
  await assert.rejects(() => G.counter(db, s.offer, s.c, { priceUgx: 100 }), (e: any) => e.status === 400);
  await assert.rejects(() => G.counter(db, s.offer, s.c, { priceUgx: 20000 }), (e: any) => e.status === 400);
  await assert.rejects(() => G.chat(db, s.offer, s.c, 'call me on 0771234567'), (e: any) => e.status === 400);   // no phone numbers before payment
  await assert.rejects(() => G.createOffer(db, s.g.id, s.p, { priceUgx: 20000, message: 'I can do this job very well', phone: phone() }), (e: any) => e.status === 409);   // one offer each
  await assert.rejects(() => G.createOffer(db, s.g.id, s.c, { priceUgx: 20000, message: 'I can do this job very well', phone: phone() }), (e: any) => e.status === 400);   // not on your own gig
});

test('wallet payment: charged once, the gig is filled, other offers close, contact details unlock only now', async () => {
  const { c, p, g, offer } = await setup(20000); const other = user();
  const o2 = await G.createOffer(db, g.id, other, { priceUgx: 19000, message: 'I can start tomorrow morning', phone: phone() });
  const orderId = await G.accept(db, offer, c);
  assert.equal((await G.getOrderFor(db, orderId, c) && G.orderView((await G.getOrderFor(db, orderId, c))!, c)).contactPhone, null);       // not paid: no phone
  await assert.rejects(() => G.payWithWallet(db, orderId, c, '0771111111'), (e: any) => e.status === 402);
  await fund(c, 50000);
  await assert.rejects(() => G.payWithWallet(db, orderId, p, '0771111111'), (e: any) => e.status === 404);   // not your order
  await G.payWithWallet(db, orderId, c, '0771111111');
  assert.equal(bal(c), 30000); assert.equal(one(`SELECT status FROM gigs WHERE id=?`, g.id).status, 'filled'); assert.equal(one(`SELECT status FROM gig_offers WHERE id=?`, o2).status, 'closed');
  await assert.rejects(() => G.payWithWallet(db, orderId, c, '0771111111'), (e: any) => e.status === 409); assert.equal(bal(c), 30000);
  const v = G.orderView((await G.getOrderFor(db, orderId, c))!, c); const pv = G.orderView((await G.getOrderFor(db, orderId, p))!, p);
  assert.equal(v.status, 'paid'); assert.ok(v.contactPhone && v.contactPhone.startsWith('0770')); assert.equal(pv.contactPhone, '0771111111'); assert.equal(pv.youGetUgx, 18000); assert.equal(v.youGetUgx, undefined);
  assert.equal(one(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='gig_paid'`, p).c, 1);
  await G.chat(db, offer, c, 'My number is 0771111111');                                              // after payment contact details are fine
  await assert.rejects(() => G.accept(db, o2, other), (e: any) => e.status === 409);                  // the closed offer cannot start a second order
});

test('mobile money payment: verified by LivePay, order paid once, a wrong amount pays nothing', async () => {
  const { c, offer } = await setup(25000); const orderId = await G.accept(db, offer, c);
  const plan = await planGig(db, { orderId, userId: c }); assert.equal(plan.amount, 25000);
  await assert.rejects(() => planGig(db, { orderId, userId: user() }), (e: any) => e.status === 404);
  const pay = await startDirect(env, { userId: c, ipHash: 'ig1', phone: phone(), network: 'MTN' }, plan);
  assert.equal(one(`SELECT status FROM gig_orders WHERE id=?`, orderId).status, 'awaiting_payment');
  lpStatus = 'successful'; lpAmount = 1; await refreshDirect(env, pay.payment.id); assert.equal(one(`SELECT status FROM gig_orders WHERE id=?`, orderId).status, 'awaiting_payment');
  lpAmount = 25000; await Promise.all([1, 2, 3, 4].map(() => refreshDirect(env, pay.payment.id)));
  const o = one(`SELECT * FROM gig_orders WHERE id=?`, orderId); assert.equal(o.status, 'paid'); assert.equal(o.pay_method, 'momo'); assert.ok(o.customer_phone);
  assert.equal(one(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='gig_paid'`, c).c, 1);
});

test('delivery and confirmation: provider paid once, minus commission', async () => {
  const { c, p, offer } = await setup(20000); const orderId = await G.accept(db, offer, c); await fund(c, 20000); await G.payWithWallet(db, orderId, c, '0771111111');
  await assert.rejects(() => G.markDelivered(db, orderId, c), (e: any) => e.status === 409);       // only the provider
  await G.markDelivered(db, orderId, p); await assert.rejects(() => G.markDelivered(db, orderId, p), (e: any) => e.status === 409);
  await assert.rejects(() => G.confirmOrder(db, orderId, p), (e: any) => e.status === 404);        // only the customer
  await G.confirmOrder(db, orderId, c); await assert.rejects(() => G.confirmOrder(db, orderId, c), (e: any) => e.status === 409);
  assert.equal(bal(p), 18000); assert.equal(one(`SELECT COUNT(*) c FROM coin_transactions WHERE reference=?`, `gig:${orderId}`).c, 1);
  assert.equal(await G.releaseOrder(db, orderId, 'auto'), false); assert.equal(bal(p), 18000);
});

test('dispute: money stays held; the admin refunds the customer or pays the provider, once', async () => {
  const a = await setup(20000); const oa = await G.accept(db, a.offer, a.c); await fund(a.c, 20000); await G.payWithWallet(db, oa, a.c, '0771111111');
  await assert.rejects(() => G.disputeOrder(db, oa, a.c, 'no'), (e: any) => e.status === 400); await G.disputeOrder(db, oa, a.c, 'The sink still leaks after the visit');
  assert.equal(bal(a.p), 0); assert.equal(await G.refundOrder(db, oa, 'Work not done'), true); assert.equal(bal(a.c), 20000); assert.equal(bal(a.p), 0);
  assert.equal(await G.refundOrder(db, oa), false); assert.equal(await G.releaseOrder(db, oa, 'admin'), false); assert.equal(bal(a.c), 20000);
  const b = await setup(20000); const ob = await G.accept(db, b.offer, b.c); await fund(b.c, 20000); await G.payWithWallet(db, ob, b.c, '0771111111'); await G.disputeOrder(db, ob, b.c, 'I changed my mind about it');
  assert.equal(await G.releaseOrder(db, ob, 'admin', 'Work was done'), true); assert.equal(bal(b.p), 18000); assert.equal(bal(b.c), 0);
});

test('housekeeping: unanswered customers pay the provider after the wait; abandoned checkouts are cancelled and the gig stays open', async () => {
  const a = await setup(20000); const oa = await G.accept(db, a.offer, a.c); await fund(a.c, 20000); await G.payWithWallet(db, oa, a.c, '0771111111');
  raw.prepare(`UPDATE gig_orders SET auto_release_at=? WHERE id=?`).run(new Date(Date.now() - 1000).toISOString(), oa);
  const b = await setup(20000); const ob = await G.accept(db, b.offer, b.c);
  raw.prepare(`UPDATE gig_orders SET created_at=? WHERE id=?`).run(new Date(Date.now() - 25 * 3600_000).toISOString(), ob);
  await G.gigHousekeeping(db);
  assert.equal(one(`SELECT status FROM gig_orders WHERE id=?`, oa).status, 'completed'); assert.equal(bal(a.p), 18000);
  assert.equal(one(`SELECT status FROM gig_orders WHERE id=?`, ob).status, 'cancelled'); assert.equal(one(`SELECT status FROM gig_offers WHERE id=?`, b.offer).status, 'closed'); assert.equal(one(`SELECT status FROM gigs WHERE id=?`, b.g.id).status, 'open');
});

test('one live order per gig, three reports hide a gig, closing is refused while a payment is pending', async () => {
  const c = user(), p1 = user(), p2 = user(); const g = await G.createGig(db, c, good);
  const o1 = await G.createOffer(db, g.id, p1, { priceUgx: 20000, message: 'I can do it tomorrow morning', phone: phone() }); const o2 = await G.createOffer(db, g.id, p2, { priceUgx: 21000, message: 'I can do it today in the evening', phone: phone() });
  await G.accept(db, o1, c); await assert.rejects(() => G.accept(db, o2, c), (e: any) => e.status === 409);
  await assert.rejects(() => G.closeGig(db, g.id, c), (e: any) => e.status === 409);
  const g2 = await G.createGig(db, user(), good); for (let i = 0; i < 3; i++) await G.reportGig(db, g2.id, user(), 'spam');
  assert.equal(one(`SELECT status FROM gigs WHERE id=?`, g2.id).status, 'hidden'); assert.equal(await G.getGig(db, g2.id, null), null);
  assert.ok((await G.listGigs(db, { page: 0 })).gigs.length >= 1);
});
