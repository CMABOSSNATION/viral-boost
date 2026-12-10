import { notify } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { applyLedger, creditStatements } from '../lib/wallet';
import { getSetting } from '../lib/settings';
import { normalizeUgPhone } from '../payments/phone';

/**
 * Gigs and services (version 1: "Wanted"). A customer posts what they need; providers send offers; the two negotiate price
 * (an offer is "whose move is it" plus a price, with at most 6 counters in total); the customer pays into escrow; the provider
 * does the work; the customer confirms and the provider is paid minus the commission. Phone numbers stay hidden until payment.
 * Money rules are the marketplace's: price and split are fixed by the server, every money step is atomic and once-only.
 */
export class GigError extends Error { constructor(public status: number, message: string) { super(message); } }

export const CATEGORIES: Record<string, string> = {
  home_repair: 'Home repair and building', cleaning: 'Cleaning and laundry', tech: 'IT, phones and computers', design: 'Design and printing', writing: 'Writing and translation',
  tutoring: 'Tutoring and lessons', events: 'Events, DJ, MC and photo', music_media: 'Music, video and studio', beauty: 'Beauty and fashion', delivery: 'Errands and delivery',
  farm: 'Farm and casual labour', other: 'Other',
};
export const GIG_MIN_UGX = 10_000; export const GIG_MAX_UGX = 5_000_000; export const MAX_COUNTERS = 6;
const MAX_OPEN_GIGS = 5; const AUTO_HIDE_REPORTS = 3;
const iso = (d = Date.now()) => new Date(d).toISOString();
export const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;
export const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

const SCAM: [RegExp, string][] = [
  [/(registration|booking|processing|admin|agent|advance|upfront)\s+(fee|payment)|pay\s+(me|us)\s+(first|outside|directly)|outside\s+(the\s+)?(site|app|viral\s*boost)|send\s+(me|us)\s+(money|mobile\s*money|momo|airtel)/i, 'Do not ask for money or payment outside VIRAL BOOST. Payment is held safely here.'],
  [/\b(nude|nudity|topless|naked|sex|sexy|escort|massage\s+happy|xxx|porn|erotic|adult\s+(film|video|content))\b/i, 'Adult services are not allowed on VIRAL BOOST.'],
  [/\b(gun|firearm|ammunition|weed|cannabis|marijuana|cocaine|heroin|drugs?|fake\s+(id|passport|certificate|degree)|counterfeit)\b/i, 'That kind of service is not allowed on VIRAL BOOST.'],
  [/\b(doctor|nurse|prescription|abortion|loan|forex|crypto|bitcoin|investment|visa|passport|immigration|lawyer|legal\s+advice)\b/i, 'Medical, legal, loan, visa and investment services are not available here yet.'],
  [/\b(guaranteed|get\s+rich|easy\s+money|fast\s+money)\b/i, 'This does not look like a real gig.'],
];
/** Before payment, phone numbers and outside links stay out of every text so the deal stays on VIRAL BOOST. */
const CONTACT = /(\+?\d[\d\s().-]{8,}\d)|(https?:\/\/)|(www\.)|(\S+@\S+\.\S+)|\bwhats\s?app\b|\btelegram\b|\bsignal\b|\bcall\s+me\b/i;
export const screen = (text: string, contact = true) => {
  for (const [re, msg] of SCAM) if (re.test(text)) throw new GigError(400, msg);
  if (contact && CONTACT.test(text)) throw new GigError(400, 'Do not put phone numbers, WhatsApp, email or links here. Contact details are shared after payment.');
};

export async function gigSettings(db: D1Database) {
  const [pct, days] = await Promise.all([getSetting<number>(db, 'gig_commission_percent', 10), getSetting<number>(db, 'gig_auto_release_days', 7)]);
  return { commissionPercent: Number.isFinite(pct) && pct >= 0 && pct <= 50 ? pct : 10, autoReleaseDays: Number.isFinite(days) && days >= 1 && days <= 30 ? Math.floor(days) : 7 };
}

// ───────────────────────── gigs ─────────────────────────
export interface GigRow { id: string; user_id: string; category: string; title: string; description: string; location: string; budget_ugx: number; deadline: string | null; status: string; report_count: number; offer_count: number; expires_at: string; created_at: string; updated_at: string }
export interface GigInput { category: string; title: string; description: string; location: string; budgetUgx: number; deadline?: string | null }

