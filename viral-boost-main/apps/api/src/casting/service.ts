import { notify } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { normalizeUgPhone } from '../payments/phone';

/**
 * Casting and gigs board. Rules that keep it clean and safe:
 *  - only signed-in, email-verified members post or apply; contact details are never public (applicants give a phone number the poster alone can see);
 *  - posts by approved artists go live at once, everyone else's wait for an admin;
 *  - scam patterns are refused outright (pay-to-audition, money transfers, adult roles, phone numbers in public text);
 *  - three reports hide a post until an admin looks; posts expire on their deadline or after 30 days.
 */
export class CastingError extends Error { constructor(public status: number, message: string) { super(message); } }

export const KINDS = ['actor', 'dancer', 'musician', 'video_crew', 'model', 'mc_host', 'other'] as const;
export const KIND_LABEL: Record<string, string> = { actor: 'Actors', dancer: 'Dancers', musician: 'Musicians', video_crew: 'Video crew', model: 'Models', mc_host: 'MCs and hosts', other: 'Other' };
export const PAY_TYPES = ['paid', 'unpaid', 'negotiable'] as const;
const MAX_ACTIVE_PER_USER = 3;
const AUTO_HIDE_REPORTS = 3;
const MAX_APPLICATIONS = 200;
const iso = (d = Date.now()) => new Date(d).toISOString();
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

const SCAM: [RegExp, string][] = [
  [/(registration|audition|processing|application|agent|booking|admin)\s+fee|pay\s+(us|to\s+(audition|apply|join))|pay\s+first|deposit\s+(required|to)|send\s+(us\s+)?(money|mobile\s*money|momo|airtel)|upfront\s+payment/i, 'Posts cannot ask people to pay or send money. Real casting is free to apply for.'],
  [/\b(nude|nudity|topless|naked|sex|sexy|escort|xxx|porn|adult\s+(film|video|content)|erotic)\b/i, 'Adult roles are not allowed on VIRAL BOOST.'],
  [/\b(guaranteed|get\s+rich|easy\s+money|fast\s+money|investment|forex|bitcoin|crypto)\b/i, 'This looks like an offer that is not a real casting or gig.'],
];
/** Phone numbers and web addresses stay out of public text: people apply through VIRAL BOOST so posters are not scraped or spammed. */
const CONTACT = /(\+?\d[\d\s().-]{8,}\d)|(https?:\/\/)|(www\.)|(\S+@\S+\.\S+)|\bwhats\s?app\b|\btelegram\b/i;

export interface PostInput { kind: string; title: string; description: string; location: string; payType: string; payUgx?: number | null; deadline?: string | null }
export function validatePost(i: PostInput) {
  const title = clean(i.title, 80); const description = clean(i.description, 1000); const location = clean(i.location, 60);
  if (!(KINDS as readonly string[]).includes(i.kind)) throw new CastingError(400, 'Choose who you are looking for');
  if (title.length < 5) throw new CastingError(400, 'Give the post a clear title (at least 5 characters)');
  if (description.length < 30) throw new CastingError(400, 'Describe the role, what you need and when (at least 30 characters)');
  if (location.length < 2) throw new CastingError(400, 'Where will this happen?');
  if (!(PAY_TYPES as readonly string[]).includes(i.payType)) throw new CastingError(400, 'Say whether it is paid, unpaid or negotiable');
  let payUgx: number | null = null;
  if (i.payType === 'paid') {
    if (!Number.isSafeInteger(i.payUgx) || (i.payUgx as number) < 500 || (i.payUgx as number) > 100_000_000) throw new CastingError(400, 'Enter the pay in UGX (at least 500), or choose negotiable');
    payUgx = i.payUgx as number;
  }
  const text = `${title}\n${description}\n${location}`;
  for (const [re, msg] of SCAM) if (re.test(text)) throw new CastingError(400, msg);
  if (CONTACT.test(text)) throw new CastingError(400, 'Do not put phone numbers, WhatsApp, email or links in the post. People will apply through VIRAL BOOST and you will see their numbers.');
  let deadline: string | null = null; let expires = Date.now() + 30 * 86400_000;
  if (i.deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(i.deadline) || Number.isNaN(Date.parse(i.deadline))) throw new CastingError(400, 'Enter the deadline as a date');
    const end = Date.parse(i.deadline + 'T23:59:59Z');
    if (end < Date.now()) throw new CastingError(400, 'The deadline has already passed');
    if (end > Date.now() + 90 * 86400_000) throw new CastingError(400, 'The deadline can be at most 90 days away');
    deadline = i.deadline; expires = Math.min(expires, end);
  }
  return { kind: i.kind, title, description, location, payType: i.payType, payUgx, deadline, expiresAt: iso(expires) };
}

