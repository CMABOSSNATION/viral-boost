// Services with packages, ordering through escrow, reviews and ratings, provider profiles.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import * as G from '../src/gigs/service';
import * as S from '../src/gigs/services';
import { applyLedger } from '../src/lib/wallet';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'svc.db'));
const db = d1 as unknown as D1Database;
const now = () => new Date().toISOString(); let n = 0, ph = 0;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
beforeEach(() => { raw.exec(`DELETE FROM rate_limits`); });
function user() { const id = crypto.randomUUID(); n++; raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `s${n}@t.test`, `svc${n}`, 'S', 'UG', `SV${n}`, now(), now(), now()); return id; }
const fund = (u: string, a: number) => applyLedger(db, { userId: u, type: 'purchase', amount: a, reference: `fund:${crypto.randomUUID()}`, description: 't' });
const bal = (u: string) => ((raw.prepare(`SELECT balance b FROM wallets WHERE user_id=?`).get(u) as any)?.b ?? 0) as number;
const one = (sql: string, ...a: any[]) => raw.prepare(sql).get(...a) as any;
const phone = () => `0770${String(2000000 + ++ph).slice(1)}`;
const input = (o: object = {}): S.ServiceInput => ({ category: 'music_media', title: 'Wedding MC and DJ in Entebbe', description: 'I host weddings and parties with music, sound and a lively MC. Fifteen years of experience in Entebbe.', location: 'Entebbe', phone: phone(),
  packages: [{ name: 'Basic', description: 'Four hours MC only', priceUgx: 200000, deliveryDays: 0 }, { name: 'Full', description: 'Full day MC, DJ and sound system', priceUgx: 600000, deliveryDays: 0 }], ...o });
async function completed(price = 200000) {
  const p = user(), c = user(); const id = await S.createService(db, p, input()); await fund(c, 1_000_000);
  const { orderId } = await S.orderPackage(db, id, price === 200000 ? 1 : 2, c, 'Wedding on Saturday');
  await G.payWithWallet(db, orderId, c, '0771111111'); await G.markDelivered(db, orderId, p); await G.confirmOrder(db, orderId, c);
  return { p, c, id, orderId };
}

test('listing a service: packages, rules, and the provider phone stays private', async () => {
  const bad = (o: object) => assert.throws(() => S.validateService(input(o) as any), G.GigError);
  bad({ packages: [] }); bad({ packages: [{ name: 'A', description: 'short', priceUgx: 20000, deliveryDays: 1 }] }); bad({ packages: [{ name: 'Basic', description: 'Four hours of work', priceUgx: 500, deliveryDays: 1 }] });
  bad({ packages: Array.from({ length: 4 }, () => ({ name: 'Basic', description: 'Four hours of work', priceUgx: 20000, deliveryDays: 1 })) });
  bad({ description: 'Call me on 0771234567 for weddings and parties and I will bring my sound system' }); bad({ phone: '123' }); bad({ category: 'plumber' });
  bad({ description: 'I am a doctor and I give prescription help for any illness at your house in Entebbe' });
  const p = user(); const id = await S.createService(db, p, input());
  const pub = await S.getService(db, id, null); assert.ok(pub && !('phone' in pub) && pub.packages.length === 2); assert.ok((await S.getService(db, id, p) as any).phone);
  const list = await S.listServices(db, { page: 0, category: 'music_media' }); const card = list.services.find((s) => s.id === id)!; assert.equal(card.fromUgx, 200000);
  await S.setServiceStatus(db, id, p, 'paused'); assert.equal(await S.getService(db, id, null), null); assert.ok(!(await S.listServices(db, { page: 0 })).services.some((s) => s.id === id));
  await S.setServiceStatus(db, id, p, 'active'); assert.ok(await S.getService(db, id, null));
  await S.updateService(db, id, p, input({ title: 'Wedding MC, DJ and sound in Entebbe' })); assert.equal((await S.getService(db, id, null))!.title, 'Wedding MC, DJ and sound in Entebbe');
});

test('ordering a package: price from the server, private instant gig, escrow, contact only after payment, own service refused', async () => {
  const p = user(), c = user(); const id = await S.createService(db, p, input());
  await assert.rejects(() => S.orderPackage(db, id, 1, p, ''), (e: any) => e.status === 400); await assert.rejects(() => S.orderPackage(db, id, 3, c, ''), (e: any) => e.status === 404);
  await assert.rejects(() => S.orderPackage(db, id, 1, c, 'call me on 0771234567'), (e: any) => e.status === 400);
  const { offerId, orderId } = await S.orderPackage(db, id, 2, c, 'Wedding on Saturday in Entebbe');
  const o = one(`SELECT * FROM gig_orders WHERE id=?`, orderId); assert.equal(o.price_ugx, 600000); assert.equal(o.commission_ugx, 60000); assert.equal(o.provider_amount_ugx, 540000); assert.equal(o.customer_id, c);
  const gigId = o.gig_id; assert.equal(await G.getGig(db, gigId, null), null); assert.ok(!(await G.listGigs(db, { page: 0 })).gigs.some((g) => g.id === gigId));   // never public
  assert.ok((await G.mine(db, c)).gigs.every((g) => g.id !== gigId));
  const t = await G.getThread(db, offerId, c); assert.ok(t.messages.some((m) => m.body.includes('Wedding on Saturday'))); assert.equal(t.order?.status, 'awaiting_payment');
  assert.equal(G.orderView((await G.getOrderFor(db, orderId, p))!, p).contactPhone, null);
  await fund(c, 600000); await G.payWithWallet(db, orderId, c, '0771111111'); assert.equal(bal(c), 0);
  assert.equal(G.orderView((await G.getOrderFor(db, orderId, c))!, c).contactPhone?.startsWith('0770'), true);
});