export function validateGig(i: GigInput) {
  const title = clean(i.title, 80); const description = clean(i.description, 1500); const location = clean(i.location, 60);
  if (!(i.category in CATEGORIES)) throw new GigError(400, 'Choose a category');
  if (title.length < 5) throw new GigError(400, 'Give the gig a clear title (at least 5 characters)');
  if (description.length < 30) throw new GigError(400, 'Describe what you need, where and when (at least 30 characters)');
  if (location.length < 2) throw new GigError(400, 'Where is the work?');
  if (!Number.isSafeInteger(i.budgetUgx) || i.budgetUgx < GIG_MIN_UGX || i.budgetUgx > GIG_MAX_UGX) throw new GigError(400, `Your budget must be between ${ugx(GIG_MIN_UGX)} and ${ugx(GIG_MAX_UGX)}`);
  screen(`${title}\n${description}\n${location}`);
  let deadline: string | null = null; let expires = Date.now() + 30 * 86400_000;
  if (i.deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(i.deadline) || Number.isNaN(Date.parse(i.deadline))) throw new GigError(400, 'Enter the date you need it by');
    const end = Date.parse(i.deadline + 'T23:59:59Z');
    if (end < Date.now()) throw new GigError(400, 'That date has already passed');
    if (end > Date.now() + 180 * 86400_000) throw new GigError(400, 'The date can be at most 6 months away');
    deadline = i.deadline; expires = Math.min(Math.max(expires, Date.now() + 86400_000), end + 86400_000);
  }
  return { category: i.category, title, description, location, budgetUgx: i.budgetUgx, deadline, expiresAt: iso(expires) };
}

export const gigView = (g: GigRow & { poster?: string | null }) => ({
  id: g.id, category: g.category, categoryLabel: CATEGORIES[g.category] ?? g.category, title: g.title, description: g.description, location: g.location, budgetUgx: g.budget_ugx,
  deadline: g.deadline, status: g.status, offers: g.offer_count, createdAt: g.created_at, poster: g.poster ?? null,
});

export async function createGig(db: D1Database, userId: string, input: GigInput): Promise<GigRow> {
  const v = validateGig(input);
  if (!(await rateLimit(db, `gig:post:${userId}`, 5, 86400))) throw new GigError(429, 'You have posted a lot today. Try again tomorrow.');
  const n = await db.prepare(`SELECT COUNT(*) c FROM gigs WHERE user_id=? AND status='open' AND expires_at>?`).bind(userId, iso()).first<{ c: number }>();
  if ((n?.c ?? 0) >= MAX_OPEN_GIGS) throw new GigError(409, `You can have ${MAX_OPEN_GIGS} open gigs at a time. Close one first.`);
  const id = crypto.randomUUID(); const now = iso();
  await db.prepare(`INSERT INTO gigs (id,user_id,category,title,description,location,budget_ugx,deadline,expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, userId, v.category, v.title, v.description, v.location, v.budgetUgx, v.deadline, v.expiresAt, now, now).run();
  return (await db.prepare(`SELECT * FROM gigs WHERE id=?`).bind(id).first<GigRow>())!;
}

export async function listGigs(db: D1Database, q: { category?: string; q?: string; location?: string; page: number }) {
  const where = [`g.status='open'`, `g.expires_at > ?1`, `g.service_id IS NULL`]; const args: unknown[] = [iso()];
  if (q.category && q.category in CATEGORIES) { args.push(q.category); where.push(`g.category=?${args.length}`); }
  const t = (q.q ?? '').replace(/[%_]/g, '').trim().slice(0, 60); if (t) { args.push(`%${t}%`); where.push(`(g.title LIKE ?${args.length} OR g.description LIKE ?${args.length})`); }
  const l = (q.location ?? '').replace(/[%_]/g, '').trim().slice(0, 40); if (l) { args.push(`%${l}%`); where.push(`g.location LIKE ?${args.length}`); }
  const { results } = await db.prepare(`SELECT g.*, u.username AS poster FROM gigs g JOIN users u ON u.id=g.user_id WHERE ${where.join(' AND ')} ORDER BY g.created_at DESC LIMIT 24 OFFSET ${Math.max(0, Math.floor(q.page)) * 24}`).bind(...args).all<GigRow & { poster: string }>();
  return { gigs: results.map(gigView), hasMore: results.length === 24, page: q.page };
}

/** A gig page. Everyone reads an open gig. The poster also sees every offer; a provider sees their own. */
export async function getGig(db: D1Database, id: string, viewerId: string | null) {
  const g = await db.prepare(`SELECT g.*, u.username AS poster FROM gigs g JOIN users u ON u.id=g.user_id WHERE g.id=?`).bind(id).first<GigRow & { poster: string }>();
  if (!g) return null;
  const mine = viewerId === g.user_id;
  const open = g.status === 'open' && g.expires_at > iso() && !(g as any).service_id;
  const myOffer = viewerId && !mine ? await db.prepare(`SELECT id, price_ugx, turn, status FROM gig_offers WHERE gig_id=? AND provider_id=?`).bind(id, viewerId).first<{ id: string; price_ugx: number; turn: string; status: string }>() : null;
  if (!open && !mine && !myOffer) return null;
  let offers: unknown[] = [];
  if (mine) {
    const { results } = await db.prepare(`SELECT o.id, o.price_ugx, o.turn, o.status, o.counters, o.created_at, u.username, (SELECT body FROM gig_messages m WHERE m.offer_id=o.id AND m.kind='offer' LIMIT 1) AS message, (SELECT ROUND(AVG(rating),1) FROM reviews r WHERE r.provider_id=o.provider_id AND r.status='visible') AS avg_rating, (SELECT COUNT(*) FROM reviews r WHERE r.provider_id=o.provider_id AND r.status='visible') AS review_count FROM gig_offers o JOIN users u ON u.id=o.provider_id WHERE o.gig_id=? AND o.status IN ('open','accepted') ORDER BY o.updated_at DESC LIMIT 50`).bind(id).all<any>();
    offers = results.map((o) => ({ id: o.id, priceUgx: o.price_ugx, yourMove: o.turn === 'customer', status: o.status, counters: o.counters, provider: o.username, message: o.message, createdAt: o.created_at, rating: o.avg_rating ?? null, reviews: o.review_count ?? 0 }));
  }
  const order = (mine || myOffer) ? await db.prepare(`SELECT id, status FROM gig_orders WHERE gig_id=? AND status<>'cancelled' ORDER BY created_at DESC LIMIT 1`).bind(id).first<{ id: string; status: string }>() : null;
  return { ...gigView(g), open, mine, offersList: offers, myOffer: myOffer ? { id: myOffer.id, priceUgx: myOffer.price_ugx, yourMove: myOffer.turn === 'provider', status: myOffer.status } : null, order: order && (mine || myOffer?.status === 'accepted') ? order : null };
}

// ───────────────────────── offers and negotiation ─────────────────────────
interface OfferRow { id: string; gig_id: string; provider_id: string; price_ugx: number; turn: 'customer' | 'provider'; counters: number; provider_phone: string; status: string }
const priceOk = (p: unknown): number => { if (!Number.isSafeInteger(p) || (p as number) < GIG_MIN_UGX || (p as number) > GIG_MAX_UGX) throw new GigError(400, `The price must be between ${ugx(GIG_MIN_UGX)} and ${ugx(GIG_MAX_UGX)}`); return p as number; };
const addMsg = (db: D1Database, offerId: string, sender: string, kind: string, body: string, price: number | null) =>
  db.prepare(`INSERT INTO gig_messages (id,offer_id,sender_id,kind,price_ugx,body,created_at) VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), offerId, sender, kind, price, body, iso());

