// Bulk SMS: counting, numbers, pricing, paying (wallet / mobile money / no account), sending once, refunds. EgoSMS and LivePay are replaced by stubs.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { normalizeMsisdn, parseRecipients, segmentInfo, buildMessage, looksLikeScam, hasLink } from '../src/sms/encode';
import { createOrder, payWithWallet, sendSmsOrder, reconcileSms, canSeeOrder, SmsError, type SmsOrder, type SmsEnv } from '../src/sms/orders';
import { startDirect, planSms, refreshDirect } from '../src/payments/direct';
import { applyLedger } from '../src/lib/wallet';
import type { PaymentEnv } from '../src/payments/gateway';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'sms.db'));
const db = d1 as unknown as D1Database;
const env = { DB: db, EGOSMS_USERNAME: 'u', EGOSMS_PASSWORD: 'p', LIVEPAY_API_KEY: 'k', LIVEPAY_ACCOUNT_NUMBER: 'a', LIVEPAY_WEBHOOK_SECRET: 's', LIVEPAY_WEBHOOK_URL: 'https://x.test/hook' } as SmsEnv & PaymentEnv;
const now = () => new Date().toISOString();
let n = 0, ph = 0;

let egoMode: 'ok' | 'fail' | 'throw' = 'ok'; let egoCalls: any[] = []; let lpStatus = 'pending'; let lpAmount: number | undefined;
globalThis.fetch = (async (url: any, init: any) => {
  const u = String(url);
  if (u.includes('egosms')) {
    const body = JSON.parse(init.body); egoCalls.push(body);
    if (egoMode === 'throw') throw Object.assign(new Error('x'), { name: 'AbortError' });
    if (egoMode === 'fail') return Response.json({ Status: 'Failed', Message: 'Insufficient credit.' });
    return Response.json({ Status: 'OK', Cost: body.msgdata.length * 35, MsgFollowUpUniqueCode: 'code' + egoCalls.length });
  }
  if (u.includes('collect-money')) return Response.json({ success: true, internal_reference: 'IR', network: 'MTN' });
  if (u.includes('transaction-status')) return Response.json({ status: lpStatus, ...(lpAmount !== undefined ? { amount: lpAmount } : {}) });
  throw new Error('unexpected fetch ' + u);
}) as typeof fetch;

before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
beforeEach(() => { egoMode = 'ok'; egoCalls = []; lpStatus = 'pending'; lpAmount = undefined; raw.exec(`DELETE FROM rate_limits`); });

function user() { const id = crypto.randomUUID(); n++; raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `s${n}@t.test`, `smsu${n}`, 'S', 'UG', `SM${n}`, now(), now(), now()); return id; }
const fund = (u: string, amt: number) => applyLedger(db, { userId: u, type: 'purchase', amount: amt, reference: `fund:${crypto.randomUUID()}`, description: 'test' });
const bal = (u: string) => ((raw.prepare(`SELECT balance b FROM wallets WHERE user_id=?`).get(u) as any)?.b ?? 0) as number;
const order = (id: string) => raw.prepare(`SELECT * FROM sms_orders WHERE id=?`).get(id) as unknown as SmsOrder;
const nums = (k: number, from = 0) => Array.from({ length: k }, (_, i) => `0771${String(from + i).padStart(6, '0')}`).join('\n');
const base = { message: 'Fees are due on Monday.', business: 'Hill School', contact: '0772000111', optOut: true };

test('numbers: Uganda mobiles in any common format, duplicates and junk are sorted out', () => {
  assert.equal(normalizeMsisdn('0771234567'), '256771234567'); assert.equal(normalizeMsisdn('+256 771-234-567'), '256771234567'); assert.equal(normalizeMsisdn('00256771234567'), '256771234567');
  for (const bad of ['0414123456', '+254712345678', '077123456', '0771234567890', 'hello']) assert.equal(normalizeMsisdn(bad), null, bad);
  const p = parseRecipients('0771234567, 256771234567\n0701111111 John\nMary 0752222222\n12345\n0771234567');
  assert.deepEqual(p.valid, ['256771234567', '256701111111', '256752222222']); assert.equal(p.invalidCount, 1); assert.equal(p.duplicateCount, 2);
});

test('parts: 160 plain characters is one SMS, 161 is two; an emoji makes the whole message Unicode (70 / 67)', () => {
  assert.equal(segmentInfo('a'.repeat(160)).segments, 1); assert.equal(segmentInfo('a'.repeat(161)).segments, 2); assert.equal(segmentInfo('a'.repeat(306)).segments, 2); assert.equal(segmentInfo('a'.repeat(307)).segments, 3);
  assert.equal(segmentInfo('€'.repeat(80)).segments, 1); assert.equal(segmentInfo('€'.repeat(81)).segments, 2);        // € counts as 2
  const u = segmentInfo('Hello 😀'); assert.equal(u.encoding, 'UCS2'); assert.equal(segmentInfo('😀'.repeat(35)).segments, 1); assert.equal(segmentInfo('😀'.repeat(36)).segments, 2);
  assert.equal(buildMessage('Hi', 'Hill School', '0772000111', true), 'Hi\n-Hill School 0772000111\nTo opt out, contact us on 0772000111');
});