test('reviews: only the customer, only after completion, once, with stars 1 to 5; ratings roll up to service and provider', async () => {
  const { p, c, id, orderId } = await completed(200000);
  const other = user(); await assert.rejects(() => S.createReview(db, orderId, other, { rating: 5 }), (e: any) => e.status === 404);
  await assert.rejects(() => S.createReview(db, orderId, p, { rating: 5 }), (e: any) => e.status === 404);
  await assert.rejects(() => S.createReview(db, orderId, c, { rating: 0 }), (e: any) => e.status === 400); await assert.rejects(() => S.createReview(db, orderId, c, { rating: 6 }), (e: any) => e.status === 400);
  await assert.rejects(() => S.createReview(db, orderId, c, { rating: 5, comment: 'Call him on 0771234567' }), (e: any) => e.status === 400);
  await S.createReview(db, orderId, c, { rating: 5, comment: 'Excellent MC, everyone loved it' });
  await assert.rejects(() => S.createReview(db, orderId, c, { rating: 1 }), (e: any) => e.status === 409);
  const c2 = user(); await fund(c2, 600000); const o2 = await S.orderPackage(db, id, 2, c2, ''); await G.payWithWallet(db, o2.orderId, c2, '0771111111');
  await assert.rejects(() => S.createReview(db, o2.orderId, c2, { rating: 4 }), (e: any) => e.status === 409);                  // not completed yet
  await G.markDelivered(db, o2.orderId, p); await G.confirmOrder(db, o2.orderId, c2); await S.createReview(db, o2.orderId, c2, { rating: 4 });
  const s = await S.getService(db, id, null); assert.equal(s!.reviews.length, 2); assert.equal(s!.providerStats.rating, 4.5); assert.equal(s!.providerStats.reviews, 2); assert.equal(s!.providerStats.completed, 2);
  assert.equal((await S.listServices(db, { page: 0 })).services.find((x) => x.id === id)!.rating, 4.5);
  const rid = s!.reviews.find((r) => r.rating === 5)!.id;
  await assert.rejects(() => S.replyToReview(db, rid, c, 'thanks'), (e: any) => e.status === 409); await S.replyToReview(db, rid, p, 'Thank you, it was a pleasure');
  await assert.rejects(() => S.replyToReview(db, rid, p, 'again'), (e: any) => e.status === 409);
  await S.removeReview(db, rid); assert.equal((await S.getService(db, id, null))!.providerStats.reviews, 1);
});

test('a refunded or unpaid order cannot be reviewed; abandoned package orders disappear', async () => {
  const p = user(), c = user(); const id = await S.createService(db, p, input()); await fund(c, 200000);
  const a = await S.orderPackage(db, id, 1, c, ''); await assert.rejects(() => S.createReview(db, a.orderId, c, { rating: 5 }), (e: any) => e.status === 409);
  await G.payWithWallet(db, a.orderId, c, '0771111111'); await G.disputeOrder(db, a.orderId, c, 'Did not turn up at all'); await G.refundOrder(db, a.orderId, 'No show');
  await assert.rejects(() => S.createReview(db, a.orderId, c, { rating: 1 }), (e: any) => e.status === 409);
  const b = await S.orderPackage(db, id, 1, c, ''); raw.prepare(`UPDATE gig_orders SET created_at=? WHERE id=?`).run(new Date(Date.now() - 25 * 3600_000).toISOString(), b.orderId);
  await G.gigHousekeeping(db); assert.equal(one(`SELECT status FROM gig_orders WHERE id=?`, b.orderId).status, 'cancelled');
});

test('provider profile: only people with real activity appear; reports hide a service', async () => {
  const quiet = user(); assert.equal(await S.providerProfile(db, `svc${n}`), null); assert.ok(quiet);
  const { p, id } = await completed(200000); const uname = one(`SELECT username FROM users WHERE id=?`, p).username;
  const prof = await S.providerProfile(db, uname); assert.ok(prof); assert.equal(prof!.services.length, 1); assert.equal(prof!.stats.completed, 1); assert.equal(await S.providerProfile(db, 'nobody-here'), null);
  for (let i = 0; i < 3; i++) await S.reportService(db, id, user(), 'spam'); assert.equal(await S.getService(db, id, null), null);
  await S.moderateService(db, id, 'active'); assert.ok(await S.getService(db, id, null));
});