export async function createOffer(db: D1Database, gigId: string, providerId: string, i: { priceUgx: number; message: string; phone: string }) {
  const price = priceOk(i.priceUgx); const message = clean(i.message, 500); const phone = normalizeUgPhone(String(i.phone ?? ''));
  if (message.length < 10) throw new GigError(400, 'Tell the customer why you are right for this (at least 10 characters)');
  if (!phone) throw new GigError(400, 'Enter your mobile number. It is shown to the customer only after they pay.');
  screen(message);
  if (!(await rateLimit(db, `gig:offer:${providerId}`, 30, 86400))) throw new GigError(429, 'You have sent a lot of offers today. Try again tomorrow.');
  const g = await db.prepare(`SELECT * FROM gigs WHERE id=?`).bind(gigId).first<GigRow>();
  if (!g || g.status !== 'open' || g.expires_at <= iso()) throw new GigError(404, 'This gig is no longer open');
  if (g.user_id === providerId) throw new GigError(400, 'You cannot make an offer on your own gig');
  const id = crypto.randomUUID(); const now = iso();
  try {
    await db.batch([
      db.prepare(`INSERT INTO gig_offers (id,gig_id,provider_id,price_ugx,turn,provider_phone,created_at,updated_at) VALUES (?,?,?,?,'customer',?,?,?)`).bind(id, gigId, providerId, price, phone, now, now),
      addMsg(db, id, providerId, 'offer', message, price),
      db.prepare(`UPDATE gigs SET offer_count=offer_count+1, updated_at=? WHERE id=?`).bind(now, gigId),
    ]);
  } catch (e: any) { if (String(e?.message).includes('UNIQUE')) throw new GigError(409, 'You already made an offer on this gig. Open it from My gigs.'); throw e; }
  const who = await db.prepare(`SELECT username FROM users WHERE id=?`).bind(providerId).first<{ username: string }>();
  await notify(db, g.user_id, 'gig_offer', 'New offer on your gig', `@${who?.username ?? 'someone'} offered ${ugx(price)} for "${g.title}".`);
  return id;
}

