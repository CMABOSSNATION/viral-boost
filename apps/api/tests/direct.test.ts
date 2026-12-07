// Direct mobile-money payments: guest gifts, member gifts, campaign and boost. Runs on the real SQL and migrations; LivePay is replaced by a stub, so no network is used.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { startDirect, planGift, planCampaign, planBoost, refreshDirect, canSeeDirect, reconcileDirect, cleanText, DirectPayError, type DirectRow } from '../src/payments/direct';
import type { PaymentEnv } from '../src/payments/gateway';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'direct.db'));
const db = d1 as unknown as D1Database;
const env = { DB: db, LIVEPAY_API_KEY: 'k', LIVEPAY_ACCOUNT_NUMBER: 'a', LIVEPAY_WEBHOOK_SECRET: 's', LIVEPAY_WEBHOOK_URL: 'https://x.test/hook' } as PaymentEnv;
const now = () => new Date().toISOString();
let n = 0;

// ── LivePay stub: what the provider says about a payment is set by each test ──
let providerStatus = 'pending'; let providerAmount: number | undefined; let collectCalls = 0;
globalThis.fetch = (async (url: any) => {
  const u = String(url);
  if (u.includes('collect-money')) { collectCalls++; return Response.json({ success: true, internal_reference: 'IR' + collectCalls, network: 'MTN' }); }
  if (u.includes('transaction-status')) return Response.json({ status: providerStatus, ...(providerAmount !== undefined ? { amount: providerAmount } : {}) });
  throw new Error('unexpected fetch ' + u);
}) as typeof fetch;

before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
beforeEach(() => { providerStatus = 'pending'; providerAmount = undefined; raw.exec(`DELETE FROM rate_limits`); });

function user(name: string) {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `DP${n}${name}`, now(), now(), now());
  return id;
}
function track(owner: string, title = 'Sunrise') {
  const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, owner, title, 'Artist', 'Pop', 'k', 'audio/mpeg', 10, now(), now());
  return id;
}
const bal = (u: string) => ((raw.prepare(`SELECT balance b FROM wallets WHERE user_id=?`).get(u) as any)?.b ?? 0) as number;
const row = (id: string) => raw.prepare(`SELECT * FROM direct_payments WHERE id=?`).get(id) as unknown as DirectRow;
const ledgerRows = (ref: string) => (raw.prepare(`SELECT COUNT(*) c FROM coin_transactions WHERE reference=?`).get(ref) as any).c as number;
let ph = 0;
const nextPhone = () => `0780${String(1000000 + ++ph).slice(1)}`;                 // a fresh number per call, so tests do not trip each other's per-number limits
const guest = (ip = 'ip1') => ({ userId: null, ipHash: ip, phone: nextPhone(), network: 'MTN' as const });

