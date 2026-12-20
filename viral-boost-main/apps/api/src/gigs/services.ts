import { notify } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { normalizeUgPhone } from '../payments/phone';
import { CATEGORIES, GIG_MAX_UGX, GIG_MIN_UGX, GigError, accept, clean, screen, ugx } from './service';

/**
 * Services: a provider lists what they sell in up to 3 packages (like Basic / Standard / Premium). A customer orders a package and the same escrow
 * runs as for a gig (an "instant gig" with the provider's offer already priced and accepted). After a completed order the customer can review the provider.
 * Reviews are written only by customers who paid for and completed an order, one per order.
 */
const iso = (d = Date.now()) => new Date(d).toISOString();
const MAX_SERVICES = 5; const AUTO_HIDE_REPORTS = 3;
const ratingSql = (col: string) => `(SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE ${col} AND r.status='visible') AS avg_rating, (SELECT COUNT(*) FROM reviews r WHERE ${col} AND r.status='visible') AS review_count`;

export interface PackageInput { name: string; description: string; priceUgx: number; deliveryDays: number }
export interface ServiceInput { category: string; title: string; description: string; location: string; phone: string; packages: PackageInput[] }

export function validateService(i: ServiceInput) {
  const title = clean(i.title, 80); const description = clean(i.description, 1500); const location = clean(i.location, 60); const phone = normalizeUgPhone(String(i.phone ?? ''));
  if (!(i.category in CATEGORIES)) throw new GigError(400, 'Choose a category');
  if (title.length < 5) throw new GigError(400, 'Give the service a clear title (at least 5 characters)');
  if (description.length < 30) throw new GigError(400, 'Describe what you do and what customers get (at least 30 characters)');
  if (location.length < 2) throw new GigError(400, 'Where do you work?');
  if (!phone) throw new GigError(400, 'Enter your mobile number. It is shown to a customer only after they pay.');
  if (!Array.isArray(i.packages) || i.packages.length < 1 || i.packages.length > 3) throw new GigError(400, 'Add 1 to 3 packages');
  screen(`${title}\n${description}\n${location}`);
  const packages = i.packages.map((p, k) => {
    const name = clean(p.name, 30); const d = clean(p.description, 300);
    if (name.length < 2) throw new GigError(400, `Package ${k + 1}: give it a name`);
    if (d.length < 10) throw new GigError(400, `Package ${k + 1}: say what is included (at least 10 characters)`);
    if (!Number.isSafeInteger(p.priceUgx) || p.priceUgx < GIG_MIN_UGX || p.priceUgx > GIG_MAX_UGX) throw new GigError(400, `Package ${k + 1}: price must be between ${ugx(GIG_MIN_UGX)} and ${ugx(GIG_MAX_UGX)}`);
    if (!Number.isInteger(p.deliveryDays) || p.deliveryDays < 0 || p.deliveryDays > 90) throw new GigError(400, `Package ${k + 1}: delivery time must be 0 to 90 days`);
    screen(`${name}\n${d}`);
    return { name, description: d, priceUgx: p.priceUgx, deliveryDays: p.deliveryDays };
  });
  return { category: i.category, title, description, location, phone, packages };
}

const pkgStatements = (db: D1Database, id: string, packages: ReturnType<typeof validateService>['packages']) =>
  packages.map((p, k) => db.prepare(`INSERT INTO service_packages (id,service_id,position,name,description,price_ugx,delivery_days) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), id, k + 1, p.name, p.description, p.priceUgx, p.deliveryDays));

export async function createService(db: D1Database, userId: string, input: ServiceInput): Promise<string> {
  const v = validateService(input);
  if (!(await rateLimit(db, `svc:new:${userId}`, 5, 86400))) throw new GigError(429, 'You have listed a lot today. Try again tomorrow.');
  const n = await db.prepare(`SELECT COUNT(*) c FROM services WHERE user_id=? AND status IN ('active','paused','hidden')`).bind(userId).first<{ c: number }>();
  if ((n?.c ?? 0) >= MAX_SERVICES) throw new GigError(409, `You can list ${MAX_SERVICES} services. Remove one first.`);
  const id = crypto.randomUUID(); const now = iso();
  await db.batch([db.prepare(`INSERT INTO services (id,user_id,category,title,description,location,phone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).bind(id, userId, v.category, v.title, v.description, v.location, v.phone, now, now), ...pkgStatements(db, id, v.packages)]);
  return id;
}

