// Guest receipts: a person with no account orders, pays by mobile money, and gets one numbered receipt. Nobody else can open their order.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { GUEST_RECEIPT_USER, createGuestOrder, guestOrderOf, inputSchema, issueOrder, verifyReceipt } from '../src/receipts/service';
import { planReceiptGuest } from '../src/payments/direct';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'guest-receipts.db'));
const db = d1 as unknown as D1Database;
const price = (p: number) => raw.prepare(`UPDATE platform_settings SET value=? WHERE key='receipt_price_ugx'`).run(String(p));
const input = () => inputSchema.parse({ business: { name: 'Mama Joy Shop', phone: '0700000000' }, currency: 'UGX', items: [{ name: 'Sugar 1kg', qty: 2, unit: 5000 }] });
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

test('the hidden guest account exists and nobody can sign in to it', () => {
  const u = raw.prepare(`SELECT status, password_hash FROM users WHERE id=?`).get(GUEST_RECEIPT_USER) as any;
  assert.equal(u.status, 'suspended'); assert.ok(!u.password_hash);
});

test('when receipts are free there is nothing to pay for', async () => {
  price(0);
  assert.deepEqual(await createGuestOrder(db, input(), 'iphash'), { error: 'free' });
});

test('only the holder of the secret can open or pay for a guest order', async () => {
  price(500);
  const o = await createGuestOrder(db, input(), 'iphash'); assert.ok(!('error' in o));
  if ('error' in o) return;
  assert.equal(o.amountUgx, 500);
  assert.ok(await guestOrderOf(db, o.orderId, o.token));
  assert.equal(await guestOrderOf(db, o.orderId, 'wrong-secret-value'), null);
  assert.equal(await guestOrderOf(db, o.orderId, undefined), null);
  await assert.rejects(planReceiptGuest(db, { orderId: o.orderId, token: 'wrong-secret-value' }), /not found/i);
  assert.equal((await planReceiptGuest(db, { orderId: o.orderId, token: o.token })).amount, 500);
});

test('an account order cannot be opened as a guest order', async () => {
  const id = crypto.randomUUID(); const uid = crypto.randomUUID(); const now = new Date().toISOString();
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`).run(uid, 'm@t.test', 'm1', 'M', 'UG', 'GRM1', now, now);
  raw.prepare(`INSERT INTO receipt_orders (id,user_id,input,amount_ugx,status,expires_at,created_at) VALUES (?,?,?,?, 'awaiting_payment', ?,?)`).run(id, uid, JSON.stringify(input()), 500, new Date(Date.now() + 600_000).toISOString(), now);
  assert.equal(await guestOrderOf(db, id, 'anything-at-all-here'), null);
});

test('a paid guest order issues one numbered receipt, once, that anyone can verify', async () => {
  price(500);
  const o = await createGuestOrder(db, input(), 'iphash'); if ('error' in o) throw new Error('no order');
  assert.equal((await issueOrder(db, o.orderId)).status, 'awaiting_payment');          // not paid: nothing issued
  raw.prepare(`UPDATE receipt_orders SET status='paid' WHERE id=?`).run(o.orderId);
  const a = await issueOrder(db, o.orderId); const b = await issueOrder(db, o.orderId);
  assert.equal(a.status, 'issued'); assert.ok(a.receipt);
  assert.equal(b.receipt?.id, a.receipt?.id);                                           // asking again never makes a second receipt
  assert.equal((raw.prepare(`SELECT COUNT(*) n FROM receipts WHERE order_id=?`).get(o.orderId) as any).n, 1);
  assert.equal((raw.prepare(`SELECT user_id FROM receipts WHERE id=?`).get(a.receipt!.id) as any).user_id, GUEST_RECEIPT_USER);
  assert.ok(await verifyReceipt(db, a.receipt!.code));
});