export interface PostRow {
  id: string; user_id: string; kind: string; title: string; description: string; location: string; pay_type: string; pay_ugx: number | null; deadline: string | null;
  status: string; reject_reason: string | null; report_count: number; application_count: number; expires_at: string; created_at: string; updated_at: string;
}
const getPost = (db: D1Database, id: string) => db.prepare(`SELECT * FROM casting_posts WHERE id=?`).bind(id).first<PostRow>();

export const postView = (p: PostRow & { poster?: string | null; artist_name?: string | null }) => ({
  id: p.id, kind: p.kind, kindLabel: KIND_LABEL[p.kind] ?? p.kind, title: p.title, description: p.description, location: p.location, payType: p.pay_type, payUgx: p.pay_ugx,
  deadline: p.deadline, status: p.status, createdAt: p.created_at, applications: p.application_count, poster: p.artist_name || p.poster || null,
});

export async function createPost(db: D1Database, userId: string, input: PostInput): Promise<PostRow> {
  const v = validatePost(input);
  if (!(await rateLimit(db, `casting:post:${userId}`, 5, 86400))) throw new CastingError(429, 'You have posted a lot today. Try again tomorrow.');
  const n = await db.prepare(`SELECT COUNT(*) c FROM casting_posts WHERE user_id=? AND status IN ('pending','live') AND expires_at>?`).bind(userId, iso()).first<{ c: number }>();
  if ((n?.c ?? 0) >= MAX_ACTIVE_PER_USER) throw new CastingError(409, `You can have ${MAX_ACTIVE_PER_USER} open posts at a time. Close one first.`);
  const u = await db.prepare(`SELECT artist_status FROM users WHERE id=?`).bind(userId).first<{ artist_status: string | null }>();
  const status = u?.artist_status === 'approved' ? 'live' : 'pending';          // approved artists are already known to us
  const id = crypto.randomUUID(); const now = iso();
  await db.prepare(`INSERT INTO casting_posts (id,user_id,kind,title,description,location,pay_type,pay_ugx,deadline,status,expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, userId, v.kind, v.title, v.description, v.location, v.payType, v.payUgx, v.deadline, status, v.expiresAt, now, now).run();
  return (await getPost(db, id))!;
}

const LIVE = `p.status='live' AND p.expires_at > ?`;
export async function listPosts(db: D1Database, q: { kind?: string; q?: string; location?: string; page: number }) {
  const where: string[] = [LIVE]; const args: unknown[] = [iso()];
  if (q.kind && (KINDS as readonly string[]).includes(q.kind)) { where.push(`p.kind=?${args.length + 1}`); args.push(q.kind); }
  const t = (q.q ?? '').replace(/[%_]/g, '').trim().slice(0, 60); if (t) { where.push(`(p.title LIKE ?${args.length + 1} OR p.description LIKE ?${args.length + 1})`); args.push(`%${t}%`); }
  const l = (q.location ?? '').replace(/[%_]/g, '').trim().slice(0, 40); if (l) { where.push(`p.location LIKE ?${args.length + 1}`); args.push(`%${l}%`); }
  const { results } = await db.prepare(`SELECT p.*, u.username AS poster, u.artist_name FROM casting_posts p JOIN users u ON u.id=p.user_id WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC LIMIT 24 OFFSET ${Math.max(0, Math.floor(q.page)) * 24}`).bind(...args).all<PostRow & { poster: string; artist_name: string | null }>();
  return { posts: results.map(postView), hasMore: results.length === 24, page: q.page };
}

/** One post. Anyone may read a live one; the poster can always read their own. */
export async function getPublicPost(db: D1Database, id: string, viewerId: string | null) {
  const p = await db.prepare(`SELECT p.*, u.username AS poster, u.artist_name FROM casting_posts p JOIN users u ON u.id=p.user_id WHERE p.id=?`).bind(id).first<PostRow & { poster: string; artist_name: string | null }>();
  if (!p) return null;
  const mine = viewerId === p.user_id;
  const open = p.status === 'live' && p.expires_at > iso();
  if (!open && !mine) return null;
  const applied = viewerId ? !!(await db.prepare(`SELECT 1 FROM casting_applications WHERE post_id=? AND user_id=?`).bind(id, viewerId).first()) : false;
  return { ...postView(p), open, mine, applied, rejectReason: mine ? p.reject_reason : null };
}

export async function apply(db: D1Database, postId: string, userId: string, i: { message: string; phone: string }) {
  const message = clean(i.message, 300); const phone = normalizeUgPhone(String(i.phone ?? ''));
  if (message.length < 10) throw new CastingError(400, 'Tell them a little about yourself (at least 10 characters)');
  if (!phone) throw new CastingError(400, 'Enter a valid Uganda mobile number, e.g. 0771234567');
  if (!(await rateLimit(db, `casting:apply:${userId}`, 20, 86400))) throw new CastingError(429, 'You have applied to a lot of posts today. Try again tomorrow.');
  const p = await getPost(db, postId);
  if (!p || p.status !== 'live' || p.expires_at <= iso()) throw new CastingError(404, 'This post is no longer open');
  if (p.user_id === userId) throw new CastingError(400, 'You cannot apply to your own post');
  if (p.application_count >= MAX_APPLICATIONS) throw new CastingError(409, 'This post has received enough applications');
  try {
    await db.batch([
      db.prepare(`INSERT INTO casting_applications (id,post_id,user_id,message,phone,created_at) VALUES (?,?,?,?,?,?)`).bind(crypto.randomUUID(), postId, userId, message, phone, iso()),
      db.prepare(`UPDATE casting_posts SET application_count=application_count+1, updated_at=? WHERE id=?`).bind(iso(), postId),
    ]);
  } catch (e: any) { if (String(e?.message).includes('UNIQUE')) throw new CastingError(409, 'You already applied to this post'); throw e; }
  const who = await db.prepare(`SELECT username FROM users WHERE id=?`).bind(userId).first<{ username: string }>();
  await notify(db, p.user_id, 'casting_application', 'New application', `@${who?.username ?? 'someone'} applied to "${p.title}". Open My casting posts to see their details.`);
}

export async function minePosts(db: D1Database, userId: string) {
  const { results } = await db.prepare(`SELECT * FROM casting_posts WHERE user_id=? ORDER BY created_at DESC LIMIT 30`).bind(userId).all<PostRow>();
  const out = [];
  for (const p of results) {
    const { results: apps } = await db.prepare(`SELECT a.message, a.phone, a.created_at, u.username FROM casting_applications a JOIN users u ON u.id=a.user_id WHERE a.post_id=? ORDER BY a.created_at DESC LIMIT 50`).bind(p.id).all<{ message: string; phone: string; created_at: string; username: string }>();
    out.push({ ...postView(p), rejectReason: p.reject_reason, expiresAt: p.expires_at, applicants: apps.map((a) => ({ username: a.username, message: a.message, phone: a.phone, createdAt: a.created_at })) });
  }
  return out;
}

export async function closePost(db: D1Database, id: string, userId: string) {
  const r = await db.prepare(`UPDATE casting_posts SET status='closed', updated_at=? WHERE id=? AND user_id=? AND status IN ('pending','live','hidden')`).bind(iso(), id, userId).run();
  if (r.meta.changes !== 1) throw new CastingError(404, 'Post not found');
}

export async function report(db: D1Database, id: string, userId: string, reason: unknown) {
  const p = await getPost(db, id);
  if (!p || p.status !== 'live') throw new CastingError(404, 'Post not found');
  if (p.user_id === userId) throw new CastingError(400, 'This is your own post');
  const ins = await db.prepare(`INSERT OR IGNORE INTO casting_reports (post_id,user_id,reason,created_at) VALUES (?,?,?,?)`).bind(id, userId, clean(reason, 200) || null, iso()).run();
  if (ins.meta.changes !== 1) return;
  await db.batch([
    db.prepare(`UPDATE casting_posts SET report_count=report_count+1, updated_at=?2 WHERE id=?1`).bind(id, iso()),
    db.prepare(`UPDATE casting_posts SET status='hidden' WHERE id=?1 AND status='live' AND report_count>=?2`).bind(id, AUTO_HIDE_REPORTS),
  ]);
}

/** Admin moderation. */
export async function moderate(db: D1Database, id: string, to: 'live' | 'rejected' | 'hidden', reason?: string) {
  const p = await getPost(db, id);
  if (!p) throw new CastingError(404, 'Post not found');
  if (to === 'rejected' && !clean(reason, 200)) throw new CastingError(400, 'Give the poster a reason');
  await db.prepare(`UPDATE casting_posts SET status=?2, reject_reason=?3, updated_at=?4 WHERE id=?1`).bind(id, to, to === 'rejected' ? clean(reason, 200) : null, iso()).run();
  if (to === 'live') await notify(db, p.user_id, 'casting_live', 'Your casting post is live', `"${p.title}" is now visible to everyone.`);
  if (to === 'rejected') await notify(db, p.user_id, 'casting_rejected', 'Your casting post was not approved', `"${p.title}": ${clean(reason, 200)}`);
}

export async function expireCasting(db: D1Database) {
  await db.prepare(`UPDATE casting_posts SET status='expired' WHERE status IN ('pending','live','hidden') AND expires_at < ?`).bind(iso()).run();
}
