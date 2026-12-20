// Documents: numbering, the free trial and wallet charge (never charged for a failed generation), verification states, integrity, quotation to invoice, revocation, bulk certificates, stamps.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { moneyBalance, applyMoney } from '../src/lib/money';
import {
  adminList, adminStats, buildCertificate, buildInvoice, buildQuotation, convertQuotation, docBilling, getDocument, issueCertificates, issueDocument, listDocuments, listStamps, revokeDocument,
  saveStamp, unlockStamp, setInvoicePayment, setQuotationAnswer, templateAllowed, verifyAny, verifyDocument, documentChecks, MAX_STAMPS, addDays, todayEat, type Spec,
} from '../src/docs/service';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'docs.db'));
const db = d1 as unknown as D1Database;
const set = (k: string, v: unknown) => raw.prepare(`UPDATE platform_settings SET value=? WHERE key=?`).run(JSON.stringify(v), k);
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
let n = 0;
function user() { const id = crypto.randomUUID(); n++; const t = new Date().toISOString(); raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `d${n}@t.test`, `docu${n}`, 'D', 'UG', `DD${n}`, t, t, t); return id; }
const fund = (u: string, amount: number) => applyMoney(db, { userId: u, amount, type: 'gift', reference: `f:${u}:${Math.random()}`, description: 'test top-up' });
const biz = { name: 'Mama Joy Traders', address: 'Entebbe', phone: '0700000000', signatory: 'J. Okello', signatoryTitle: 'Director' };
const sale = (over: Record<string, unknown> = {}) => ({ business: biz, customer: { name: 'Acme Ltd' }, currency: 'UGX', items: [{ name: 'Sugar', qty: 2, unit: 5000 }, { name: 'Soap', qty: 1, unit: 2500, detail: 'Bar' }], discount: { type: 'amount', value: 0 }, taxRate: 18, taxMode: 'exclusive', template: 'doc-classic', ...over }) as any;
const invoice = (over = {}) => buildInvoice({ ...sale(), prefix: 'INV-', ...over });
const quotation = (over = {}) => buildQuotation({ ...sale(), prefix: 'QUO-', validDays: 30, ...over });
const cert = (over = {}) => buildCertificate({ business: { name: 'Entebbe Academy' }, certType: 'completion', signatories: [], template: 'cert-classic', prefix: 'CERT-', recipient: 'Amina Nakato', ...over } as any);
const ok = async (p: ReturnType<typeof issueDocument>) => { const r = await p; if ('error' in r) throw new Error('expected a document, got ' + r.error); return r; };

test('a fresh database ships with ONE free document of each kind, UGX 500 each, a UGX 500 stamp download and no template switched off', async () => {
  const get = (k: string) => JSON.parse((raw.prepare(`SELECT value FROM platform_settings WHERE key=?`).get(k) as any).value);
  assert.equal(get('doc_free_trial'), 1); assert.equal(get('doc_price_stamp_ugx'), 500); assert.equal(get('doc_price_invoice_ugx'), 500); assert.equal(get('doc_price_quotation_ugx'), 500); assert.equal(get('doc_price_certificate_ugx'), 500); assert.deepEqual(get('doc_disabled_templates'), []);
  set('doc_free_trial', 3);   // the other tests need a bigger allowance; the per-kind rule has its own test below
});

test('totals come from the server and numbering is per owner and per kind', async () => {
  const a = user(), b = user();
  const i1 = await ok(issueDocument(db, a, invoice({}), {})); const i2 = await ok(issueDocument(db, a, invoice({}), {})); const q1 = await ok(issueDocument(db, a, quotation(), {})); const ib = await ok(issueDocument(db, b, invoice({}), {}));
  assert.deepEqual([i1.doc.number, i2.doc.number, q1.doc.number, ib.doc.number], ['INV-00001', 'INV-00002', 'QUO-00001', 'INV-00001']);
  assert.deepEqual([i1.doc.subtotal, i1.doc.tax, i1.doc.total, i1.doc.balance], [12500, 2250, 14750, 14750]);
  assert.match(i1.doc.code, /^[A-Z2-9]{12}$/); assert.equal(i1.doc.fingerprint.length, 12); assert.equal(i1.doc.workflow, 'unpaid');
  assert.equal(await getDocument(db, b, i1.doc.id), null);                                   // nobody else can open it
  assert.equal(q1.doc.validUntil, addDays(todayEat(), 30)); assert.equal(q1.doc.workflow, 'open');
});

