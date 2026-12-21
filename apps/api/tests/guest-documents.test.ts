// Guest documents and stamps: pay by mobile money with no account, issued once, owned by the hidden guest account, checkable by code.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { GUEST_RECEIPT_USER } from '../src/receipts/service';
import { createGuestDocOrder, guestDocOrderOf, issueDocOrder, verifyAny } from '../src/docs/service';
import { planDocGuest, startDirect, refreshDirect } from '../src/payments/direct';
import type { PaymentEnv } from '../src/payments/gateway';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'guest-docs.db'));
const db = d1 as unknown as D1Database;
const env = { DB: db, LIVEPAY_API_KEY: 'k', LIVEPAY_ACCOUNT_NUMBER: 'a', LIVEPAY_WEBHOOK_SECRET: 's', LIVEPAY_WEBHOOK_URL: 'https://x.test/hook' } as unknown as PaymentEnv;
let lpStatus = 'pending'; let lpAmount: number | undefined;
globalThis.fetch = (async (url: any) => {
  const u = String(url);
  if (u.includes('collect-money')) return Response.json({ success: true, internal_reference: 'IR', network: 'MTN' });
  if (u.includes('transaction-status')) return Response.json({ status: lpStatus, ...(lpAmount !== undefined ? { amount: lpAmount } : {}) });
  throw new Error('unexpected fetch ' + u);
}) as typeof fetch;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
let ph = 0;
const phone = () => `0780${String(3000000 + ++ph).slice(1)}`;
const setPrice = (key: string, v: number) => raw.prepare(`INSERT INTO platform_settings (key,value,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key, String(v));

const invoice = { business: { name: 'Mama Joy Shop' }, customer: { name: 'John' }, currency: 'UGX', items: [{ name: 'Sugar 1kg', qty: 2, unit: 5000 }] };
const certificate = { business: { name: 'Kampala Coders' }, recipient: 'Aisha Nakato', certType: 'completion' };

async function payFor(kind: 'invoice' | 'certificate' | 'stamp' | 'quotation', data: unknown, amount: number) {
  lpStatus = 'pending'; lpAmount = undefined;
  const o = await createGuestDocOrder(db, kind, data, 'ip-' + kind); if ('error' in o) throw new Error('order: ' + o.error);
  const pay = await startDirect(env, { userId: null, ipHash: 'g-' + kind + ph, phone: phone(), network: 'MTN' }, await planDocGuest(db, { orderId: o.orderId, token: o.token }));
  lpStatus = 'successful'; lpAmount = amount;
  await Promise.all([1, 2, 3].map(() => refreshDirect(env as any, pay.payment.id)));
  return { o, pay };
}

test('free documents need no payment; bad details are refused', async () => {
  setPrice('doc_price_invoice_ugx', 0);
  assert.deepEqual(await createGuestDocOrder(db, 'invoice', invoice, 'ip'), { error: 'free' });
  setPrice('doc_price_invoice_ugx', 500);
  assert.deepEqual(await createGuestDocOrder(db, 'invoice', { business: { name: '' } }, 'ip'), { error: 'invalid' });
});

test('only the holder of the secret can open or pay for a guest document order', async () => {
  setPrice('doc_price_invoice_ugx', 500);
  const o = await createGuestDocOrder(db, 'invoice', invoice, 'ip'); if ('error' in o) throw new Error('no order');
  assert.ok(await guestDocOrderOf(db, o.orderId, o.token));
  assert.equal(await guestDocOrderOf(db, o.orderId, 'wrong-secret-value'), null);
  await assert.rejects(planDocGuest(db, { orderId: o.orderId, token: 'wrong-secret-value' }), /not found/i);
});

test('END TO END: a guest pays and gets one numbered invoice that anyone can verify', async () => {
  setPrice('doc_price_invoice_ugx', 500);
  const { o } = await payFor('invoice', invoice, 500);
  const r = await issueDocOrder(db, o.orderId); const again = await issueDocOrder(db, o.orderId);
  assert.equal(r.status, 'issued'); assert.ok(r.document);
  assert.equal(again.document?.id, r.document?.id);
  assert.equal((raw.prepare(`SELECT COUNT(*) n FROM documents WHERE id=?`).get(r.document!.id) as any).n, 1);
  assert.equal((raw.prepare(`SELECT user_id FROM documents WHERE id=?`).get(r.document!.id) as any).user_id, GUEST_RECEIPT_USER);
  assert.ok(await verifyAny(db, r.document!.code!, { fingerprint: '', ipHash: 'x' }));
});

test('a guest certificate is issued the same way', async () => {
  setPrice('doc_price_certificate_ugx', 700);
  const { o } = await payFor('certificate', certificate, 700);
  const r = await issueDocOrder(db, o.orderId);
  assert.equal(r.status, 'issued'); assert.equal(r.document?.kind, 'certificate');
});

test('paying for a stamp unlocks its download and makes no document', async () => {
  setPrice('doc_price_stamp_ugx', 500);
  const stamp = { shape: 'round', line1: 'MAMA JOY SHOP' };
  const made = await createGuestDocOrder(db, 'stamp', stamp, 'ip-stamp');
  if ('error' in made) throw new Error('stamp order: ' + made.error);
  lpStatus = 'pending'; lpAmount = undefined;
  const pay = await startDirect(env, { userId: null, ipHash: 'g-stamp', phone: phone(), network: 'AIRTEL' }, await planDocGuest(db, { orderId: made.orderId, token: made.token }));
  lpStatus = 'successful'; lpAmount = 500; await refreshDirect(env as any, pay.payment.id);
  const r = await issueDocOrder(db, made.orderId);
  assert.equal(r.status, 'issued'); assert.equal(r.stampUnlocked, true); assert.equal(r.document, undefined);
});

test('a wrong amount from the provider never issues a document', async () => {
  setPrice('doc_price_invoice_ugx', 500);
  const { o, pay } = await payFor('invoice', invoice, 100);
  assert.equal((raw.prepare(`SELECT status FROM doc_orders WHERE id=?`).get(o.orderId) as any).status, 'awaiting_payment');
  assert.equal((raw.prepare(`SELECT needs_review FROM direct_payments WHERE id=?`).get(pay.payment.id) as any).needs_review, 1);
});