async function loadOffer(db: D1Database, offerId: string, userId: string) {
  const o = await db.prepare(`SELECT o.*, g.user_id AS customer_id, g.title, g.status AS gig_status, g.expires_at AS gig_expires FROM gig_offers o JOIN gigs g ON g.id=o.gig_id WHERE o.id=?`).bind(offerId).first<OfferRow & { customer_id: string; title: string; gig_status: string; gig_expires: string }>();
  if (!o || (o.customer_id !== userId && o.provider_id !== userId)) throw new GigError(404, 'Offer not found');
  return { o, role: (o.customer_id === userId ? 'customer' : 'provider') as 'customer' | 'provider' };
}

export async function getThread(db: D1Database, offerId: string, userId: string) {
  const { o, role } = await loadOffer(db, offerId, userId);
  const { results } = await db.prepare(`SELECT m.id, m.sender_id, m.kind, m.price_ugx, m.body, m.created_at, u.username FROM gig_messages m JOIN users u ON u.id=m.sender_id WHERE m.offer_id=? ORDER BY m.created_at ASC LIMIT 200`).bind(offerId).all<any>();
  const order = await db.prepare(`SELECT id, status FROM gig_orders WHERE offer_id=? ORDER BY created_at DESC LIMIT 1`).bind(offerId).first<{ id: string; status: string }>();
  const counterpart = await db.prepare(`SELECT username FROM users WHERE id=?`).bind(role === 'customer' ? o.provider_id : o.customer_id).first<{ username: string }>();
  return {
    id: o.id, gigId: o.gig_id, title: o.title, role, status: o.status, priceUgx: o.price_ugx, yourMove: o.turn === role, countersLeft: Math.max(0, MAX_COUNTERS - o.counters), counterpart: counterpart?.username ?? '',
    order: order && order.status !== 'cancelled' ? order : null,
    messages: results.map((m) => ({ id: m.id, mine: m.sender_id === userId, kind: m.kind, priceUgx: m.price_ugx, body: m.body, from: m.username, createdAt: m.created_at })),
  };
}

const live = (o: { status: string; gig_status: string; gig_expires: string }) => { if (o.status !== 'open') throw new GigError(409, 'This offer is closed'); if (o.gig_status !== 'open' || o.gig_expires <= iso()) throw new GigError(409, 'This gig is no longer open'); };

export async function counter(db: D1Database, offerId: string, userId: string, i: { priceUgx: number; message?: string }) {
  const { o, role } = await loadOffer(db, offerId, userId); live(o);
  if (o.turn !== role) throw new GigError(409, 'Wait for the other person to answer first');
  if (o.counters >= MAX_COUNTERS) throw new GigError(409, 'No more counter-offers. Accept or decline the current price.');
  const price = priceOk(i.priceUgx); const message = clean(i.message, 300); if (message) screen(message);
  if (price === o.price_ugx) throw new GigError(400, 'That is the same price. Accept it, or suggest a different one.');
  const next = role === 'customer' ? 'provider' : 'customer';
  const r = await db.prepare(`UPDATE gig_offers SET price_ugx=?2, turn=?3, counters=counters+1, updated_at=?4 WHERE id=?1 AND status='open' AND turn=?5 AND counters<?6`).bind(offerId, price, next, iso(), role, MAX_COUNTERS).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'The offer changed. Open it again.');
  await addMsg(db, offerId, userId, 'counter', message || `Suggested ${ugx(price)}`, price).run();
  await notify(db, role === 'customer' ? o.provider_id : o.customer_id, 'gig_counter', 'New price suggested', `${ugx(price)} for "${o.title}". Open My gigs to answer.`);
}

export async function chat(db: D1Database, offerId: string, userId: string, body: unknown) {
  const { o, role } = await loadOffer(db, offerId, userId);
  const text = clean(body, 500); if (text.length < 1) throw new GigError(400, 'Write a message');
  const paid = !!(await db.prepare(`SELECT 1 FROM gig_orders WHERE offer_id=? AND status IN ('paid','completed','disputed')`).bind(offerId).first());
  if (!paid) { if (o.status !== 'open') throw new GigError(409, 'This offer is closed'); screen(text); } else screen(text, false);
  if (!(await rateLimit(db, `gig:msg:${userId}`, 120, 86400))) throw new GigError(429, 'Too many messages today.');
  await addMsg(db, offerId, userId, 'chat', text, null).run();
  await notify(db, role === 'customer' ? o.provider_id : o.customer_id, 'gig_message', 'New message', `About "${o.title}": ${text.slice(0, 80)}`);
}