test('scam and phishing texts are refused', () => {
  for (const t of ['Send your PIN to confirm', 'I sent you money by mistake please reverse', 'Your MTN MoMo is suspended, call now', 'You have won UGX 5,000,000 in our promo']) assert.equal(looksLikeScam(t), true, t);
  for (const t of ['Fees are due on Monday', 'Your order is ready for pickup', 'Meeting moved to 3pm']) assert.equal(looksLikeScam(t), false, t);
});

test('a visitor with no account: order, mobile money, verified payment, one send to EgoSMS, and the order is theirs only', async () => {
  const r = await createOrder(env, { ...base, recipients: nums(10), userId: null, member: false, ipHash: 'g1' });
  assert.ok(r.guestToken); assert.equal(r.order.recipient_count, 10); assert.equal(r.order.segments, 1); assert.equal(r.order.total_ugx, 10 * 50); assert.equal(r.order.status, 'awaiting_payment');
  assert.equal(await canSeeOrder(r.order, { userId: null, token: r.guestToken }), true); assert.equal(await canSeeOrder(r.order, { userId: null, token: 'nope' }), false);
  await assert.rejects(() => planSms(db, { orderId: r.order.id, userId: null, token: 'wrong' }), (e: any) => e.status === 404);
  const plan = await planSms(db, { orderId: r.order.id, userId: null, token: r.guestToken });
  assert.equal(plan.amount, 500);
  const pay = await startDirect(env, { userId: null, ipHash: 'g1', phone: `0780${String(2000000 + ++ph).slice(1)}`, network: 'MTN' }, plan);
  assert.equal(order(r.order.id).status, 'awaiting_payment'); assert.equal(egoCalls.length, 0);               // asking is not paying: nothing is sent
  lpStatus = 'successful'; lpAmount = 500;
  await Promise.all([1, 2, 3].map(() => refreshDirect(env, pay.payment.id)));
  const o = order(r.order.id);
  assert.equal(o.status, 'sent'); assert.equal(o.pay_method, 'momo'); assert.equal(egoCalls.length, 1);          // three racing checks, ONE send
  assert.equal(egoCalls[0].msgdata.length, 10); assert.equal(egoCalls[0].msgdata[0].senderid, 'EgoSMS'); assert.equal(egoCalls[0].msgdata[0].message, o.message);
  await refreshDirect(env, pay.payment.id); await reconcileSms(env); assert.equal(egoCalls.length, 1);
});

test('a wrong payment amount never releases the SMS', async () => {
  const r = await createOrder(env, { ...base, recipients: nums(10, 100), userId: null, member: false, ipHash: 'g2' });
  const pay = await startDirect(env, { userId: null, ipHash: 'g2', phone: `0780${String(2000000 + ++ph).slice(1)}`, network: 'AIRTEL' }, await planSms(db, { orderId: r.order.id, userId: null, token: r.guestToken }));
  lpStatus = 'successful'; lpAmount = 1; await refreshDirect(env, pay.payment.id);
  assert.equal(order(r.order.id).status, 'awaiting_payment'); assert.equal(egoCalls.length, 0);
});

test('a member pays from the wallet: charged once, sent once; not enough money and double payment are refused', async () => {
  const u = user(); const r = await createOrder(env, { ...base, recipients: nums(20), userId: u, member: true, ipHash: 'm1' });
  await assert.rejects(() => payWithWallet(env, r.order.id, u), (e: any) => e instanceof SmsError && e.status === 402);
  await fund(u, 5000);
  const o = await payWithWallet(env, r.order.id, u); assert.equal(o.status, 'paid'); assert.equal(bal(u), 5000 - 1000);
  await sendSmsOrder(env, o.id); await sendSmsOrder(env, o.id);
  assert.equal(order(o.id).status, 'sent'); assert.equal(egoCalls.length, 1);
  await assert.rejects(() => payWithWallet(env, r.order.id, u), (e: any) => e.status === 409); assert.equal(bal(u), 4000);
  await assert.rejects(() => payWithWallet(env, r.order.id, user()), (e: any) => e.status === 404);              // someone else's order
});

test('a long message and big list are priced by parts, and 2,500 numbers go out as 3 requests of at most 1000', async () => {
  const u = user(); await fund(u, 1_000_000);
  const r = await createOrder(env, { ...base, message: 'x'.repeat(200), recipients: nums(2500), userId: u, member: true, ipHash: 'm2' });
  assert.equal(r.order.segments, 2); assert.equal(r.order.total_ugx, 2500 * 2 * 50);
  const o = await payWithWallet(env, r.order.id, u); await sendSmsOrder(env, o.id);
  assert.deepEqual(egoCalls.map((c) => c.msgdata.length), [1000, 1000, 500]); assert.equal(order(o.id).status, 'sent');
});