test('one free document of EACH kind, then the wallet pays; the balance is checked before anything is made', async () => {
  set('doc_free_trial', 1); const u = user();
  for (const sp of [invoice(), quotation(), cert()]) assert.equal((await ok(issueDocument(db, u, sp, {}))).billing.kind, 'trial');   // the free invoice does not use up the free quotation or certificate
  const b = await docBilling(db, u, false); assert.deepEqual(b.trialLeft, { invoice: 0, quotation: 0, certificate: 0 }); assert.equal(b.trialTotal, 1);
  const broke = await issueDocument(db, u, invoice(), {});
  assert.ok('error' in broke && broke.error === 'insufficient' && broke.needed === 500);
  assert.equal((await listDocuments(db, u, { page: 1 })).items.length, 3);                    // nothing was created
  assert.equal((raw.prepare(`SELECT last FROM doc_counters WHERE user_id=? AND kind='invoice'`).get(u) as any).last, 1);   // and no number was used up
  await fund(u, 1200);
  const paid = await ok(issueDocument(db, u, invoice(), {})); assert.equal(paid.billing.kind, 'wallet'); assert.equal(paid.billing.feeUgx, 500); assert.equal(await moneyBalance(db, u), 700);
  assert.equal((raw.prepare(`SELECT COUNT(*) n FROM coin_transactions WHERE user_id=? AND reference=?`).get(u, `doc:${paid.doc.id}`) as any).n, 1);   // one visible history entry
  const two = user(); assert.equal((await ok(issueDocument(db, two, quotation(), {}))).billing.kind, 'trial'); assert.deepEqual((await docBilling(db, two, false)).trialLeft, { invoice: 1, quotation: 0, certificate: 1 });
  set('doc_free_trial', 3);
});

test('a stamp is free to design and see; downloading it is unlocked by paying once for that exact design', async () => {
  const u = user(); const cfg = { shape: 'round', line1: 'Mama Joy', line2: '', center: ['PAID'], color: '#1e3a8a', font: 'sans', border: 'double', star: true, tilt: 0, template: 'stamp-general' } as any;
  const s: any = await saveStamp(db, u, 'Main', cfg); assert.equal(s.stamp.unlocked, false); assert.equal((await listStamps(db, u))[0].unlocked, false);
  const poor: any = await unlockStamp(db, u, s.stamp.id, false); assert.equal(poor.error, 'insufficient'); assert.equal(poor.needed, 500); assert.equal(await moneyBalance(db, u), 0);
  await fund(u, 800);
  const paid: any = await unlockStamp(db, u, s.stamp.id, false); assert.equal(paid.feeUgx, 500); assert.equal(await moneyBalance(db, u), 300); assert.equal((await listStamps(db, u))[0].unlocked, true);
  assert.equal(((await unlockStamp(db, u, s.stamp.id, false)) as any).feeUgx, 0); assert.equal(await moneyBalance(db, u), 300);   // paying again for the same design is not asked
  const edited: any = await saveStamp(db, u, 'Main', { ...cfg, color: '#b91c1c' }, s.stamp.id); assert.equal(edited.stamp.unlocked, false); assert.equal((await listStamps(db, u))[0].unlocked, false);   // a changed design is locked again
  assert.equal(((await unlockStamp(db, user(), s.stamp.id, false)) as any).error, 'missing');   // somebody else's stamp
  const adm = user(); const a: any = await saveStamp(db, adm, 'A', cfg); assert.equal(((await unlockStamp(db, adm, a.stamp.id, true)) as any).feeUgx, 0);
  set('doc_price_stamp_ugx', 0); const f: any = await saveStamp(db, user(), 'F', cfg); assert.equal(((await unlockStamp(db, (raw.prepare(`SELECT user_id FROM doc_stamps WHERE id=?`).get(f.stamp.id) as any).user_id, f.stamp.id, false)) as any).feeUgx, 0); set('doc_price_stamp_ugx', 500);
});