export async function updateService(db: D1Database, id: string, userId: string, input: ServiceInput) {
  const v = validateService(input);
  const s = await db.prepare(`SELECT status FROM services WHERE id=? AND user_id=?`).bind(id, userId).first<{ status: string }>();
  if (!s || s.status === 'removed') throw new GigError(404, 'Service not found');
  await db.batch([
    db.prepare(`UPDATE services SET category=?2,title=?3,description=?4,location=?5,phone=?6,updated_at=?7 WHERE id=?1`).bind(id, v.category, v.title, v.description, v.location, v.phone, iso()),
    db.prepare(`DELETE FROM service_packages WHERE service_id=?`).bind(id), ...pkgStatements(db, id, v.packages),
  ]);
}

export async function setServiceStatus(db: D1Database, id: string, userId: string, to: 'active' | 'paused' | 'removed') {
  const r = await db.prepare(`UPDATE services SET status=?3, updated_at=?4 WHERE id=?1 AND user_id=?2 AND status IN ('active','paused')`).bind(id, userId, to, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(404, 'Service not found, or it was hidden by an admin');
}

const svcCard = (s: any) => ({ id: s.id, category: s.category, categoryLabel: CATEGORIES[s.category] ?? s.category, title: s.title, location: s.location, fromUgx: s.from_ugx, provider: s.provider, rating: s.avg_rating ?? null, reviews: s.review_count ?? 0, done: s.done ?? 0 });
export async function listServices(db: D1Database, q: { category?: string; q?: string; location?: string; page: number }) {
  const where = [`s.status='active'`, `u.status='active'`]; const args: unknown[] = [];
  if (q.category && q.category in CATEGORIES) { args.push(q.category); where.push(`s.category=?${args.length}`); }
  const t = (q.q ?? '').replace(/[%_]/g, '').trim().slice(0, 60); if (t) { args.push(`%${t}%`); where.push(`(s.title LIKE ?${args.length} OR s.description LIKE ?${args.length})`); }
  const l = (q.location ?? '').replace(/[%_]/g, '').trim().slice(0, 40); if (l) { args.push(`%${l}%`); where.push(`s.location LIKE ?${args.length}`); }
  const { results } = await db.prepare(`SELECT s.*, u.username AS provider, (SELECT MIN(price_ugx) FROM service_packages p WHERE p.service_id=s.id) AS from_ugx,
      (SELECT COUNT(*) FROM gig_orders o JOIN gigs g ON g.id=o.gig_id WHERE g.service_id=s.id AND o.status='completed') AS done, ${ratingSql('r.service_id=s.id')}
      FROM services s JOIN users u ON u.id=s.user_id WHERE ${where.join(' AND ')} ORDER BY review_count DESC, s.created_at DESC LIMIT 24 OFFSET ${Math.max(0, Math.floor(q.page)) * 24}`).bind(...args).all<any>();
  return { services: results.map(svcCard), hasMore: results.length === 24, page: q.page };
}

export async function reviewsFor(db: D1Database, where: string, arg: string, limit = 20) {
  const { results } = await db.prepare(`SELECT r.id, r.rating, r.comment, r.reply, r.replied_at, r.created_at, u.username FROM reviews r JOIN users u ON u.id=r.reviewer_id WHERE ${where} AND r.status='visible' ORDER BY r.created_at DESC LIMIT ${limit}`).bind(arg).all<any>();
  return results.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, reply: r.reply, repliedAt: r.replied_at, reviewer: r.username, createdAt: r.created_at }));
}

export async function providerStats(db: D1Database, userId: string) {
  const [done, rate, since] = await Promise.all([
    db.prepare(`SELECT COUNT(*) n FROM gig_orders WHERE provider_id=? AND status='completed'`).bind(userId).first<{ n: number }>(),
    db.prepare(`SELECT ROUND(AVG(rating),1) a, COUNT(*) n FROM reviews WHERE provider_id=? AND status='visible'`).bind(userId).first<{ a: number | null; n: number }>(),
    db.prepare(`SELECT created_at FROM users WHERE id=?`).bind(userId).first<{ created_at: string }>(),
  ]);
  return { completed: done?.n ?? 0, rating: rate?.a ?? null, reviews: rate?.n ?? 0, since: since?.created_at ?? null };
}

export async function getService(db: D1Database, id: string, viewerId: string | null) {
  const s = await db.prepare(`SELECT s.*, u.username AS provider, u.status AS user_status FROM services s JOIN users u ON u.id=s.user_id WHERE s.id=?`).bind(id).first<any>();
  if (!s) return null;
  const mine = viewerId === s.user_id;
  if ((s.status !== 'active' || s.user_status !== 'active') && !mine) return null;
  const [pk, reviews, stats] = await Promise.all([
    db.prepare(`SELECT position, name, description, price_ugx, delivery_days FROM service_packages WHERE service_id=? ORDER BY position`).bind(id).all<any>(),
    reviewsFor(db, 'r.service_id=?1', id, 10), providerStats(db, s.user_id),
  ]);
  return {
    id: s.id, category: s.category, categoryLabel: CATEGORIES[s.category] ?? s.category, title: s.title, description: s.description, location: s.location, status: s.status, mine,
    provider: s.provider, providerStats: stats, createdAt: s.created_at, ...(mine ? { phone: s.phone } : {}),
    packages: pk.results.map((p) => ({ position: p.position, name: p.name, description: p.description, priceUgx: p.price_ugx, deliveryDays: p.delivery_days })), reviews,
  };
}

