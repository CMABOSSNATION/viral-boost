import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { applyLedger } from '../lib/wallet';
import { marketSettings } from '../lib/money';
import { sniff } from './files';
import { safePage } from '../lib/security';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const marketRoutes = new Hono<Ctx>();
export const adminMarketRoutes = new Hono<Ctx>();

export const CATEGORIES = ['Phones & electronics', 'Fashion & clothing', 'Home & furniture', 'Vehicles', 'Property', 'Food & farming', 'Beauty & health', 'Services', 'Jobs', 'Books & education', 'Kids & baby', 'Sports & hobbies', 'Other'] as const;
const CONDITIONS = ['new', 'used', 'na'] as const;
const BOOST_FALLBACK = 1000;       // UGX; the live price is the admin setting market_boost_ugx
const BOOST_DAYS = 7;
const MAX_PHOTOS = 4;
const MIN_PRICE = 500;             // UGX: every item must have a real price because buying happens inside the app
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_ACTIVE_PER_USER = 30;
const AUTO_HIDE_REPORTS = 3;
const iso = () => new Date().toISOString();
const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

/** Digits only, Uganda-style numbers (07..) become 2567.. so WhatsApp links work. */
function normalizePhone(raw: string): string | null {
  let d = raw.replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 10) d = '256' + d.slice(1);
  return d.length >= 9 && d.length <= 15 ? d : null;
}

const summary = (r: any, now: string) => ({
  id: r.id, title: r.title, price: r.price_ugx, category: r.category, condition: r.condition, location: r.location,
  cover: r.photos > 0 ? `/api/market/${r.id}/photo/0` : null, featured: !!r.featured_until && r.featured_until > now,
  status: r.status, createdAt: r.created_at, views: r.views,
});
const BASE = `SELECT l.*, (SELECT COUNT(*) FROM listing_photos p WHERE p.listing_id=l.id) AS photos FROM listings l`;

marketRoutes.get('/meta', async (c) => c.json({ categories: CATEGORIES, boostCost: (await marketSettings(c.env.DB)).boostUgx, boostDays: BOOST_DAYS, maxPhotos: MAX_PHOTOS, commissionPercent: (await marketSettings(c.env.DB)).commissionPercent, minPrice: MIN_PRICE }));

// ── browse ──
marketRoutes.get('/', async (c) => {
  const now = iso(); const page = safePage(c.req.query('page'));
  const category = c.req.query('category'); const q = (c.req.query('q') ?? '').replace(/[%_]/g, '').trim().slice(0, 60);
  const loc = (c.req.query('location') ?? '').replace(/[%_]/g, '').trim().slice(0, 40);
  const sort = c.req.query('sort');
  const where: string[] = [`l.status='active'`]; const args: unknown[] = [];
  if (category && (CATEGORIES as readonly string[]).includes(category)) { where.push(`l.category=?${args.length + 1}`); args.push(category); }
  if (q) { where.push(`(l.title LIKE ?${args.length + 1} OR l.description LIKE ?${args.length + 1})`); args.push(`%${q}%`); }
  if (loc) { where.push(`l.location LIKE ?${args.length + 1}`); args.push(`%${loc}%`); }
  const order = sort === 'low' ? 'l.price_ugx ASC' : sort === 'high' ? 'l.price_ugx DESC' : `(l.featured_until IS NOT NULL AND l.featured_until > '${now}') DESC, l.created_at DESC`;
  const { results } = await c.env.DB.prepare(`${BASE} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 24 OFFSET ${page * 24}`).bind(...args).all();
  return c.json({ listings: results.map((r) => summary(r, now)), hasMore: results.length === 24, page });
});

marketRoutes.get('/mine', requireAuth, async (c) => {
  const me = c.get('user')!; const now = iso();
  const { results } = await c.env.DB.prepare(`${BASE} WHERE l.owner_id=? AND l.status<>'removed' ORDER BY l.created_at DESC`).bind(me.id).all();
  return c.json({ listings: results.map((r) => summary(r, now)) });
});