test('a failed generation costs nothing: the free allowance and the wallet are untouched', async () => {
  const u = user(); await fund(u, 1000);
  const boom = { ...invoice(), data: { x: 10n } } as unknown as Spec;                         // cannot be saved
  await assert.rejects(issueDocument(db, u, boom, {}));
  assert.equal((await docBilling(db, u, false)).trialUsed.invoice, 0);
  set('doc_free_trial', 0);
  await assert.rejects(issueDocument(db, u, boom, {}));
  assert.equal(await moneyBalance(db, u), 1000); set('doc_free_trial', 3);
});

test('admins and price 0 are free; prices are read from settings, never hardcoded', async () => {
  const adm = user(); set('doc_free_trial', 0);
  assert.equal((await ok(issueDocument(db, adm, invoice(), { admin: true }))).billing.kind, 'admin');
  const u = user(); set('doc_price_certificate_ugx', 0); assert.equal((await ok(issueDocument(db, u, cert(), {}))).billing.kind, 'free');
  set('doc_price_certificate_ugx', 900); await fund(u, 1000); assert.equal((await ok(issueDocument(db, u, cert(), {}))).billing.feeUgx, 900);
  set('doc_price_certificate_ugx', 500); set('doc_free_trial', 3);
});

test('public verification: valid, fingerprint check, tamper detection, revoked, expired, not found', async () => {
  const u = user(); const { doc } = await ok(issueDocument(db, u, cert({ expiresOn: addDays(todayEat(), 400) }), {}));
  const v: any = await verifyDocument(db, doc.code, { fingerprint: doc.fingerprint.toLowerCase() });
  assert.equal(v.status, 'valid'); assert.equal(v.integrity, 'intact'); assert.equal(v.fingerprintMatch, true); assert.equal(v.recipient.name, 'Amina Nakato'); assert.equal(v.issuer.name, 'Entebbe Academy'); assert.equal(v.amount, null);
  assert.equal(((await verifyDocument(db, doc.code, { fingerprint: 'AAAAAAAAAAAA' })) as any).fingerprintMatch, false);
  assert.equal(await verifyDocument(db, 'ABCDEFGHJKLM'), null); assert.equal(await verifyDocument(db, 'short'), null);
  raw.prepare(`UPDATE documents SET party='Someone Else' WHERE id=?`).run(doc.id);              // somebody edits the record behind our back
  assert.equal(((await verifyDocument(db, doc.code)) as any).integrity, 'altered');
  raw.prepare(`UPDATE documents SET party='Amina Nakato' WHERE id=?`).run(doc.id);
  raw.prepare(`UPDATE documents SET valid_until='2020-01-01' WHERE id=?`).run(doc.id); assert.equal(((await verifyDocument(db, doc.code)) as any).status, 'expired');
  raw.prepare(`UPDATE documents SET valid_until=NULL WHERE id=?`).run(doc.id);
  assert.equal(await revokeDocument(db, doc.id, u, 'Issued by mistake', u), true); assert.equal(await revokeDocument(db, doc.id, u, 'again', u), false);
  const r: any = await verifyDocument(db, doc.code); assert.equal(r.status, 'revoked'); assert.ok(r.revokedAt); assert.equal(r.revokedReason, undefined);   // the reason stays private
  const h = await documentChecks(db, u, doc.id); assert.ok(h && h.total >= 5); assert.equal(await documentChecks(db, user(), doc.id), null);
});

