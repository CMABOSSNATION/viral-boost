// Receipts: exact arithmetic, numbering, the admin-set price, voiding, public verification and reports.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { compute, createReceipt, getReceipt, inputSchema, listReceipts, report, verifyReceipt, voidReceipt, cleanDay, receiptPrice } from '../src/receipts/service';
import { moneyBalance, applyMoney } from '../src/lib/money';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'receipts.db'));
const db = d1 as unknown as D1Database;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
let n = 0;
function user() { const id = crypto.randomUUID(); n++; raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `r${n}@t.test`, `rcpt${n}`, 'R', 'UG', `RR${n}`, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()); return id; }
const input = (over: Record<string, unknown> = {}) => inputSchema.parse({ business: { name: 'Mama Joy Shop', phone: '0700000000' }, currency: 'UGX', items: [{ name: 'Sugar 1kg', qty: 2, unit: 5000 }, { name: 'Soap', qty: 1, unit: 2500 }], ...over });

test('totals are exact whole numbers: discount, tax exclusive and inclusive, change and balance', () => {
  const base = { items: [{ name: 'a', qty: 3, unit: 3333 }], discount: { type: 'amount' as const, value: 0 }, taxRate: 18, taxMode: 'none' as const };
  assert.equal(compute(base).subtotal, 9999);
  const ex = compute({ ...base, taxMode: 'exclusive', discount: { type: 'percent', value: 10 } });
  assert.deepEqual([ex.subtotal, ex.discount, ex.tax, ex.total], [9999, 1000, 1620, 10619]);
  const inc = compute({ items: [{ name: 'b', qty: 1, unit: 11800 }], discount: { type: 'amount', value: 0 }, taxRate: 18, taxMode: 'inclusive' });
  assert.deepEqual([inc.tax, inc.total], [1800, 11800]);
  assert.equal(compute({ ...base, paid: 12000 }).changeDue, 2001); assert.equal(compute({ ...base, paid: 5000 }).balance, 4999); assert.equal(compute(base).balance, 0);
  assert.equal(compute({ ...base, items: [{ name: 'c', qty: 1.5, unit: 3333 }] }).subtotal, 5000);
  assert.equal(compute({ ...base, discount: { type: 'amount', value: 999999 } }).total, 0);                  // a discount can never push the bill below zero
});

test('the form is validated: no empty receipts, no negative prices, no unknown currencies, no hostile logos', () => {
  assert.ok(inputSchema.safeParse({ business: { name: 'X' }, currency: 'UGX', items: [{ name: 'a', qty: 1, unit: 100 }] }).success);
  for (const bad of [{ items: [] }, { items: [{ name: 'a', qty: 1, unit: -5 }] }, { items: [{ name: 'a', qty: 0, unit: 5 }] }, { currency: 'XYZ' }, { prefix: 'a b!' }, { business: { name: '' } }, { business: { name: 'X', logo: 'javascript:alert(1)' } }, { business: { name: 'X', logo: 'data:image/svg+xml;base64,AAAA' } }])
    assert.ok(!inputSchema.safeParse({ business: { name: 'X' }, currency: 'UGX', items: [{ name: 'a', qty: 1, unit: 100 }], ...bad }).success, JSON.stringify(bad));
  assert.ok(inputSchema.safeParse({ business: { name: 'X', logo: 'data:image/png;base64,iVBORw0KGgo=' }, currency: 'USD', items: [{ name: 'a', qty: 1, unit: 100 }] }).success);
});

test('stamp, signature and signatory are accepted as small pictures and text, and oversized or non-image data is refused', () => {
  const tiny = 'data:image/png;base64,iVBORw0KGgo=';
  const ok = inputSchema.safeParse({ business: { name: 'X', logo: tiny, stamp: tiny, signature: tiny, signatory: 'J. Okello', signatoryTitle: 'Manager' }, currency: 'UGX', items: [{ name: 'a', qty: 1, unit: 100 }] });
  assert.ok(ok.success);
  for (const bad of [{ stamp: 'data:image/png;base64,' + 'A'.repeat(16_100) }, { signature: 'data:image/png;base64,' + 'A'.repeat(12_100) }, { stamp: 'https://evil.example/s.png' }, { signature: 'data:text/html;base64,PGI+' }])
    assert.ok(!inputSchema.safeParse({ business: { name: 'X', ...bad }, currency: 'UGX', items: [{ name: 'a', qty: 1, unit: 100 }] }).success, Object.keys(bad)[0]);
});

test('saved receipts get their own sequential numbers per business owner, and totals come from the server', async () => {
  const a = user(), b = user();
  const r1 = await createReceipt(db, a, input()); const r2 = await createReceipt(db, a, { ...input(), total: 1 } as any); const rb = await createReceipt(db, b, input({ prefix: 'INV-' }));
  assert.ok('receipt' in r1 && 'receipt' in r2 && 'receipt' in rb);
  if ('receipt' in r1 && 'receipt' in r2 && 'receipt' in rb) {
    assert.equal(r1.receipt.number, 'RC-00001'); assert.equal(r2.receipt.number, 'RC-00002'); assert.equal(rb.receipt.number, 'INV-00001');
    assert.equal(r1.receipt.total, 12500); assert.equal(r2.receipt.total, 12500); assert.match(r1.receipt.code, /^[A-Z2-9]{10}$/); assert.equal(r1.receipt.fingerprint.length, 12);
    assert.equal((await getReceipt(db, a, r1.receipt.id))!.number, 'RC-00001'); assert.equal(await getReceipt(db, b, r1.receipt.id), null);   // nobody else can open it
  }
});