export async function myServices(db: D1Database, userId: string) {
  const { results } = await db.prepare(`SELECT s.*, u.username AS provider, (SELECT MIN(price_ugx) FROM service_packages p WHERE p.service_id=s.id) AS from_ugx, (SELECT COUNT(*) FROM gig_orders o JOIN gigs g ON g.id=o.gig_id WHERE g.service_id=s.id AND o.status='completed') AS done, ${ratingSql('r.service_id=s.id')} FROM services s JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND s.status<>'removed' ORDER BY s.created_at DESC`).bind(userId).all<any>();
  return results.map((s) => ({ ...svcCard(s), status: s.status }));
}

/** Order a package: the price comes from the server. Creates the private instant gig and an accepted offer, so the customer lands on the normal pay-into-escrow screen. */
export async function orderPackage(db: D1Database, serviceId: string, position: number, customerId: string, noteIn: unknown): Promise<{ offerId: string; orderId: string }> {
  const note = clean(noteIn, 300); if (note) screen(note);
  if (!(await rateLimit(db, `svc:order:${customerId}`, 10, 86400))) throw new GigError(429, 'You have ordered a lot today. Try again tomorrow.');
  const s = await db.prepare(`SELECT s.*, u.status AS user_status FROM services s JOIN users u ON u.id=s.user_id WHERE s.id=?`).bind(serviceId).first<any>();
  if (!s || s.status !== 'active' || s.user_status !== 'active') throw new GigError(404, 'This service is not available');
  if (s.user_id === customerId) throw new GigError(400, 'You cannot order your own service');
  const pkg = await db.prepare(`SELECT * FROM service_packages WHERE service_id=? AND position=?`).bind(serviceId, position).first<any>();
  if (!pkg) throw new GigError(404, 'Package not found');
  const gigId = crypto.randomUUID(); const offerId = crypto.randomUUID(); const now = iso();
  await db.batch([
    db.prepare(`INSERT INTO gigs (id,user_id,category,title,description,location,budget_ugx,status,offer_count,expires_at,created_at,updated_at,service_id) VALUES (?,?,?,?,?,?,?,'open',1,?,?,?,?)`)
      .bind(gigId, customerId, s.category, `${s.title}: ${pkg.name}`.slice(0, 80), `Ordered from the service "${s.title}", package "${pkg.name}". ${pkg.description}`.slice(0, 1500), s.location, pkg.price_ugx, iso(Date.now() + 2 * 86400_000), now, now, serviceId),
    db.prepare(`INSERT INTO gig_offers (id,gig_id,provider_id,price_ugx,turn,provider_phone,created_at,updated_at) VALUES (?,?,?,?,'customer',?,?,?)`).bind(offerId, gigId, s.user_id, pkg.price_ugx, s.phone, now, now),
    db.prepare(`INSERT INTO gig_messages (id,offer_id,sender_id,kind,price_ugx,body,created_at) VALUES (?,?,?,'offer',?,?,?)`).bind(crypto.randomUUID(), offerId, s.user_id, pkg.price_ugx, `${pkg.name}: ${pkg.description} (delivery ${pkg.delivery_days === 0 ? 'same day' : pkg.delivery_days + ' day' + (pkg.delivery_days === 1 ? '' : 's')})`, now),
    ...(note ? [db.prepare(`INSERT INTO gig_messages (id,offer_id,sender_id,kind,body,created_at) VALUES (?,?,?,'chat',?,?)`).bind(crypto.randomUUID(), offerId, customerId, note, now)] : []),
  ]);
  try {
    const orderId = await accept(db, offerId, customerId);
    await notify(db, s.user_id, 'service_ordered', 'New order', `Someone ordered "${pkg.name}" from "${s.title}". They are paying into escrow now. You will be told when it is paid.`);
    return { offerId, orderId };
  } catch (e) { await db.prepare(`UPDATE gigs SET status='removed' WHERE id=?`).bind(gigId).run(); throw e; }
}