test('only the owner can revoke; an admin can revoke any record; a public check never exposes customer details', async () => {
  const a = user(), b = user(); const { doc } = await ok(issueDocument(db, a, invoice(), {}));
  assert.equal(await revokeDocument(db, doc.id, b, 'not mine', b), false);
  const v: any = await verifyDocument(db, doc.code); assert.equal(v.kind, 'invoice'); assert.equal(v.amount.total, 14750); assert.equal(v.recipient, null); assert.ok(!JSON.stringify(v).includes('Acme'));
  assert.equal(await revokeDocument(db, doc.id, b, 'admin action'), true);
});

test('a receipt code (10 characters) is answered by the same lookup, without a second system', async () => {
  const u = user(); const code = 'RCPT234567';
  raw.prepare(`INSERT INTO receipts (id,user_id,number,code,currency,business,customer,items,meta,subtotal,discount,tax,total,paid,change_due,balance,method,status,fee_ugx,hash,issued_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(crypto.randomUUID(), u, 'RC-00001', code, 'UGX', JSON.stringify({ name: 'Shop' }), '{}', '[]', '{}', 1000, 0, 0, 1000, 1000, 0, 0, 'cash', 'issued', 0, 'abcdef123456abcdef', new Date().toISOString());
  const v: any = await verifyAny(db, code); assert.equal(v.source, 'receipt'); assert.equal(v.status, 'valid'); assert.equal(v.amount.total, 1000);
  assert.equal(await verifyAny(db, 'ZZZZZZZZZZ'), null);
});

test('quotation: customer answer, expiry, and conversion to ONE invoice only once, only when accepted', async () => {
  const u = user(); await fund(u, 5000); set('doc_free_trial', 0);
  const q = (await ok(issueDocument(db, u, quotation(), {}))).doc;
  const nope: any = await convertQuotation(db, u, q.id, {}); assert.equal(nope.error, 'not_accepted');
  assert.equal(await setQuotationAnswer(db, u, q.id, 'accepted'), 'ok');
  const conv: any = await ok(convertQuotation(db, u, q.id, { dueDate: '2031-01-31' }));
  assert.equal(conv.doc.kind, 'invoice'); assert.equal(conv.doc.sourceId, q.id); assert.equal(conv.doc.total, q.total); assert.equal(conv.doc.data.meta.dueDate, '2031-01-31'); assert.equal(conv.doc.data.customer.name, 'Acme Ltd'); assert.equal(conv.doc.data.meta.reference, q.number);
  assert.equal((await getDocument(db, u, q.id))!.workflow, 'converted');
  assert.equal(((await convertQuotation(db, u, q.id, {})) as any).error, 'not_accepted');       // no second invoice
  assert.equal(await setQuotationAnswer(db, u, q.id, 'declined'), 'not_allowed');
  // an expired quotation cannot be accepted
  const q2 = (await ok(issueDocument(db, u, quotation(), {}))).doc; raw.prepare(`UPDATE documents SET valid_until='2020-01-01' WHERE id=?`).run(q2.id);
  assert.equal(await setQuotationAnswer(db, u, q2.id, 'accepted'), 'expired');
  // not enough money: the quotation goes back to Accepted and nothing is created
  const poor = user(); set('doc_free_trial', 1); const q3 = (await ok(issueDocument(db, poor, quotation(), {}))).doc; await setQuotationAnswer(db, poor, q3.id, 'accepted');
  await ok(issueDocument(db, poor, invoice(), {}));                                           // the one free invoice is used up
  const r: any = await convertQuotation(db, poor, q3.id, {}); assert.equal(r.error, 'insufficient'); assert.equal((await getDocument(db, poor, q3.id))!.workflow, 'accepted'); set('doc_free_trial', 3);
});

test('invoice payment status: part paid, paid, capped at the total, cancelled', async () => {
  const u = user(); const d = (await ok(issueDocument(db, u, invoice({ paid: 5000 }), {}))).doc; assert.equal(d.workflow, 'part_paid'); assert.equal(d.balance, 9750);
  assert.equal(await setInvoicePayment(db, u, d.id, { paid: 99_999_999 }), 'ok'); let g = (await getDocument(db, u, d.id))!; assert.equal(g.paid, 14750); assert.equal(g.workflow, 'paid'); assert.equal(g.balance, 0);
  assert.equal(await setInvoicePayment(db, u, d.id, { cancel: true }), 'not_allowed');
  const e = (await ok(issueDocument(db, u, invoice(), {}))).doc; assert.equal(await setInvoicePayment(db, u, e.id, { cancel: true }), 'ok'); assert.equal(await setInvoicePayment(db, u, e.id, { paid: 100 }), 'not_allowed');
  assert.equal(await setInvoicePayment(db, user(), d.id, { paid: 1 }), 'missing');
  const q = (await ok(issueDocument(db, u, quotation(), {}))).doc; assert.equal(await setInvoicePayment(db, u, q.id, { paid: 1 }), 'missing');   // quotations have no payments
});

test('bulk certificates: one per person, charged one by one, and a run that runs out of money stops cleanly', async () => {
  const u = user(); set('doc_free_trial', 0); await fund(u, 1200);
  const rows = ['Ann', 'Ben', 'Cora', 'Dan'].map((recipient) => ({ recipient }));
  const out = await issueCertificates(db, u, { business: { name: 'Org' }, certType: 'participation', signatories: [], template: 'cert-modern', prefix: 'CERT-', rows } as any, {});
  assert.equal(out.created.length, 2); assert.equal(out.stopped, 'insufficient'); assert.equal(out.chargedUgx, 1000); assert.equal(await moneyBalance(db, u), 200);
  assert.deepEqual(out.created.map((c) => c.number), ['CERT-00001', 'CERT-00002']); assert.equal(new Set(out.created.map((c) => c.code)).size, 2);
  set('doc_free_trial', 3);
});

test('stamps are saved per owner, capped, and only the owner can change them', async () => {
  const a = user(), b = user(); const cfg = { shape: 'round', line1: 'Mama Joy', line2: '', center: ['PAID'], color: '#1e3a8a', font: 'sans', border: 'double', star: true, tilt: 0, template: 'stamp-retail' } as any;
  const s: any = await saveStamp(db, a, 'Main', cfg); assert.equal(s.stamp.config.line1, 'Mama Joy');
  assert.deepEqual((await listStamps(db, b)), []);
  assert.deepEqual(await saveStamp(db, b, 'x', cfg, s.stamp.id), { error: 'missing' });
  const r: any = await saveStamp(db, a, 'Main v2', { ...cfg, shape: 'oval' }, s.stamp.id); assert.equal(r.stamp.config.shape, 'oval');
  for (let i = 1; i < MAX_STAMPS; i++) await saveStamp(db, a, `s${i}`, cfg);
  assert.deepEqual(await saveStamp(db, a, 'one too many', cfg), { error: 'limit' });
});

test('templates can be switched off by an admin setting', async () => {
  assert.equal(await templateAllowed(db, 'cert-bold'), true); set('doc_disabled_templates', ['cert-bold']);
  assert.equal(await templateAllowed(db, 'cert-bold'), false); assert.equal(await templateAllowed(db, 'cert-classic'), true); assert.equal(await templateAllowed(db, 'made-up'), false); set('doc_disabled_templates', []);
});

test('admin statistics and the record list see everything', async () => {
  const s = await adminStats(db); assert.ok(s.kinds.invoice.count > 0 && s.kinds.certificate.count > 0); assert.ok(s.checks.total > 0); assert.ok(s.feesUgx > 0); assert.ok(s.stamps.feesUgx >= 500); assert.ok(s.stamps.count >= 1);
  const l = await adminList(db, { page: 1, kind: 'invoice' }); assert.ok(l.items.length > 0 && l.items.every((x) => x.kind === 'invoice' && typeof x.owner === 'string'));
  assert.ok((await adminList(db, { page: 1, status: 'revoked' })).items.every((x) => x.status === 'revoked'));
});
