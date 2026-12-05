// Marketplace money rules, run against the real SQL and migrations (same adapter the Termux dev server uses).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { fulfillOrderPayment, releaseOrder, refundOrder, releaseDueOrders, ORDER_PLAN_ID } from '../src/market/orders';
import { applyMoney, moneyBalance } from '../src/lib/money';
import { sendGift } from '../src/market/gifts';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'orders.db'));
const db = d1 as unknown as D1Database;
const now = () => new Date().toISOString();
let n = 0;

before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

function user(name: string) {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `ORD${n}${name}`, now(), now(), now());
  return id;
}
function listing(owner: string) {
  const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO listings (id,owner_id,title,description,price_ugx,category,condition,location,phone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, owner, 'Phone', 'A good phone for sale here', 10000, 'Other', 'used', 'Kampala', '256700000000', now(), now());
  return id;
}
/** An order waiting for payment, with its pending LivePay payment (price 10,000, commission 700). */
function order(listingId: string, buyer: string, seller: string) {
  const id = crypto.randomUUID(), pid = crypto.randomUUID();
  raw.prepare(`INSERT INTO payments (id,user_id,kind,plan_id,package_name,provider,reference,amount_ugx,coins,currency,network,phone,status,expires_at,created_at,updated_at)
               VALUES (?,?,'subscription',?,?,'livepay',?,10000,0,'UGX','MTN','0700000000','pending',?,?,?)`)
    .run(pid, buyer, ORDER_PLAN_ID, 'Order: Phone', 'REF' + pid.replace(/-/g, '').slice(0, 20), now(), now(), now());
  raw.prepare(`INSERT INTO orders (id,listing_id,buyer_id,seller_id,title,price_ugx,commission_ugx,seller_amount_ugx,payment_id,buyer_phone,delivery_note,created_at)
               VALUES (?,?,?,?,?,10000,700,9300,?,?,?,?)`).run(id, listingId, buyer, seller, 'Phone', pid, '0700000000', 'Ntinda', now());
  return { id, pid, buyer };
}
const pay = (o: { pid: string; buyer: string }) => fulfillOrderPayment(db, { id: o.pid, user_id: o.buyer, amount_ugx: 10000 }, 'Success');
const orderStatus = (id: string) => (raw.prepare(`SELECT status s FROM orders WHERE id=?`).get(id) as any).s as string;
const listingStatus = (id: string) => (raw.prepare(`SELECT status s FROM listings WHERE id=?`).get(id) as any).s as string;

test('a verified payment holds the money: order is paid, item is sold, seller is not paid yet, repeating is harmless', async () => {
  const seller = user('seller'), buyer = user('buyer'); const l = listing(seller); const o = order(l, buyer, seller);
  assert.equal(await pay(o), 'paid');
  assert.equal(orderStatus(o.id), 'paid');
  assert.equal(listingStatus(l), 'sold');
  assert.equal(await pay(o), 'already');
  assert.equal(await moneyBalance(db, seller), 0);
});

test('releasing pays the seller once, after commission', async () => {
  const seller = user('seller'), buyer = user('buyer'); const l = listing(seller); const o = order(l, buyer, seller);
  await pay(o);
  assert.equal(await releaseOrder(db, o.id, 'buyer'), true);
  assert.equal(await moneyBalance(db, seller), 9300);
  assert.equal(await releaseOrder(db, o.id, 'buyer'), false);
  assert.equal(await releaseOrder(db, o.id, 'auto'), false);
  assert.equal(await moneyBalance(db, seller), 9300);
  assert.equal(orderStatus(o.id), 'completed');
});

test('a buyer who paid for an item that was already sold is refunded inside the app', async () => {
  const seller = user('seller'), b1 = user('buyer'), b2 = user('buyer'); const l = listing(seller);
  const first = order(l, b1, seller), second = order(l, b2, seller);
  assert.equal(await pay(first), 'paid');
  assert.equal(await pay(second), 'refunded');
  assert.equal(orderStatus(second.id), 'refunded');
  assert.equal(await moneyBalance(db, b2), 10000);
  assert.equal(await pay(second), 'already');
  assert.equal(await moneyBalance(db, b2), 10000);
});

test('dispute then refund returns the money to the buyer and puts the item back on sale', async () => {
  const seller = user('seller'), buyer = user('buyer'); const l = listing(seller); const o = order(l, buyer, seller);
  await pay(o);
  raw.prepare(`UPDATE orders SET status='disputed' WHERE id=?`).run(o.id);
  assert.equal(await refundOrder(db, o.id, 'item not as described'), true);
  assert.equal(await moneyBalance(db, buyer), 10000);
  assert.equal(await moneyBalance(db, seller), 0);
  assert.equal(listingStatus(l), 'active');
  assert.equal(await refundOrder(db, o.id), false);
  assert.equal(await releaseOrder(db, o.id, 'admin'), false);
  assert.equal(await moneyBalance(db, buyer), 10000);
});

test('the earnings wallet can never go below zero and every entry applies once', async () => {
  const u = user('member');
  assert.equal(await applyMoney(db, { userId: u, amount: 5000, type: 'adjustment', reference: `adj:${u}`, description: 'test' }), 'applied');
  assert.equal(await applyMoney(db, { userId: u, amount: -6000, type: 'withdrawal', reference: `w1:${u}`, description: 'too much' }), 'insufficient');
  assert.equal(await applyMoney(db, { userId: u, amount: -5000, type: 'withdrawal', reference: `w2:${u}`, description: 'all' }), 'applied');
  assert.equal(await applyMoney(db, { userId: u, amount: -5000, type: 'withdrawal', reference: `w2:${u}`, description: 'again' }), 'duplicate');
  assert.equal(await moneyBalance(db, u), 0);
});

test('auto-release pays the seller when the buyer never answers', async () => {
  const seller = user('seller'), buyer = user('buyer'); const l = listing(seller); const o = order(l, buyer, seller);
  await pay(o);
  raw.prepare(`UPDATE orders SET auto_release_at=? WHERE id=?`).run(new Date(Date.now() - 60_000).toISOString(), o.id);
  await releaseDueOrders(db);
  assert.equal(orderStatus(o.id), 'completed');
  assert.equal(await moneyBalance(db, seller), 9300);
});

test('a gift moves money from the fan to the artist after commission, once, and only with enough balance', async () => {
  const artist = user('artist'), fan = user('fan'); const tid = crypto.randomUUID();
  raw.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(tid, artist, 'Song', 'Star', 'Pop', 'music/x.mp3', 'audio/mpeg', 1000, now(), now());
  assert.deepEqual(await sendGift(db, { trackId: tid, fromUserId: fan, amount: 5000, commissionPercent: 10 }), { ok: false, code: 'insufficient' });
  await applyMoney(db, { userId: fan, amount: 8000, type: 'adjustment', reference: `top:${fan}`, description: 'test top-up' });
  const r = await sendGift(db, { trackId: tid, fromUserId: fan, amount: 5000, commissionPercent: 10 });
  assert.equal(r.ok, true);
  assert.equal(await moneyBalance(db, fan), 3000);
  assert.equal(await moneyBalance(db, artist), 4500);
  assert.deepEqual(await sendGift(db, { trackId: tid, fromUserId: artist, amount: 1000, commissionPercent: 10 }), { ok: false, code: 'own' });
  assert.equal(await moneyBalance(db, artist), 4500);
});