export async function reportService(db: D1Database, id: string, userId: string, reason: unknown) {
  const s = await db.prepare(`SELECT user_id, status FROM services WHERE id=?`).bind(id).first<{ user_id: string; status: string }>();
  if (!s || s.status !== 'active') throw new GigError(404, 'Service not found');
  if (s.user_id === userId) throw new GigError(400, 'This is your own service');
  const ins = await db.prepare(`INSERT OR IGNORE INTO service_reports (service_id,user_id,reason,created_at) VALUES (?,?,?,?)`).bind(id, userId, clean(reason, 200) || null, iso()).run();
  if (ins.meta.changes !== 1) return;
  await db.batch([
    db.prepare(`UPDATE services SET report_count=report_count+1, updated_at=?2 WHERE id=?1`).bind(id, iso()),
    db.prepare(`UPDATE services SET status='hidden' WHERE id=?1 AND status='active' AND report_count>=?2`).bind(id, AUTO_HIDE_REPORTS),
  ]);
}

export async function moderateService(db: D1Database, id: string, to: 'active' | 'hidden' | 'removed') {
  const r = await db.prepare(`UPDATE services SET status=?2, updated_at=?3 WHERE id=?1 AND status IN ('active','paused','hidden','removed')`).bind(id, to, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(404, 'Service not found');
}

// ───────────────────────── reviews ─────────────────────────
export async function createReview(db: D1Database, orderId: string, userId: string, i: { rating: number; comment?: string }) {
  if (!Number.isInteger(i.rating) || i.rating < 1 || i.rating > 5) throw new GigError(400, 'Choose 1 to 5 stars');
  const comment = clean(i.comment, 300); if (comment) screen(comment);
  const o = await db.prepare(`SELECT o.id, o.customer_id, o.provider_id, o.status, o.title, g.service_id FROM gig_orders o JOIN gigs g ON g.id=o.gig_id WHERE o.id=?`).bind(orderId).first<any>();
  if (!o || o.customer_id !== userId) throw new GigError(404, 'Order not found');
  if (o.status !== 'completed') throw new GigError(409, 'You can review once the work is completed');
  try {
    await db.prepare(`INSERT INTO reviews (id,order_id,reviewer_id,provider_id,service_id,rating,comment,created_at) VALUES (?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), orderId, userId, o.provider_id, o.service_id ?? null, i.rating, comment || null, iso()).run();
  } catch (e: any) { if (String(e?.message).includes('UNIQUE')) throw new GigError(409, 'You already reviewed this order'); throw e; }
  await notify(db, o.provider_id, 'review_received', 'You got a review', `${'★'.repeat(i.rating)}${'☆'.repeat(5 - i.rating)} for "${o.title}"${comment ? `: ${comment.slice(0, 80)}` : ''}`);
}

export async function replyToReview(db: D1Database, reviewId: string, providerId: string, text: unknown) {
  const reply = clean(text, 300); if (reply.length < 2) throw new GigError(400, 'Write your reply'); screen(reply);
  const r = await db.prepare(`UPDATE reviews SET reply=?3, replied_at=?4 WHERE id=?1 AND provider_id=?2 AND reply IS NULL AND status='visible'`).bind(reviewId, providerId, reply, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'You already replied, or this review is not available');
}

export async function removeReview(db: D1Database, reviewId: string) {
  const r = await db.prepare(`UPDATE reviews SET status='removed' WHERE id=? AND status='visible'`).bind(reviewId).run();
  if (r.meta.changes !== 1) throw new GigError(404, 'Review not found');
}

export async function myReviewOfOrder(db: D1Database, orderId: string) {
  const r = await db.prepare(`SELECT id, rating, comment, reply FROM reviews WHERE order_id=? AND status='visible'`).bind(orderId).first<any>();
  return r ? { id: r.id, rating: r.rating, comment: r.comment, reply: r.reply } : null;
}

/** A provider's public profile. Only people who actually offer or have done services appear. */
export async function providerProfile(db: D1Database, username: string) {
  const u = await db.prepare(`SELECT id, username, created_at FROM users WHERE username=? AND status='active'`).bind(username.slice(0, 40)).first<{ id: string; username: string; created_at: string }>();
  if (!u) return null;
  const [stats, services, reviews] = await Promise.all([
    providerStats(db, u.id),
    db.prepare(`SELECT s.*, u.username AS provider, (SELECT MIN(price_ugx) FROM service_packages p WHERE p.service_id=s.id) AS from_ugx, (SELECT COUNT(*) FROM gig_orders o JOIN gigs g ON g.id=o.gig_id WHERE g.service_id=s.id AND o.status='completed') AS done, ${ratingSql('r.service_id=s.id')} FROM services s JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND s.status='active' ORDER BY s.created_at DESC`).bind(u.id).all<any>(),
    reviewsFor(db, 'r.provider_id=?1', u.id, 20),
  ]);
  if (!services.results.length && stats.completed === 0 && stats.reviews === 0) return null;
  return { username: u.username, since: u.created_at, stats, services: services.results.map(svcCard), reviews };
}