// ── create ──
marketRoutes.post('/', requireAuth, requireVerified, async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Photo uploads are not enabled yet' }, 503);
  const me = c.get('user')!; const db = c.env.DB;
  if (!(await rateLimit(db, `market:new:${me.id}`, 5, 86400))) return c.json({ error: 'You can post 5 items a day. Try again tomorrow.' }, 429);
  const own = await db.prepare(`SELECT COUNT(*) n FROM listings WHERE owner_id=? AND status IN ('active','hidden')`).bind(me.id).first<{ n: number }>();
  if ((own?.n ?? 0) >= MAX_ACTIVE_PER_USER) return c.json({ error: 'You have reached the limit of 30 active items. Mark some as sold or delete them.' }, 400);

  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: 'Invalid upload' }, 400);
  const meta = z.object({
    title: z.string().trim().min(3, 'Enter a title (at least 3 letters)').max(80),
    description: z.string().trim().min(10, 'Describe the item (at least 10 characters)').max(1000),
    price: z.coerce.number({ invalid_type_error: 'Enter the price' }).int().min(MIN_PRICE, `The price must be at least UGX ${MIN_PRICE}`).max(1_000_000_000),
    category: z.enum(CATEGORIES),
    condition: z.enum(CONDITIONS),
    location: z.string().trim().min(2, 'Enter where the item is').max(60),
    phone: z.string().trim().min(7, 'Enter your phone or WhatsApp number').max(24),
    rules: z.string().refine((v) => v === 'true', 'Please confirm the item is allowed and yours to sell'),
  }).safeParse({ title: form.get('title') ?? '', description: form.get('description') ?? '', price: form.get('price') ?? '', category: form.get('category') ?? '', condition: form.get('condition') ?? '', location: form.get('location') ?? '', phone: form.get('phone') ?? '', rules: form.get('rules') ?? '' });
  if (!meta.success) return c.json({ error: meta.error.issues[0]?.message ?? 'Check the item details' }, 400);
  const phone = normalizePhone(meta.data.phone);
  if (!phone) return c.json({ error: 'Enter a valid phone or WhatsApp number' }, 400);

  const photos: { bytes: Uint8Array; mime: string; ext: string }[] = [];
  for (const f of form.getAll('photos')) {
    if (typeof f === 'string' || (f as File).size === 0) continue;
    if (photos.length >= MAX_PHOTOS) break;
    if ((f as File).size > MAX_PHOTO_BYTES) return c.json({ error: 'Each photo must be under 2 MB' }, 413);
    const bytes = new Uint8Array(await (f as File).arrayBuffer()); const kind = sniff(bytes);
    if (!kind || kind.video) return c.json({ error: 'Photos must be JPG, PNG or WEBP images' }, 415);
    photos.push({ bytes, mime: kind.mime, ext: kind.ext });
  }
  if (photos.length === 0) return c.json({ error: 'Add at least one photo' }, 400);

  const id = crypto.randomUUID(); const now = iso(); const keys: string[] = [];
  for (let i = 0; i < photos.length; i++) {
    const key = `market/${id}-${i}.${photos[i].ext}`; keys.push(key);
    await c.env.FILES.put(key, photos[i].bytes, { httpMetadata: { contentType: photos[i].mime } });
  }
  await db.batch([
    db.prepare(`INSERT INTO listings (id,owner_id,title,description,price_ugx,category,condition,location,phone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id, me.id, meta.data.title, meta.data.description, meta.data.price, meta.data.category, meta.data.condition, meta.data.location, phone, now, now),
    ...photos.map((p, i) => db.prepare(`INSERT INTO listing_photos (listing_id,idx,r2_key,mime) VALUES (?,?,?,?)`).bind(id, i, keys[i], p.mime)),
  ]);
  return c.json({ id }, 201);
});

// ── photos ──
marketRoutes.get('/:id/photo/:n', async (c) => {
  const id = c.req.param('id')!; const n = Number(c.req.param('n'));
  if (!c.env.FILES || !isId(id) || !Number.isInteger(n) || n < 0 || n >= MAX_PHOTOS) return c.json({ error: 'Not found' }, 404);
  const row = await c.env.DB.prepare(`SELECT p.r2_key, p.mime, l.status FROM listing_photos p JOIN listings l ON l.id=p.listing_id WHERE p.listing_id=? AND p.idx=?`).bind(id, n).first<any>();
  if (!row || row.status === 'removed') return c.json({ error: 'Not found' }, 404);
  const obj = await c.env.FILES.get(row.r2_key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  return new Response(obj.body, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
});

// ── one listing (the seller's number is only shown to signed-in members) ──
marketRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')!; const me = c.get('user'); const now = iso();
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const r = await c.env.DB.prepare(`SELECT l.*, u.username AS seller, (SELECT COUNT(*) FROM listing_photos p WHERE p.listing_id=l.id) AS photos FROM listings l JOIN users u ON u.id=l.owner_id WHERE l.id=?`).bind(id).first<any>();
  if (!r || r.status === 'removed' || (r.status === 'hidden' && me?.id !== r.owner_id && me?.role !== 'admin')) return c.json({ error: 'Not found' }, 404);
  const mine = me?.id === r.owner_id;
  if (!mine) await c.env.DB.prepare(`UPDATE listings SET views = views + 1 WHERE id=?`).bind(id).run();
  return c.json({
    ...summary(r, now), description: r.description, seller: r.seller, mine,
    canBuy: r.status === 'active' && !mine && r.price_ugx >= MIN_PRICE && !(r.reserved_until && r.reserved_until > now),
    reserved: !!(r.reserved_until && r.reserved_until > now), commissionPercent: mine ? (await marketSettings(c.env.DB)).commissionPercent : undefined,
    photos: Array.from({ length: r.photos }, (_, i) => `/api/market/${id}/photo/${i}`),
    boostCost: (await marketSettings(c.env.DB)).boostUgx, boostDays: BOOST_DAYS,
  });
});

// ── owner actions ──
async function ownerListing(c: any, id: string) {
  const me = c.get('user') as SessionUser;
  const l = await c.env.DB.prepare(`SELECT owner_id, status, featured_until FROM listings WHERE id=?`).bind(id).first();
  return l && (l.owner_id === me.id || me.role === 'admin') ? l : null;
}

marketRoutes.post('/:id/status', requireAuth, async (c) => {
  const id = c.req.param('id')!; const b = z.object({ status: z.enum(['active', 'sold']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  const l = await ownerListing(c, id); if (!l || ['removed', 'hidden'].includes(l.status)) return c.json({ error: 'Not found' }, 404);
  await c.env.DB.prepare(`UPDATE listings SET status=?, updated_at=? WHERE id=?`).bind(b.data.status, iso(), id).run();
  return c.json({ ok: true });
});

/** Feature a listing at the top of the marketplace for 7 days, paid from the wallet. */
marketRoutes.post('/:id/boost', requireAuth, requireVerified, async (c) => {
  const id = c.req.param('id')!; const me = c.get('user')!;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const l = await ownerListing(c, id); if (!l || l.status !== 'active') return c.json({ error: 'Only active items can be boosted' }, 400);
  if (l.owner_id !== me.id) return c.json({ error: 'Not found' }, 404);
  const cost = (await marketSettings(c.env.DB)).boostUgx || BOOST_FALLBACK;
  const r = await applyLedger(c.env.DB, { userId: me.id, type: 'spend', amount: -cost, reference: `boost:${id}:${Date.now()}`, description: 'Marketplace boost (7 days)' });
  if (r === 'insufficient') return c.json({ error: `You need UGX ${cost.toLocaleString('en-US')} in your wallet to boost an item. Add money in the Shop.` }, 402);
  const start = l.featured_until && l.featured_until > iso() ? new Date(l.featured_until).getTime() : Date.now();
  const until = new Date(start + BOOST_DAYS * 86400_000).toISOString();
  await c.env.DB.prepare(`UPDATE listings SET featured_until=?, updated_at=? WHERE id=?`).bind(until, iso(), id).run();
  return c.json({ ok: true, featuredUntil: until });
});

marketRoutes.post('/:id/report', requireAuth, async (c) => {
  const id = c.req.param('id')!; const me = c.get('user')!; const db = c.env.DB;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  if (!(await rateLimit(db, `market:rep:${me.id}`, 20, 86400))) return c.json({ error: 'Too many reports today' }, 429);
  const body = z.object({ reason: z.string().trim().max(200).optional() }).safeParse(await c.req.json().catch(() => ({})));
  await db.prepare(`INSERT OR IGNORE INTO listing_reports (listing_id,user_id,reason,created_at) VALUES (?,?,?,?)`).bind(id, me.id, body.success ? body.data.reason ?? null : null, iso()).run();
  await db.prepare(`UPDATE listings SET report_count=(SELECT COUNT(*) FROM listing_reports WHERE listing_id=?1),
                      status=CASE WHEN status='active' AND (SELECT COUNT(*) FROM listing_reports WHERE listing_id=?1) >= ?2 THEN 'hidden' ELSE status END, updated_at=?3 WHERE id=?1`)
    .bind(id, AUTO_HIDE_REPORTS, iso()).run();
  return c.json({ ok: true });
});

async function removeListing(env: Env, id: string) {
  const { results } = await env.DB.prepare(`SELECT r2_key FROM listing_photos WHERE listing_id=?`).bind(id).all<{ r2_key: string }>();
  await env.DB.prepare(`UPDATE listings SET status='removed', updated_at=? WHERE id=?`).bind(iso(), id).run();
  if (env.FILES) for (const p of results) await env.FILES.delete(p.r2_key).catch(() => {});
}

marketRoutes.delete('/:id', requireAuth, async (c) => {
  const id = c.req.param('id')!;
  if (!isId(id)) return c.json({ error: 'Not found' }, 404);
  const l = await ownerListing(c, id); if (!l) return c.json({ error: 'Not found' }, 404);
  await removeListing(c.env, id);
  return c.json({ ok: true });
});

// ── admin moderation ──
adminMarketRoutes.use('*', requireAuth, requireAdmin);
adminMarketRoutes.get('/market', async (c) => {
  const s = c.req.query('status') ?? ''; const status = ['active', 'hidden', 'sold', 'removed'].includes(s) ? s : 'hidden'; const now = iso();
  const { results } = await c.env.DB.prepare(`${BASE} WHERE l.status=? ORDER BY l.report_count DESC, l.created_at DESC LIMIT 50`).bind(status).all();
  return c.json({ listings: results.map((r: any) => ({ ...summary(r, now), reports: r.report_count })) });
});
adminMarketRoutes.post('/market/:id/status', async (c) => {
  const id = c.req.param('id')!;
  const b = z.object({ status: z.enum(['active', 'hidden', 'removed']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success || !isId(id)) return c.json({ error: 'Invalid request' }, 400);
  if (b.data.status === 'removed') await removeListing(c.env, id);
  else await c.env.DB.prepare(`UPDATE listings SET status=?1, report_count=CASE WHEN ?1='active' THEN 0 ELSE report_count END, updated_at=?2 WHERE id=?3 AND status<>'removed'`).bind(b.data.status, iso(), id).run();
  if (b.data.status === 'active') await c.env.DB.prepare(`DELETE FROM listing_reports WHERE listing_id=?`).bind(id).run();
  return c.json({ ok: true });
});
