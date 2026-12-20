// Card top-ups: packages and credit maths, limits, "pay once, credited once", amount mismatch, failures, and the withdrawal lock.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { moneyBalance, applyMoney } from '../src/lib/money';
import { cardConfig, cardLockedUgx, cardStats, cleanPackages, creditFor, processCardWebhook, reconcileCards, refreshCard, startCardCheckout, cancelCard, newCardReference, reverseCard } from '../src/cards/service';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'cards.db'));
const db = d1 as unknown as D1Database;
const set = (k: string, v: unknown) => raw.prepare(`UPDATE platform_settings SET value=? WHERE key=?`).run(JSON.stringify(v), k);
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
let n = 0;
function user() { const id = crypto.randomUUID(); n++; const t = new Date().toISOString(); raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `c${n}@t.test`, `card${n}`, 'C', 'US', `CC${n}`, t, t, t); return id; }

// A fake provider: records what it was asked and answers from `answers`.
const answers = new Map<string, { status: string; amount?: number }>(); const asked: any[] = []; let checkoutStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  const u = String(url);
  if (u.includes('/card-collection')) { const b = JSON.parse(init.body); asked.push(b); return checkoutStatus === 200 ? new Response(JSON.stringify({ checkout_url: `https://pay.example/c/${b.reference}`, internal_reference: 'INT-' + b.reference }), { status: 200 }) : new Response(JSON.stringify({ error: 'refused' }), { status: checkoutStatus }); }
  if (u.includes('/transaction-status')) { const ref = new URL(u).searchParams.get('reference')!; const a = answers.get(ref); return a ? new Response(JSON.stringify({ status: a.status, amount: a.amount }), { status: 200 }) : new Response('{}', { status: 404 }); }
  return realFetch(url, init);
}) as typeof fetch;
const env: any = { DB: db, LIVEPAY_API_KEY: 'k', LIVEPAY_ACCOUNT_NUMBER: 'ACC', LIVEPAY_WEBHOOK_SECRET: 's', LIVEPAY_WEBHOOK_URL: 'https://x/api/webhooks/livepay', APP_URL: 'https://viral-boost.shop' };
const on = () => { set('card_enabled', true); set('card_checkout_path', ''); };      // the default path is LivePay's /card-collection, same API and key

test('shipped OFF: nothing can be started until an admin switches cards on; then it uses the /card-collection endpoint', async () => {
  const u = user(); assert.equal((await cardConfig(db)).enabled, false);
  const r = await startCardCheckout(env, u, 10, 'ip'); assert.ok(!r.ok && r.status === 503);
  set('card_enabled', true); set('card_checkout_path', 'nonsense'); assert.equal((await cardConfig(db)).enabled, false);     // a broken path never sends money anywhere odd
  on(); const c = await cardConfig(db); assert.equal(c.enabled, true); assert.equal(c.path, '/card-collection'); set('card_checkout_path', '/collect-money'); assert.equal((await cardConfig(db)).path, '/card-collection'); set('card_checkout_path', ''); assert.equal(asked.length, 0);
});

test('packages and credit are admin-set: defaults 5/10/25/50/100 at 2400 per dollar, bonus on 50 and 100', async () => {
  const c = await cardConfig(db); assert.deepEqual(c.packages.map((p) => [p.usd, p.bonusPercent, p.creditUgx]), [[5, 0, 12000], [10, 0, 24000], [25, 0, 60000], [50, 5, 126000], [100, 5, 252000]]);
  assert.equal(creditFor(10, 0, 2400), 24000); assert.equal(creditFor(50, 5, 2400), 126000);
  assert.deepEqual(cleanPackages([{ usd: 10, bonusPercent: 0 }, { usd: 10.5 }, { usd: -1 }, 'x', { usd: 5, bonusPercent: 500 }, { usd: 3, bonusPercent: 2 }]), [{ usd: 3, bonusPercent: 2 }, { usd: 10, bonusPercent: 0 }]);
  assert.equal(cleanPackages('garbage').length, 5);                                          // a broken setting falls back to the defaults, never to an empty shop
  set('card_credit_ugx_per_usd', 3000); assert.equal((await cardConfig(db)).packages[1].creditUgx, 30000); set('card_credit_ugx_per_usd', 2400);
});