export async function decline(db: D1Database, offerId: string, userId: string) {
  const { o, role } = await loadOffer(db, offerId, userId);
  const next = role === 'provider' ? 'withdrawn' : 'declined';
  const r = await db.prepare(`UPDATE gig_offers SET status=?2, updated_at=?3 WHERE id=?1 AND status='open'`).bind(offerId, next, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'This offer is already closed');
  await addMsg(db, offerId, userId, 'system', role === 'provider' ? 'The provider withdrew the offer.' : 'The customer declined the offer.', null).run();
  await notify(db, role === 'customer' ? o.provider_id : o.customer_id, 'gig_declined', role === 'customer' ? 'Offer declined' : 'Offer withdrawn', `"${o.title}"`);
}

/** The side whose move it is accepts the price on the table: an escrow order is created and the customer is asked to pay. */
export async function accept(db: D1Database, offerId: string, userId: string) {
  const { o, role } = await loadOffer(db, offerId, userId); live(o);
  if (o.turn !== role) throw new GigError(409, 'You can only accept a price the other person suggested');
  const s = await gigSettings(db); const price = o.price_ugx;
  const commission = Math.round((price * s.commissionPercent) / 100); const providerAmount = price - commission;
  if (providerAmount <= 0) throw new GigError(400, 'This price is too low');
  const id = crypto.randomUUID(); const now = iso();
  try {
    await db.batch([
      db.prepare(`INSERT INTO gig_orders (id,gig_id,offer_id,customer_id,provider_id,title,price_ugx,commission_ugx,provider_amount_ugx,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, o.gig_id, o.id, o.customer_id, o.provider_id, o.title, price, commission, providerAmount, now),
      db.prepare(`UPDATE gig_offers SET status='accepted', updated_at=?2 WHERE id=?1 AND status='open'`).bind(o.id, now),
    ]);
  } catch (e: any) { if (String(e?.message).includes('UNIQUE')) throw new GigError(409, 'Another offer on this gig is already being paid. Wait a few minutes.'); throw e; }
  await addMsg(db, offerId, userId, 'system', `Price agreed: ${ugx(price)}. The customer pays into escrow, then contact details are shared.`, price).run();
  await notify(db, o.customer_id, 'gig_accepted', 'Offer accepted: pay to start', `${ugx(price)} for "${o.title}". Your money is held safely until you confirm the work is done.`);
  if (role === 'customer') await notify(db, o.provider_id, 'gig_accepted', 'Your offer was accepted!', `${ugx(price)} for "${o.title}". The customer is paying now.`);
  return id;
}

// ───────────────────────── orders: pay, deliver, release, dispute ─────────────────────────
export interface GigOrderRow { id: string; gig_id: string; offer_id: string; customer_id: string; provider_id: string; title: string; price_ugx: number; commission_ugx: number; provider_amount_ugx: number; status: string; pay_method: string | null; payment_id: string | null; customer_phone: string | null; paid_at: string | null; delivered_at: string | null; auto_release_at: string | null; completed_at: string | null; dispute_reason: string | null; resolution_note: string | null; created_at: string }

/** The statements that mark an order paid and tell the world. Used inside the SAME batch as the payment record, so money and order can never disagree. */
export function paidStatements(db: D1Database, orderId: string, method: 'wallet' | 'momo', paymentId: string | null, contactPhone: string | null, autoReleaseDays: number, now: string): D1PreparedStatement[] {
  return [
    db.prepare(`UPDATE gig_orders SET status='paid', pay_method=?2, payment_id=?3, customer_phone=COALESCE(?4,customer_phone), paid_at=?5, auto_release_at=?6 WHERE id=?1 AND status='awaiting_payment'`)
      .bind(orderId, method, paymentId, contactPhone, now, iso(Date.parse(now) + autoReleaseDays * 86400_000)),
    db.prepare(`UPDATE gigs SET status='filled', updated_at=?2 WHERE id=(SELECT gig_id FROM gig_orders WHERE id=?1 AND status='paid') AND status='open'`).bind(orderId, now),
    db.prepare(`UPDATE gig_offers SET status='closed', updated_at=?2 WHERE gig_id=(SELECT gig_id FROM gig_orders WHERE id=?1 AND status='paid') AND status='open'`).bind(orderId, now),
  ];
}
/** After the batch above: told once, only if this call is the one that made it paid. */
export async function announcePaid(db: D1Database, orderId: string) {
  const o = await db.prepare(`SELECT * FROM gig_orders WHERE id=? AND status='paid'`).bind(orderId).first<GigOrderRow>();
  if (!o) return;
  const first = await db.prepare(`INSERT OR IGNORE INTO gig_messages (id,offer_id,sender_id,kind,body,created_at) SELECT ?1,?2,?3,'system','Payment received and held safely. Contact details are now shared. Do the work, then the customer confirms.',?4 WHERE NOT EXISTS (SELECT 1 FROM gig_messages WHERE offer_id=?2 AND kind='system' AND body LIKE 'Payment received%')`)
    .bind(crypto.randomUUID(), o.offer_id, o.customer_id, iso()).run();
  if (first.meta.changes !== 1) return;
  await notify(db, o.provider_id, 'gig_paid', 'Payment received: start the job', `${ugx(o.price_ugx)} for "${o.title}" is held safely. Open My gigs to see the customer's contact details.`);
  await notify(db, o.customer_id, 'gig_paid', 'Payment received', `Your ${ugx(o.price_ugx)} for "${o.title}" is held safely until you confirm the work is done.`);
}

export async function payWithWallet(db: D1Database, orderId: string, userId: string, contactPhone: unknown) {
  const phone = normalizeUgPhone(String(contactPhone ?? '')); if (!phone) throw new GigError(400, 'Enter your mobile number. It is shown to the provider after you pay.');
  const o = await db.prepare(`SELECT * FROM gig_orders WHERE id=?`).bind(orderId).first<GigOrderRow>();
  if (!o || o.customer_id !== userId) throw new GigError(404, 'Order not found');
  if (o.status !== 'awaiting_payment') throw new GigError(409, 'This order is already paid or closed');
  if (await db.prepare(`SELECT 1 FROM direct_payments WHERE purpose='gig' AND target_id=? AND status='pending' AND expires_at>? LIMIT 1`).bind(orderId, iso()).first()) throw new GigError(409, 'A mobile money request is already waiting for this order.');
  const spent = await applyLedger(db, { userId, type: 'spend', amount: -o.price_ugx, reference: `gigpay:${orderId}`, description: `Gig: ${o.title}`.slice(0, 80) });
  if (spent === 'insufficient') throw new GigError(402, 'Not enough money in your wallet.');
  const s = await gigSettings(db);
  const res = await db.batch(paidStatements(db, orderId, 'wallet', null, phone, s.autoReleaseDays, iso()));
  if (res[0].meta.changes !== 1 && spent === 'applied') await applyLedger(db, { userId, type: 'refund', amount: o.price_ugx, reference: `gigdup:${orderId}`, description: 'Gig order already paid: refund' });
  await announcePaid(db, orderId);
}

export async function markDelivered(db: D1Database, orderId: string, userId: string) {
  const now = iso();
  const r = await db.prepare(`UPDATE gig_orders SET delivered_at=?3, auto_release_at=MAX(COALESCE(auto_release_at,''), ?4) WHERE id=?1 AND provider_id=?2 AND status='paid' AND delivered_at IS NULL`).bind(orderId, userId, now, iso(Date.now() + 3 * 86400_000)).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'Already marked, or the order is not active.');
  const o = await db.prepare(`SELECT customer_id, title, offer_id FROM gig_orders WHERE id=?`).bind(orderId).first<{ customer_id: string; title: string; offer_id: string }>();
  if (o) { await addMsg(db, o.offer_id, userId, 'system', 'The provider says the work is done. Please check it and confirm, or report a problem.', null).run(); await notify(db, o.customer_id, 'gig_delivered', 'The work is marked done', `Check "${o.title}" and tap Confirm to pay the provider, or report a problem.`); }
}

/** Pay the provider (customer confirmed, auto-release, or admin). The credit is in the SAME transaction as the status change. */
export async function releaseOrder(db: D1Database, id: string, by: 'customer' | 'auto' | 'admin', note?: string): Promise<boolean> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE gig_orders SET status='completed', completed_at=?2, resolved_by=?3, resolution_note=COALESCE(?4,resolution_note) WHERE id=?1 AND status IN ('paid','disputed')`).bind(id, now, by, note ?? null),
    ...creditStatements(db, { type: 'reward', reference: `gig:${id}`, description: 'Payment for a gig', fromSql: "gig_orders o WHERE o.id=?S AND o.status='completed'", userCol: 'o.provider_id', amountCol: 'o.provider_amount_ugx', sourceId: id }),
  ]);
  if (res[0].meta.changes !== 1) return false;
  const o = await db.prepare(`SELECT provider_id, customer_id, title, provider_amount_ugx FROM gig_orders WHERE id=?`).bind(id).first<any>();
  if (o) { await notify(db, o.provider_id, 'gig_completed', 'You have been paid', `${ugx(o.provider_amount_ugx)} for "${o.title}" is now in your wallet.`); if (by !== 'customer') await notify(db, o.customer_id, 'gig_completed', 'Gig completed', `"${o.title}" was marked complete.`); }
  return true;
}

export async function refundOrder(db: D1Database, id: string, note?: string): Promise<boolean> {
  const now = iso();
  const res = await db.batch([
    db.prepare(`UPDATE gig_orders SET status='refunded', completed_at=?2, resolved_by='admin', resolution_note=COALESCE(?3,resolution_note) WHERE id=?1 AND status IN ('paid','disputed')`).bind(id, now, note ?? null),
    ...creditStatements(db, { type: 'refund', reference: `gigrefund:${id}`, description: 'Gig refund', fromSql: "gig_orders o WHERE o.id=?S AND o.status='refunded'", userCol: 'o.customer_id', amountCol: 'o.price_ugx', sourceId: id }),
  ]);
  if (res[0].meta.changes !== 1) return false;
  const o = await db.prepare(`SELECT customer_id, provider_id, title, price_ugx FROM gig_orders WHERE id=?`).bind(id).first<any>();
  if (o) { await notify(db, o.customer_id, 'gig_refunded', 'Gig refunded', `${ugx(o.price_ugx)} for "${o.title}" was added to your wallet.`); await notify(db, o.provider_id, 'gig_refunded', 'Gig refunded to the customer', `The order for "${o.title}" was refunded after review.`); }
  return true;
}

export async function confirmOrder(db: D1Database, id: string, userId: string) {
  const o = await db.prepare(`SELECT customer_id, status FROM gig_orders WHERE id=?`).bind(id).first<{ customer_id: string; status: string }>();
  if (!o || o.customer_id !== userId) throw new GigError(404, 'Order not found');
  if (o.status !== 'paid') throw new GigError(409, 'This order cannot be confirmed now.');
  await releaseOrder(db, id, 'customer');
}
export async function disputeOrder(db: D1Database, id: string, userId: string, reason: unknown) {
  const text = clean(reason, 300); if (text.length < 5) throw new GigError(400, 'Tell us what went wrong');
  const r = await db.prepare(`UPDATE gig_orders SET status='disputed', dispute_reason=?3, disputed_at=?4 WHERE id=?1 AND customer_id=?2 AND status='paid'`).bind(id, userId, text, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'This order cannot be disputed now.');
  const o = await db.prepare(`SELECT provider_id, title FROM gig_orders WHERE id=?`).bind(id).first<{ provider_id: string; title: string }>();
  if (o) await notify(db, o.provider_id, 'gig_disputed', 'The customer reported a problem', `"${o.title}" is under review. Payment is on hold until we decide.`);
}

export function orderView(o: GigOrderRow & { customer_name?: string; provider_name?: string; provider_phone?: string | null }, me: string) {
  const customer = o.customer_id === me; const open = ['paid', 'completed', 'disputed'].includes(o.status);
  return {
    id: o.id, gigId: o.gig_id, offerId: o.offer_id, title: o.title, priceUgx: o.price_ugx, status: o.status, role: customer ? 'customer' : 'provider', counterpart: customer ? o.provider_name : o.customer_name,
    createdAt: o.created_at, paidAt: o.paid_at, deliveredAt: o.delivered_at, autoReleaseAt: o.auto_release_at, completedAt: o.completed_at, disputeReason: o.dispute_reason, resolutionNote: o.resolution_note,
    contactPhone: open ? (customer ? o.provider_phone ?? null : o.customer_phone) : null,
    commissionUgx: customer ? undefined : o.commission_ugx, youGetUgx: customer ? undefined : o.provider_amount_ugx,
  };
}
export async function getOrderFor(db: D1Database, id: string, userId: string) {
  const o = await db.prepare(`SELECT o.*, uc.username AS customer_name, up.username AS provider_name, f.provider_phone FROM gig_orders o JOIN users uc ON uc.id=o.customer_id JOIN users up ON up.id=o.provider_id JOIN gig_offers f ON f.id=o.offer_id WHERE o.id=?`).bind(id).first<any>();
  if (!o || (o.customer_id !== userId && o.provider_id !== userId)) return null;
  return o as GigOrderRow & { customer_name: string; provider_name: string; provider_phone: string };
}

export async function mine(db: D1Database, userId: string) {
  const [gigs, offers, orders] = await Promise.all([
    db.prepare(`SELECT * FROM gigs WHERE user_id=? AND service_id IS NULL ORDER BY created_at DESC LIMIT 30`).bind(userId).all<GigRow>(),
    db.prepare(`SELECT o.id, o.price_ugx, o.turn, o.status, g.title, g.id AS gig_id FROM gig_offers o JOIN gigs g ON g.id=o.gig_id WHERE o.provider_id=? ORDER BY o.updated_at DESC LIMIT 30`).bind(userId).all<any>(),
    db.prepare(`SELECT o.*, uc.username AS customer_name, up.username AS provider_name, f.provider_phone FROM gig_orders o JOIN users uc ON uc.id=o.customer_id JOIN users up ON up.id=o.provider_id JOIN gig_offers f ON f.id=o.offer_id WHERE (o.customer_id=?1 OR o.provider_id=?1) AND o.status<>'cancelled' ORDER BY o.created_at DESC LIMIT 30`).bind(userId).all<any>(),
  ]);
  return {
    gigs: gigs.results.map(gigView), offers: offers.results.map((o) => ({ id: o.id, gigId: o.gig_id, title: o.title, priceUgx: o.price_ugx, yourMove: o.turn === 'provider' && o.status === 'open', status: o.status })),
    orders: orders.results.map((o) => orderView(o, userId)),
  };
}

export async function closeGig(db: D1Database, id: string, userId: string) {
  const r = await db.prepare(`UPDATE gigs SET status='closed', updated_at=?3 WHERE id=?1 AND user_id=?2 AND status='open' AND NOT EXISTS (SELECT 1 FROM gig_orders WHERE gig_id=?1 AND status IN ('awaiting_payment','paid','disputed'))`).bind(id, userId, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(409, 'This gig cannot be closed now (it may be waiting for payment or in progress).');
  await db.prepare(`UPDATE gig_offers SET status='closed', updated_at=? WHERE gig_id=? AND status='open'`).bind(iso(), id).run();
}

export async function reportGig(db: D1Database, id: string, userId: string, reason: unknown) {
  const g = await db.prepare(`SELECT user_id, status FROM gigs WHERE id=?`).bind(id).first<{ user_id: string; status: string }>();
  if (!g || g.status !== 'open') throw new GigError(404, 'Gig not found');
  if (g.user_id === userId) throw new GigError(400, 'This is your own gig');
  const ins = await db.prepare(`INSERT OR IGNORE INTO gig_reports (gig_id,user_id,reason,created_at) VALUES (?,?,?,?)`).bind(id, userId, clean(reason, 200) || null, iso()).run();
  if (ins.meta.changes !== 1) return;
  await db.batch([
    db.prepare(`UPDATE gigs SET report_count=report_count+1, updated_at=?2 WHERE id=?1`).bind(id, iso()),
    db.prepare(`UPDATE gigs SET status='hidden' WHERE id=?1 AND status='open' AND report_count>=?2`).bind(id, AUTO_HIDE_REPORTS),
  ]);
}

export async function moderateGig(db: D1Database, id: string, to: 'open' | 'hidden' | 'removed') {
  const r = await db.prepare(`UPDATE gigs SET status=?2, updated_at=?3 WHERE id=?1 AND status IN ('open','hidden','removed')`).bind(id, to, iso()).run();
  if (r.meta.changes !== 1) throw new GigError(404, 'Gig not found');
}

/** Cron: pay providers whose customers never answered, cancel abandoned checkouts, expire old gigs. */
export async function gigHousekeeping(db: D1Database) {
  const now = iso();
  const { results } = await db.prepare(`SELECT id FROM gig_orders WHERE status='paid' AND auto_release_at IS NOT NULL AND auto_release_at <= ? LIMIT 25`).bind(now).all<{ id: string }>();
  for (const r of results) await releaseOrder(db, r.id, 'auto');
  await db.batch([
    db.prepare(`UPDATE gig_offers SET status='closed', updated_at=?1 WHERE id IN (SELECT offer_id FROM gig_orders WHERE status='awaiting_payment' AND created_at < ?2 AND NOT EXISTS (SELECT 1 FROM direct_payments d WHERE d.purpose='gig' AND d.target_id=gig_orders.id AND d.status='pending'))`).bind(now, iso(Date.now() - 24 * 3600_000)),
    db.prepare(`UPDATE gig_orders SET status='cancelled' WHERE status='awaiting_payment' AND created_at < ? AND NOT EXISTS (SELECT 1 FROM direct_payments d WHERE d.purpose='gig' AND d.target_id=gig_orders.id AND d.status='pending')`).bind(iso(Date.now() - 24 * 3600_000)),
    db.prepare(`UPDATE gigs SET status='expired', updated_at=?1 WHERE status='open' AND expires_at < ?1`).bind(now),
  ]);
  return results.length;
}