test('the receipt price is the admin setting: 0 is free; when set, it is taken from the wallet once; without funds nothing is saved or numbered', async () => {
  const u = user();
  assert.equal(await receiptPrice(db), 0);
  raw.prepare(`UPDATE platform_settings SET value='500' WHERE key='receipt_price_ugx'`).run();
  assert.equal(await receiptPrice(db), 500);
  const poor = await createReceipt(db, u, input()); assert.ok('error' in poor && poor.needed === 500 && poor.balance === 0);
  assert.equal(raw.prepare(`SELECT COUNT(*) c FROM receipts WHERE user_id=?`).get(u)!.c, 0); assert.equal(raw.prepare(`SELECT COUNT(*) c FROM receipt_counters WHERE user_id=?`).get(u)!.c, 0);
  await applyMoney(db, { userId: u, amount: 1200, type: 'gift', reference: `t:${u}`, description: 'test top-up' });
  const ok = await createReceipt(db, u, input()); assert.ok('receipt' in ok);
  if ('receipt' in ok) { assert.equal(ok.receipt.feeUgx, 500); assert.equal(ok.receipt.number, 'RC-00001'); }
  assert.equal(await moneyBalance(db, u), 700);
  raw.prepare(`UPDATE platform_settings SET value='0' WHERE key='receipt_price_ugx'`).run();
  const free = await createReceipt(db, u, input()); assert.ok('receipt' in free); assert.equal(await moneyBalance(db, u), 700);
});

test('voiding keeps the receipt and its number, needs the owner, and happens once', async () => {
  const a = user(), b = user(); const r = await createReceipt(db, a, input()); assert.ok('receipt' in r); if (!('receipt' in r)) return;
  assert.equal(await voidReceipt(db, b, r.receipt.id, 'not mine'), false);
  assert.equal(await voidReceipt(db, a, r.receipt.id, 'Customer returned goods'), true); assert.equal(await voidReceipt(db, a, r.receipt.id, 'again'), false);
  const v = (await getReceipt(db, a, r.receipt.id))!; assert.equal(v.status, 'void'); assert.equal(v.voidReason, 'Customer returned goods'); assert.equal(v.number, r.receipt.number);
});

test('public verification shows the headline facts only: never the customer or the items', async () => {
  const a = user(); const tiny = 'data:image/png;base64,iVBORw0KGgo=';
  const r = await createReceipt(db, a, input({ business: { name: 'Mama Joy Shop', phone: '0700000000', stamp: tiny, signature: tiny, signatory: 'Joy N.' }, customer: { name: 'Secret Customer', phone: '0755000000' } })); assert.ok('receipt' in r); if (!('receipt' in r)) return;
  const v = (await verifyReceipt(db, r.receipt.code))!; assert.equal(v.valid, true); assert.equal(v.businessName, 'Mama Joy Shop'); assert.equal(v.total, 12500); assert.equal(v.status, 'issued');
  assert.equal(v.stamp, tiny); assert.equal(v.signatory, 'Joy N.');                                       // the printed stamp and signature, for comparing paper with record
  assert.ok(!JSON.stringify(v).includes('Secret') && !JSON.stringify(v).includes('Sugar') && !JSON.stringify(v).includes('0755'));
  assert.equal(await verifyReceipt(db, 'ZZZZZZZZZZ'), null); assert.equal(await verifyReceipt(db, "x' OR 1=1 --"), null);
});

test('history search and filters only see your own receipts; reports skip voided ones and group days in East Africa time', async () => {
  const a = user(), b = user();
  const r1 = await createReceipt(db, a, input({ customer: { name: 'Akello Grace' }, method: 'mtn_momo' })); const r2 = await createReceipt(db, a, input({ method: 'cash' })); await createReceipt(db, b, input());
  assert.ok('receipt' in r1 && 'receipt' in r2); if (!('receipt' in r1) || !('receipt' in r2)) return;
  raw.prepare(`UPDATE receipts SET issued_at='2026-12-01T22:00:00.000Z' WHERE id=?`).run(r1.receipt.id); raw.prepare(`UPDATE receipts SET issued_at='2026-12-02T08:00:00.000Z' WHERE id=?`).run(r2.receipt.id);
  assert.equal((await listReceipts(db, a, { page: 1 })).items.length, 2); assert.equal((await listReceipts(db, a, { q: 'akello', page: 1 })).items.length, 1); assert.equal((await listReceipts(db, a, { q: "%' OR 1=1", page: 1 })).items.length, 0);
  assert.equal((await listReceipts(db, a, { from: '2026-12-02', to: '2026-12-02', page: 1 })).items.length, 1);
  const rep = (await report(db, a, '2026-12-01', '2026-12-03')).UGX; assert.equal(rep.count, 2); assert.equal(rep.sales, 25000); assert.deepEqual(rep.byDay, { '2026-12-02': 25000 });   // 22:00 UTC on the 1st is already the 2nd in Kampala
  assert.equal(rep.byMethod.mtn_momo.total, 12500); assert.equal(rep.topItems[0].name, 'Sugar 1kg'); assert.equal(rep.topItems[0].qty, 4);
  await voidReceipt(db, a, r2.receipt.id, 'mistake'); const rep2 = (await report(db, a, '2026-12-01', '2026-12-03')).UGX; assert.equal(rep2.count, 1); assert.equal(rep2.voided, 1); assert.equal(rep2.sales, 12500);
});

test('date filters accept only real dates', () => { assert.equal(cleanDay('2026-12-16'), '2026-12-16'); for (const x of ['2026-13-40', 'yesterday', '', undefined, "2026-12-16' OR 1=1"]) assert.equal(cleanDay(x), null); });