test('a guest with no account can gift: artist is credited once (minus commission) only after LivePay confirms', async () => {
  const artist = user('artist'); const t = track(artist);
  const plan = await planGift(db, { trackId: t, amount: 5000, message: '  Great\u0000 song  ', name: 'Mama', userId: null });
  assert.equal(plan.commission, 500); assert.equal(plan.artistAmount, 4500); assert.equal(plan.message, 'Great song');
  const r = await startDirect(env, { ...guest('ipA'), idempotencyKey: 'key-1234567890' }, plan);
  assert.ok(r.guestToken && r.guestToken.length >= 40);
  const id = r.payment.id;
  assert.equal(row(id).status, 'pending'); assert.equal(bal(artist), 0);          // asking is not paying
  assert.equal(row(id).guest_token_hash === r.guestToken, false);                  // the secret itself is never stored

  providerStatus = 'successful'; providerAmount = 5000;
  await Promise.all([1, 2, 3, 4, 5, 6].map(() => refreshDirect(env, id)));          // webhook + poll + cron all at once
  assert.equal(row(id).status, 'successful'); assert.ok(row(id).credited_at);
  assert.equal(bal(artist), 4500); assert.equal(ledgerRows(`dgift:${id}`), 1);
  assert.equal((raw.prepare(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='gift_received'`).get(artist) as any).c, 1);
  await refreshDirect(env, id); assert.equal(bal(artist), 4500);                    // repeating changes nothing
});

test('only the payer can follow a guest payment: the secret is required, a wrong one or none is refused', async () => {
  const artist = user('artist'); const t = track(artist);
  const r = await startDirect(env, guest('ipB'), await planGift(db, { trackId: t, amount: 1000, userId: null }));
  const p = row(r.payment.id);
  assert.equal(await canSeeDirect(p, { userId: null, token: r.guestToken }), true);
  assert.equal(await canSeeDirect(p, { userId: null, token: 'x'.repeat(43) }), false);
  assert.equal(await canSeeDirect(p, { userId: null }), false);
  assert.equal(await canSeeDirect(p, { userId: artist, token: null }), false);       // being signed in as someone else does not help
});

test('a wrong amount, a failed payment or a missing song never credits the artist', async () => {
  const artist = user('artist'); const t = track(artist);
  const a = await startDirect(env, guest('ipC'), await planGift(db, { trackId: t, amount: 2000, userId: null }));
  providerStatus = 'successful'; providerAmount = 1;
  await refreshDirect(env, a.payment.id);
  assert.equal(row(a.payment.id).needs_review, 1); assert.equal(bal(artist), 0);
  raw.exec(`DELETE FROM rate_limits`);
  const b = await startDirect(env, { ...guest('ipD'), phone: '0701111111' }, await planGift(db, { trackId: t, amount: 2000, userId: null }));
  providerStatus = 'failed'; providerAmount = undefined;
  await refreshDirect(env, b.payment.id);
  assert.equal(row(b.payment.id).status, 'failed'); assert.equal(bal(artist), 0);
  await assert.rejects(() => planGift(db, { trackId: crypto.randomUUID(), amount: 2000, userId: null }), (e: any) => e instanceof DirectPayError && e.status === 404);
  raw.prepare(`UPDATE tracks SET status='hidden' WHERE id=?`).run(t);
  await assert.rejects(() => planGift(db, { trackId: t, amount: 2000, userId: null }), (e: any) => e.status === 404);
});

test('amount limits, and a signed-in member cannot gift their own song', async () => {
  const artist = user('artist'); const t = track(artist);
  await assert.rejects(() => planGift(db, { trackId: t, amount: 499, userId: null }), (e: any) => e.status === 400);
  await assert.rejects(() => planGift(db, { trackId: t, amount: 200_001, userId: null }), (e: any) => e.status === 400);
  await planGift(db, { trackId: t, amount: 300_000, userId: user('fan') });          // members have a higher ceiling
  await assert.rejects(() => planGift(db, { trackId: t, amount: 1000, userId: artist }), (e: any) => e.message.includes('own song'));
  await assert.rejects(() => planGift(db, { trackId: t, amount: 1, userId: null }), (e: any) => e.status === 400);
  assert.equal(cleanText('\u202eevil\u200b  text ', 50), 'evil text');
});

test('nobody can be flooded with payment prompts: one waiting request per number, and a per-number limit', async () => {
  const artist = user('artist'); const t = track(artist); const plan = () => planGift(db, { trackId: t, amount: 1000, userId: null });
  const before = collectCalls;
  await startDirect(env, { ...guest('ipE'), phone: '0702222222' }, await plan());
  await assert.rejects(async () => startDirect(env, { ...guest('ipF'), phone: '0702222222' }, await plan()), (e: any) => e.status === 429);   // different person, same number, still waiting
  assert.equal(collectCalls, before + 1);                                              // the second prompt was never sent
  raw.exec(`UPDATE direct_payments SET status='failed' WHERE phone='0702222222'`);
  for (let i = 0; i < 2; i++) { await startDirect(env, { ...guest('ipG' + i), phone: '0702222222' }, await plan()); raw.exec(`UPDATE direct_payments SET status='failed' WHERE phone='0702222222'`); }
  await assert.rejects(async () => startDirect(env, { ...guest('ipH'), phone: '0702222222' }, await plan()), (e: any) => e.status === 429 && /Too many/.test(e.message));   // 3 per 15 minutes
});

test('one connection cannot start more than 6 guest gifts in 15 minutes', async () => {
  const artist = user('artist'); const t = track(artist); let blocked = 0;
  for (let i = 0; i < 8; i++) {
    try { await startDirect(env, { ...guest('ipFlood'), phone: `07033330${String(i).padStart(2, '0')}` }, await planGift(db, { trackId: t, amount: 1000, userId: null })); } catch (e: any) { if (e.status === 429) blocked++; }
  }
  assert.equal(blocked, 2);
});

test('the same checkout attempt (double tap) creates one payment and one prompt', async () => {
  const artist = user('artist'); const t = track(artist); const before = collectCalls;
  const w = { ...guest('ipI'), phone: '0704444444', idempotencyKey: 'tap-tap-tap-1' };
  const [a, b] = [await startDirect(env, w, await planGift(db, { trackId: t, amount: 1000, userId: null })), await startDirect(env, w, await planGift(db, { trackId: t, amount: 1000, userId: null }))];
  assert.equal(a.payment.id, b.payment.id); assert.equal(collectCalls, before + 1); assert.equal(b.guestToken, undefined);
});

test('bad phone numbers are refused before anything is sent; guests cannot pay for campaigns or boosts', async () => {
  const artist = user('artist'); const t = track(artist); const before = collectCalls;
  await assert.rejects(async () => startDirect(env, { ...guest('ipJ'), phone: '12345' }, await planGift(db, { trackId: t, amount: 1000, userId: null })), (e: any) => e.status === 400);
  await assert.rejects(() => startDirect(env, guest('ipJ'), { purpose: 'campaign', targetId: 'x', toUserId: null, amount: 1000, commission: 0, artistAmount: 0, message: null, payerName: null, description: 'd' }), (e: any) => e.status === 401);
  assert.equal(collectCalls, before);
});

test('a member pays a campaign budget straight from mobile money: wallet credited once, campaign submitted once', async () => {
  const owner = user('adv'); const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO campaigns (id,owner_id,title,description,category_id,platform,destination_url,budget_type,budget_total,reward_per_completion,cost_per_completion,min_seconds,status,created_at,updated_at,action_type,link_kind)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, 'My promo', 'desc desc desc', 'cat_tiktok', 'tiktok', 'https://www.tiktok.com/@a.b/video/7301234567890123456', 'coins', 3000, 20, 22, 15, 'draft', now(), now(), 'view', 'content');
  const plan = await planCampaign(db, { campaignId: id, userId: owner });
  assert.equal(plan.amount, 3000);
  await assert.rejects(() => planCampaign(db, { campaignId: id, userId: user('other') }), (e: any) => e.status === 404);   // not your campaign
  const r = await startDirect(env, { userId: owner, ipHash: 'ipK', phone: '0705555555', network: 'AIRTEL' }, plan);
  assert.equal(bal(owner), 0);
  providerStatus = 'successful'; providerAmount = 3000;
  await Promise.all([1, 2, 3, 4].map(() => refreshDirect(env, r.payment.id)));
  assert.equal(ledgerRows(`dpay:${r.payment.id}`), 1); assert.equal(ledgerRows(`campaign:fund:${id}`), 1);
  assert.equal(bal(owner), 0);                                                       // 3000 in, 3000 locked into the campaign
  assert.equal((raw.prepare(`SELECT status FROM campaigns WHERE id=?`).get(id) as any).status, 'pending_approval');
  assert.ok(row(r.payment.id).action_done_at);
  await assert.rejects(() => planCampaign(db, { campaignId: id, userId: owner }), (e: any) => e.status === 409);          // already submitted
});

test('if the campaign was already submitted, the paid money stays in the wallet and is not lost', async () => {
  const owner = user('adv'); const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO campaigns (id,owner_id,title,description,category_id,platform,destination_url,budget_type,budget_total,reward_per_completion,cost_per_completion,min_seconds,status,created_at,updated_at,action_type,link_kind)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, 'My promo', 'desc desc desc', 'cat_tiktok', 'tiktok', 'https://www.tiktok.com/@a.b/video/7301234567890123456', 'coins', 2500, 20, 22, 15, 'draft', now(), now(), 'view', 'content');
  const r = await startDirect(env, { userId: owner, ipHash: 'ipL', phone: '0706666666', network: 'MTN' }, await planCampaign(db, { campaignId: id, userId: owner }));
  raw.prepare(`UPDATE campaigns SET status='cancelled' WHERE id=?`).run(id);          // changed state while the prompt was open
  providerStatus = 'successful'; providerAmount = 2500;
  await refreshDirect(env, r.payment.id);
  assert.equal(bal(owner), 2500); assert.equal(row(r.payment.id).action_note, 'already submitted');
});

test('a member pays for an item boost from mobile money: the item is featured once', async () => {
  const seller = user('seller'); const lid = crypto.randomUUID();
  raw.prepare(`INSERT INTO listings (id,owner_id,title,description,price_ugx,category,condition,location,phone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(lid, seller, 'Phone', 'A good phone for sale', 10000, 'Other', 'used', 'Kampala', '256700000000', now(), now());
  const plan = await planBoost(db, { listingId: lid, userId: seller });
  const r = await startDirect(env, { userId: seller, ipHash: 'ipM', phone: '0707777777', network: 'MTN' }, plan);
  providerStatus = 'successful'; providerAmount = plan.amount;
  await Promise.all([1, 2, 3].map(() => refreshDirect(env, r.payment.id)));
  const l = raw.prepare(`SELECT featured_until f FROM listings WHERE id=?`).get(lid) as any;
  assert.ok(l.f && l.f > now()); assert.equal(ledgerRows(`boost:${lid}:dp:${r.payment.id}`), 1); assert.equal(bal(seller), 0);
  const first = l.f; await refreshDirect(env, r.payment.id);
  assert.equal((raw.prepare(`SELECT featured_until f FROM listings WHERE id=?`).get(lid) as any).f, first);                // not extended twice
});

test('the cron finishes a verified payment whose delivery was interrupted, without asking LivePay again', async () => {
  const artist = user('artist'); const t = track(artist);
  const r = await startDirect(env, { ...guest('ipN'), phone: '0708888888' }, await planGift(db, { trackId: t, amount: 4000, userId: null }));
  raw.prepare(`UPDATE direct_payments SET status='successful', provider_status='successful' WHERE id=?`).run(r.payment.id);   // verified, then the request died before crediting
  assert.equal(bal(artist), 0);
  await reconcileDirect(env, 1);
  assert.equal(bal(artist), 3600); assert.ok(row(r.payment.id).credited_at);
});