test('start, pay, credited ONCE, however many times it is checked; the credit is the one fixed at the start', async () => {
  on(); const u = user(); const r = await startCardCheckout(env, u, 10, 'ip'); assert.ok(r.ok); if (!r.ok) return;
  assert.equal(r.payment.credit_ugx, 24000); assert.equal(r.payment.usd_cents, 1000); assert.match(r.checkoutUrl, /^https:\/\/pay\.example\//); assert.ok(r.payment.reference.length <= 30 && !/\s/.test(r.payment.reference));
  assert.deepEqual([asked.at(-1).amount, asked.at(-1).currency], [10, 'USD']); assert.equal(asked.at(-1).accountNumber, 'ACC'); assert.match(asked.at(-1).email, /@t\.test$/); assert.deepEqual(Object.keys(asked.at(-1)).sort(), ['accountNumber', 'amount', 'currency', 'description', 'email', 'reference', 'return_url']);   // exactly LivePay's documented fields assert.equal(asked.at(-1).return_url, `https://viral-boost.shop/my-card/${r.payment.id}`);
  const again = await startCardCheckout(env, u, 10, 'ip'); assert.ok(again.ok && again.payment.id === r.payment.id);       // same package again: same checkout, no second charge
  assert.equal(await moneyBalance(db, u), 0); set('card_credit_ugx_per_usd', 9999);                                         // a rate change later does not change this payment
  answers.set(r.payment.reference, { status: 'SUCCESS', amount: 10 });
  const done = await Promise.all([refreshCard(env, r.payment.id), refreshCard(env, r.payment.id), refreshCard(env, r.payment.id)]);
  assert.ok(done.every((p) => p!.status === 'successful')); assert.equal(await moneyBalance(db, u), 24000);
  await refreshCard(env, r.payment.id); assert.equal(await moneyBalance(db, u), 24000);
  assert.equal((raw.prepare(`SELECT COUNT(*) n FROM coin_transactions WHERE reference=?`).get(`card:${r.payment.id}`) as any).n, 1); set('card_credit_ugx_per_usd', 2400);
});

test('a webhook alone never credits: the provider status decides; unknown references are left to other handlers', async () => {
  const u = user(); const r = await startCardCheckout(env, u, 5, 'ip'); assert.ok(r.ok); if (!r.ok) return;
  raw.prepare(`INSERT INTO payment_webhook_events (id,provider,event_key,reference,raw_body,received_at) VALUES ('e1','livepay','k1',?,'{}',?)`).run(r.payment.reference, new Date().toISOString());
  assert.equal(await processCardWebhook(env, 'NOTACARDREF', 'e1'), null);
  const unverified = await processCardWebhook(env, r.payment.reference, 'e1'); assert.equal((unverified as any).status, 200); assert.equal(await moneyBalance(db, u), 0);   // provider says nothing yet: nothing credited
  answers.set(r.payment.reference, { status: 'successful', amount: 5 }); await processCardWebhook(env, r.payment.reference, 'e1'); assert.equal(await moneyBalance(db, u), 12000);
});

test('a different amount from the provider is never credited: it goes to review', async () => {
  const u = user(); const r = await startCardCheckout(env, u, 5, 'ip'); assert.ok(r.ok); if (!r.ok) return;
  answers.set(r.payment.reference, { status: 'successful', amount: 0.5 }); const p = await refreshCard(env, r.payment.id);
  assert.equal(p!.needs_review, 1); assert.equal(p!.credited_at, null); assert.equal(await moneyBalance(db, u), 0); assert.equal((await cardStats(db)).needsReview >= 1, true);
  await reconcileCards(env, 5); assert.equal(await moneyBalance(db, u), 0);                // the cron does not push it through either
});

test('failed and cancelled payments credit nothing; a provider outage starts nothing and charges nothing', async () => {
  const u = user(); const r = await startCardCheckout(env, u, 5, 'ip'); assert.ok(r.ok); if (!r.ok) return;
  answers.set(r.payment.reference, { status: 'failed' }); assert.equal((await refreshCard(env, r.payment.id))!.status, 'failed'); assert.equal(await moneyBalance(db, u), 0);
  const v = user(); checkoutStatus = 400; const bad = await startCardCheckout(env, v, 5, 'ip'); assert.ok(!bad.ok && bad.status === 502); assert.match((bad as any).message, /Nothing was charged/);   // refused: closed for good
  assert.equal(((await db.prepare(`SELECT status FROM card_payments WHERE user_id=?`).bind(v).first()) as any).status, 'failed');
  const x = user(); checkoutStatus = 500; const maybe = await startCardCheckout(env, x, 5, 'ip'); assert.ok(!maybe.ok);                                                                          // provider error: unsure, so it stays pending and a late payment is still found
  assert.equal(((await db.prepare(`SELECT status FROM card_payments WHERE user_id=?`).bind(x).first()) as any).status, 'pending'); assert.equal(await moneyBalance(db, x), 0); checkoutStatus = 200;
  const w = user(); const q = await startCardCheckout(env, w, 5, 'ip'); assert.ok(q.ok); if (!q.ok) return; assert.equal(await cancelCard(db, w, q.payment.id), true); assert.equal(await cancelCard(db, user(), q.payment.id), false);
});

test('limits: only listed amounts, the first card payment is capped, and there is a daily cap', async () => {
  const u = user(); assert.equal(((await startCardCheckout(env, u, 7, 'ip')) as any).status, 400);
  const big = await startCardCheckout(env, u, 100, 'ip'); assert.ok(!big.ok && /first card payment/.test(big.message));
  set('card_first_max_usd', 1000); set('card_daily_max_usd', 120);
  assert.ok((await startCardCheckout(env, u, 100, 'ip')).ok); const over = await startCardCheckout(env, u, 25, 'ip'); assert.ok(!over.ok && /in one day/.test(over.message));
  set('card_first_max_usd', 50); set('card_daily_max_usd', 200);
});

test('card money can be spent but not withdrawn: the lock shrinks as it is spent, and earned money stays free', async () => {
  const u = user(); const r = await startCardCheckout(env, u, 10, 'ip'); assert.ok(r.ok); if (!r.ok) return; answers.set(r.payment.reference, { status: 'successful', amount: 10 }); await refreshCard(env, r.payment.id);
  await applyMoney(db, { userId: u, amount: 5000, type: 'sale', reference: `t:${u}`, description: 'earned' });
  assert.equal(await moneyBalance(db, u), 29000); assert.equal(await cardLockedUgx(db, u), 24000);                          // 5,000 of it was earned and is free
  await applyMoney(db, { userId: u, amount: -10000, type: 'withdrawal', reference: `s:${u}`, description: 'spent' }); assert.equal(await cardLockedUgx(db, u), 14000);
  set('card_lock_withdrawals', false); assert.equal(await cardLockedUgx(db, u), 0); set('card_lock_withdrawals', true);
  assert.equal(await cardLockedUgx(db, user()), 0); assert.match(newCardReference(), /^CP[A-Z0-9]{20,22}$/);
});

test('a bank dispute takes the credit back as far as the wallet still holds it, and reports what was already spent', async () => {
  const u = user(); const r = await startCardCheckout(env, u, 10, 'ip'); assert.ok(r.ok); if (!r.ok) return; answers.set(r.payment.reference, { status: 'successful', amount: 10 }); await refreshCard(env, r.payment.id);
  await applyMoney(db, { userId: u, amount: -20000, type: 'withdrawal', reference: `spend:${u}`, description: 'spent' }); assert.equal(await moneyBalance(db, u), 4000);
  const a: any = await reverseCard(db, r.payment.id, 'bank dispute'); assert.deepEqual([a.reversedUgx, a.shortfallUgx], [4000, 20000]); assert.equal(await moneyBalance(db, u), 0);
  await applyMoney(db, { userId: u, amount: 7000, type: 'gift', reference: `g:${u}`, description: 'later earnings' });
  const b: any = await reverseCard(db, r.payment.id, 'second try'); assert.deepEqual([b.reversedUgx, b.shortfallUgx], [7000, 13000]);
  assert.equal(((await reverseCard(db, 'nope', 'x')) as any).error, 'missing'); const q = await startCardCheckout(env, user(), 5, 'ip'); assert.ok(q.ok); if (q.ok) assert.equal(((await reverseCard(db, q.payment.id, 'x')) as any).error, 'not_credited');
});

test('what LivePay answered is kept so an admin can see why a card checkout failed', async () => {
  const u = user(); checkoutStatus = 400; const bad = await startCardCheckout(env, u, 5, 'ip'); assert.ok(!bad.ok);
  const row = raw.prepare(`SELECT status, failure_reason, provider_reply FROM card_payments WHERE user_id=?`).get(u) as any;
  assert.equal(row.status, 'failed'); assert.match(row.provider_reply, /^HTTP 400 .*refused/); assert.equal(row.failure_reason, 'refused'); checkoutStatus = 200;
  const w = user(); const ok = await startCardCheckout(env, w, 5, 'ip'); assert.ok(ok.ok); assert.match((raw.prepare(`SELECT provider_reply FROM card_payments WHERE user_id=?`).get(w) as any).provider_reply, /^HTTP 200 .*checkout_url/);
});