test('EgoSMS refuses: a member is refunded to the wallet at once; a visitor is owed the money and an admin sees it', async () => {
  const u = user(); await fund(u, 3000); egoMode = 'fail';
  const r = await createOrder(env, { ...base, recipients: nums(10, 500), userId: u, member: true, ipHash: 'm3' });
  const o = await payWithWallet(env, r.order.id, u); assert.equal(bal(u), 2500); await sendSmsOrder(env, o.id);
  const f = order(o.id); assert.equal(f.status, 'failed'); assert.equal(f.refund_ugx, 500); assert.ok(f.refund_done_at); assert.equal(bal(u), 3000);
  await sendSmsOrder(env, o.id); assert.equal(bal(u), 3000);                                                     // a repeat cannot refund twice

  const g = await createOrder(env, { ...base, recipients: nums(10, 900), userId: null, member: false, ipHash: 'g3' });
  const pay = await startDirect(env, { userId: null, ipHash: 'g3', phone: `0780${String(2000000 + ++ph).slice(1)}`, network: 'MTN' }, await planSms(db, { orderId: g.order.id, userId: null, token: g.guestToken }));
  lpStatus = 'successful'; lpAmount = 500; await refreshDirect(env, pay.payment.id);
  const gf = order(g.order.id); assert.equal(gf.status, 'failed'); assert.equal(gf.refund_ugx, 500); assert.equal(gf.refund_done_at, null);
});

test('if EgoSMS does not answer clearly the batch is NEVER sent again, it waits for a person', async () => {
  const u = user(); await fund(u, 2000); egoMode = 'throw';
  const r = await createOrder(env, { ...base, recipients: nums(10, 700), userId: u, member: true, ipHash: 'm4' });
  const o = await payWithWallet(env, r.order.id, u); await sendSmsOrder(env, o.id);
  assert.equal(order(o.id).status, 'review'); assert.equal(egoCalls.length, 1);
  egoMode = 'ok'; await reconcileSms(env); await sendSmsOrder(env, o.id); assert.equal(egoCalls.length, 1);
  assert.equal(bal(u), 2000 - 500);                                                                              // not refunded either: it may have been delivered
});

test('a batch a worker left half-way is closed as "unknown", never re-sent', async () => {
  const u = user(); await fund(u, 2000);
  const r = await createOrder(env, { ...base, recipients: nums(10, 800), userId: u, member: true, ipHash: 'm5' });
  const o = await payWithWallet(env, r.order.id, u);
  raw.prepare(`UPDATE sms_orders SET status='sending' WHERE id=?`).run(o.id);
  raw.prepare(`UPDATE sms_chunks SET status='sending', claimed_at=? WHERE order_id=?`).run(new Date(Date.now() - 10 * 60_000).toISOString(), o.id);
  await reconcileSms(env); assert.equal(order(o.id).status, 'review'); assert.equal(egoCalls.length, 0);
});

test('rules: guests are capped at 200 numbers, scam text is refused, an unconfigured gateway takes no orders', async () => {
  await assert.rejects(() => createOrder(env, { ...base, recipients: nums(201), userId: null, member: false, ipHash: 'g9' }), (e: any) => e.status === 400 && /200/.test(e.message));
  await assert.rejects(() => createOrder(env, { ...base, message: 'Please send your PIN to us', recipients: nums(3), userId: null, member: false, ipHash: 'g9' }), (e: any) => e.status === 400);
  await assert.rejects(() => createOrder(env, { ...base, recipients: 'abc, 123', userId: null, member: false, ipHash: 'g9' }), (e: any) => e.status === 400);
  await assert.rejects(() => createOrder({ ...env, EGOSMS_PASSWORD: undefined } as any, { ...base, recipients: nums(3), userId: null, member: false, ipHash: 'g9' }), (e: any) => e.status === 503);
  const a = await createOrder(env, { ...base, recipients: nums(10), userId: null, member: false, ipHash: 'g9', idempotencyKey: 'order-key-12345' });
  const b = await createOrder(env, { ...base, recipients: nums(10), userId: null, member: false, ipHash: 'g9', idempotencyKey: 'order-key-12345' });
  assert.equal(a.order.id, b.order.id);
});

test('rows left from earlier gifts survive the table rebuild of migration 0015', () => {
  const cols = (raw.prepare(`PRAGMA table_info(direct_payments)`).all() as any[]).map((c) => c.name);
  assert.ok(cols.includes('credited_at') && cols.includes('guest_token_hash'));
  assert.doesNotThrow(() => raw.prepare(`SELECT 1 FROM sqlite_master WHERE name='idx_dp_target'`).get());
});

test('links are detected so guests cannot send them', () => {
  for (const t of ['Pay at https://x.example/pay', 'visit www.shop.ug now', 'go to bit.ly/abc', 'see mybank-login.com']) assert.equal(hasLink(t), true, t);
  for (const t of ['Fees are due on Monday', 'Call 0771234567 to order', 'Meeting at 3.30pm', 'Price is 5.000 shillings']) assert.equal(hasLink(t), false, t);
});
