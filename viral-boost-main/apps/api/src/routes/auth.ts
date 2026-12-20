import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { z } from 'zod';
import type { Env } from '../env';
import { COOKIE, requireAuth, type SessionUser } from '../middleware/auth';
import { hashPassword, verifyPassword, randomToken, randomCode, sha256Hex } from '../lib/crypto';
import { canonicalEmail, phoneKey } from '../lib/identity';
import { rateLimit, isLimited, clearLimit } from '../lib/ratelimit';
import { sendEmail } from '../lib/email';
import { getSetting } from '../lib/settings';
import { applyLedger } from '../lib/wallet';
import { notify } from '../lib/notify';
import { handleProblem, normalizePassword, passwordCandidates, uniqueHandle } from '../lib/accounts';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const authRoutes = new Hono<Ctx>();

const iso = (d = Date.now()) => new Date(d).toISOString();
const MSG = {
  generic: 'If that email is registered, we have sent instructions.',
  badLogin: 'Invalid email or password',
};

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  username: z.string().min(1).max(80).superRefine((u, ctx) => { const p = handleProblem(u); if (p) ctx.addIssue({ code: 'custom', message: p }); }),   // any characters; repeats allowed (see lib/accounts.ts)
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(6, 'Password must be at least 6 characters').max(256),     // any characters, no composition rules
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number'),
  referralCode: z.string().trim().toUpperCase().max(16).optional().or(z.literal('').transform(() => undefined)),
  accountType: z.enum(['user', 'creator', 'business', 'advertiser']).default('user'),
});

async function ipHash(c: { req: { header(n: string): string | undefined }; env: Env }) {
  return (await sha256Hex(`${c.req.header('CF-Connecting-IP') ?? 'unknown'}|${c.env.IP_HASH_SALT}`)).slice(0, 32);
}

async function createSession(c: any, userId: string) {
  const token = randomToken(32);
  const days = await getSetting<number>(c.env.DB, 'session_days', 30);
  const now = iso();
  await c.env.DB.prepare(
    `INSERT INTO sessions (id,user_id,created_at,expires_at,last_seen_at,ip_hash,user_agent) VALUES (?,?,?,?,?,?,?)`,
  ).bind(await sha256Hex(token), userId, now, iso(Date.now() + days * 86400_000), now, await ipHash(c),
         (c.req.header('User-Agent') ?? '').slice(0, 200)).run();
  setCookie(c, COOKIE, token, {
    httpOnly: true, secure: c.env.ENVIRONMENT !== 'dev', sameSite: 'Lax', path: '/', maxAge: days * 86400,
  });
}

async function issueToken(env: Env, table: 'email_verifications' | 'password_resets', userId: string, ttlMs: number) {
  const token = randomToken(32);
  const now = iso();
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${table} SET used_at=? WHERE user_id=? AND used_at IS NULL`).bind(now, userId),   // invalidate older links
    env.DB.prepare(`INSERT INTO ${table} (id,user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)`)
      .bind(crypto.randomUUID(), userId, await sha256Hex(token), iso(Date.now() + ttlMs), now),
  ]);
  return token;
}

async function sendVerification(env: Env, user: { id: string; email: string; full_name: string }) {
  const token = await issueToken(env, 'email_verifications', user.id, 24 * 3600_000);
  const link = `${env.APP_URL}/verify-email?token=${token}`;
  await sendEmail(env, {
    to: user.email, subject: 'Verify your VIRAL BOOST email',
    text: `Hi ${user.full_name},\n\nConfirm your email to activate your account:\n${link}\n\nThis link expires in 24 hours.`,
  });
}

const userView = (u: any, role: string) => ({
  id: u.id, email: u.email, username: u.username, fullName: u.full_name, country: u.country,
  accountType: u.account_type, role, emailVerified: !!u.email_verified_at, referralCode: u.referral_code, createdAt: u.created_at,
});

// ── register ──
authRoutes.post('/register', async (c) => {
  const parsed = registerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const ih = await ipHash(c);

  if (!(await rateLimit(db, `reg:${ih}`, 30, 3600))) return c.json({ error: 'Too many sign-ups. Try again later.' }, 429);
  const countries = await getSetting<string[]>(db, 'supported_countries', []);
  if (countries.length && !countries.includes(d.country)) return c.json({ error: 'Registration is not open in your country yet' }, 400);

  // One account per person: refuse a second account for the same email (dots and +tags ignored) or the same phone number.
  const emailKey = canonicalEmail(d.email); const phoneNorm = phoneKey(d.phone, d.country);
  if (!phoneNorm) return c.json({ error: 'Enter a valid phone number' }, 400);
  if (await db.prepare(`SELECT 1 FROM users WHERE email_canonical=?`).bind(emailKey).first()) return c.json({ error: 'An account with this email already exists. Sign in instead.' }, 409);
  if (await db.prepare(`SELECT 1 FROM users WHERE phone_norm=?`).bind(phoneNorm).first()) return c.json({ error: 'An account with this phone number already exists. Sign in instead.' }, 409);

  let referrerId: string | null = null;
  if (d.referralCode) {
    const r = await db.prepare(`SELECT id FROM users WHERE referral_code=? AND status='active'`).bind(d.referralCode).first<{ id: string }>();
    referrerId = r?.id ?? null;     // invalid code is ignored silently, never blocks sign-up
  }

  const id = crypto.randomUUID(); const now = iso();
  const passwordHash = await hashPassword(normalizePassword(d.password));
  let username = await uniqueHandle(db, d.username);      // a taken name is not an error: the person gets the name with a few digits
  for (let attempt = 0; ; attempt++) try {
    await db.batch([
      db.prepare(`INSERT INTO users (id,email,password_hash,username,full_name,country,phone,account_type,referral_code,referred_by,signup_ip_hash,signup_ua_hash,created_at,updated_at,email_canonical,phone_norm)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(id, d.email, passwordHash, username, d.fullName, d.country, d.phone, d.accountType,
              randomCode(8), referrerId, ih, (await sha256Hex(c.req.header('User-Agent') ?? '')).slice(0, 32), now, now, emailKey, phoneNorm),
      db.prepare(`INSERT INTO user_profiles (user_id, updated_at) VALUES (?,?)`).bind(id, now),
      db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) VALUES (?,0,?)`).bind(id, now),
      ...(referrerId ? [db.prepare(`INSERT INTO referrals (id,referrer_id,referred_id,created_at) VALUES (?,?,?,?)`).bind(crypto.randomUUID(), referrerId, id, now)] : []),
    ]);
    break;
  } catch (e: any) {
    const m = String(e?.message);
    if (m.includes('users.username') && attempt < 3) { username = await uniqueHandle(db, d.username); continue; }   // someone took it a moment ago: pick another number
    if (m.includes('UNIQUE')) return c.json({ error: 'That email or phone number is already in use.' }, 409);
    throw e;
  }

  c.executionCtx.waitUntil(sendVerification(c.env, { id, email: d.email, full_name: d.fullName }));
  await createSession(c, id);
  return c.json({ message: 'Account created. Check your email to verify it.' }, 201);
});

// ── login / logout ──
authRoutes.post('/login', async (c) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(256) })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: MSG.badLogin }, 401);
  const { email, password } = body.data; const db = c.env.DB;
  const ih = await ipHash(c);
  // Only WRONG passwords count. Many people share one mobile-network IP, so the per-IP allowance is large.
  if ((await isLimited(db, `loginfail:ip:${ih}`, 100, 600)) || (await isLimited(db, `loginfail:em:${email}`, 10, 600)))
    return c.json({ error: 'Too many wrong passwords. Wait 10 minutes, or tap "Forgot password?".' }, 429);

  const u = await db.prepare(`SELECT * FROM users WHERE email=?`).bind(email).first<any>();
  let ok = false;      // the normalised form first, then exactly as typed (accounts made before this change were hashed as typed)
  for (const candidate of passwordCandidates(password)) { ok = await verifyPassword(candidate, u?.password_hash ?? null); if (ok) break; }
  if (!u || !ok) {
    await rateLimit(db, `loginfail:ip:${ih}`, 100, 600); await rateLimit(db, `loginfail:em:${email}`, 10, 600);
    return c.json({ error: MSG.badLogin }, 401);
  }
  await clearLimit(db, `loginfail:em:${email}`);
  if (u.status !== 'active') return c.json({ error: 'This account is suspended. Contact support.' }, 403);

  await createSession(c, u.id);
  const admin = await db.prepare(`SELECT 1 FROM user_roles WHERE user_id=? AND role='admin'`).bind(u.id).first();
  return c.json({ user: userView(u, admin ? 'admin' : u.account_type) });
});

authRoutes.post('/logout', async (c) => {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare(`DELETE FROM sessions WHERE id=?`).bind(await sha256Hex(token)).run();
  deleteCookie(c, COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// ── email verification ──
authRoutes.post('/verify-email', async (c) => {
  const body = z.object({ token: z.string().min(20).max(100) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'Invalid link' }, 400);
  const db = c.env.DB;
  if (!(await rateLimit(db, `verify:${await ipHash(c)}`, 20, 900))) return c.json({ error: 'Too many attempts' }, 429);

  const now = iso();
  const v = await db.prepare(`SELECT id, user_id FROM email_verifications WHERE token_hash=? AND used_at IS NULL AND expires_at>?`)
    .bind(await sha256Hex(body.data.token), now).first<{ id: string; user_id: string }>();
  if (!v) return c.json({ error: 'This link is invalid or has expired' }, 400);

  await db.batch([
    db.prepare(`UPDATE email_verifications SET used_at=? WHERE id=? AND used_at IS NULL`).bind(now, v.id),
    db.prepare(`UPDATE users SET email_verified_at=COALESCE(email_verified_at,?), updated_at=? WHERE id=?`).bind(now, now, v.user_id),
  ]);
  const user = await db.prepare(`SELECT * FROM users WHERE id=?`).bind(v.user_id).first<any>();

  // Admin bootstrap: only for an address in ADMIN_EMAILS that has just proven mailbox ownership.
  const admins = (c.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (admins.includes(user.email)) {
    await db.prepare(`INSERT OR IGNORE INTO user_roles (user_id,role,granted_by,created_at) VALUES (?, 'admin', 'bootstrap', ?)`).bind(user.id, now).run();
  }
  const welcome = await grantWelcomeReward(db, user);
  return c.json({ verified: true, welcome });
});

authRoutes.post('/resend-verification', requireAuth, async (c) => {
  const me = c.get('user')!;
  if (me.emailVerified) return c.json({ ok: true });
  if (!(await rateLimit(c.env.DB, `resend:${me.id}`, 6, 3600))) return c.json({ error: 'Try again later' }, 429);
  const u = await c.env.DB.prepare(`SELECT id,email,full_name FROM users WHERE id=?`).bind(me.id).first<any>();
  c.executionCtx.waitUntil(sendVerification(c.env, u));
  return c.json({ ok: true });
});

// ── password reset ──
authRoutes.post('/forgot-password', async (c) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ message: MSG.generic });      // same response either way: no account enumeration
  const { email } = body.data; const db = c.env.DB;
  if (!(await rateLimit(db, `forgot:ip:${await ipHash(c)}`, 30, 3600)) || !(await rateLimit(db, `forgot:em:${email}`, 5, 3600)))
    return c.json({ message: MSG.generic });
  const u = await db.prepare(`SELECT id,email,full_name FROM users WHERE email=? AND status='active'`).bind(email).first<any>();
  if (u) {
    c.executionCtx.waitUntil((async () => {
      const token = await issueToken(c.env, 'password_resets', u.id, 3600_000);
      await sendEmail(c.env, {
        to: u.email, subject: 'Reset your VIRAL BOOST password',
        text: `Hi ${u.full_name},\n\nReset your password (valid for 1 hour):\n${c.env.APP_URL}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email.`,
      });
    })());
  }
  return c.json({ message: MSG.generic });
});

authRoutes.post('/reset-password', async (c) => {
  const body = z.object({ token: z.string().min(20).max(100), password: z.string().min(6, 'Password must be at least 6 characters').max(256) })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Invalid request' }, 400);
  const db = c.env.DB;
  if (!(await rateLimit(db, `reset:${await ipHash(c)}`, 10, 900))) return c.json({ error: 'Too many attempts' }, 429);
  const now = iso();
  const r = await db.prepare(`SELECT id,user_id FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at>?`)
    .bind(await sha256Hex(body.data.token), now).first<{ id: string; user_id: string }>();
  if (!r) return c.json({ error: 'This link is invalid or has expired' }, 400);
  const hash = await hashPassword(normalizePassword(body.data.password));
  await db.batch([
    db.prepare(`UPDATE password_resets SET used_at=? WHERE id=? AND used_at IS NULL`).bind(now, r.id),
    db.prepare(`UPDATE users SET password_hash=?, updated_at=? WHERE id=?`).bind(hash, now, r.user_id),
    db.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(r.user_id),          // sign out everywhere
  ]);
  void notify(db, r.user_id, 'security_alert', 'Password changed', 'Your password was just changed. If this was not you, contact support.');
  return c.json({ ok: true });
});

// ── me ──
authRoutes.get('/me', async (c) => {
  const me = c.get('user');
  if (!me) return c.json({ user: null });
  const u = await c.env.DB.prepare(
    `SELECT u.*, p.language, p.notification_prefs FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?`,
  ).bind(me.id).first<any>();
  return c.json({ user: { ...userView(u, me.role), language: u.language, notificationPrefs: JSON.parse(u.notification_prefs) } });
});

const patchSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  language: z.string().trim().regex(/^[a-z]{2}(-[A-Z]{2})?$/).optional(),
  username: z.string().min(1).max(80).superRefine((u, ctx) => { const p = handleProblem(u); if (p) ctx.addIssue({ code: 'custom', message: p }); }).optional(),
  notificationPrefs: z.object({ email: z.boolean(), inApp: z.boolean(), marketing: z.boolean() }).optional(),
});
authRoutes.patch('/me', requireAuth, async (c) => {
  const p = patchSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid request' }, 400);
  const me = c.get('user')!; const db = c.env.DB; const now = iso(); const d = p.data;

  if (d.username && (await uniqueHandle(db, d.username, me.id)) !== me.username) {
    const lower = await uniqueHandle(db, d.username, me.id);     // a taken name gets a few digits instead of an error
    const days = await getSetting<number>(db, 'username_change_days', 30);
    const cur = await db.prepare(`SELECT username_changed_at FROM users WHERE id=?`).bind(me.id).first<{ username_changed_at: string | null }>();
    if (cur?.username_changed_at && Date.now() - Date.parse(cur.username_changed_at) < days * 86400_000)
      return c.json({ error: `You can change your username once every ${days} days` }, 429);
    try {
      await db.prepare(`UPDATE users SET username=?, username_changed_at=?, updated_at=? WHERE id=?`).bind(lower, now, now, me.id).run();
    } catch (e: any) {
      if (String(e?.message).includes('UNIQUE')) return c.json({ error: 'Please try that username again' }, 409);
      throw e;
    }
  }
  if (d.fullName || d.country) {
    await db.prepare(`UPDATE users SET full_name=COALESCE(?,full_name), country=COALESCE(?,country), updated_at=? WHERE id=?`)
      .bind(d.fullName ?? null, d.country ?? null, now, me.id).run();
  }
  if (d.language || d.notificationPrefs) {
    await db.prepare(`UPDATE user_profiles SET language=COALESCE(?,language), notification_prefs=COALESCE(?,notification_prefs), updated_at=? WHERE user_id=?`)
      .bind(d.language ?? null, d.notificationPrefs ? JSON.stringify(d.notificationPrefs) : null, now, me.id).run();
  }
  return c.json({ ok: true });
});

// ── welcome reward (once per user; withheld + flagged on duplicate-account signals) ──
export async function grantWelcomeReward(db: D1Database, u: any): Promise<'granted' | 'withheld' | 'disabled' | 'already'> {
  const rule = await db.prepare(`SELECT coins, is_active FROM reward_rules WHERE key='welcome'`).first<{ coins: number; is_active: number }>();
  const amount = rule?.is_active ? rule.coins : 0;
  if (amount <= 0) return 'disabled';

  const maxPerIp = await getSetting<number>(db, 'welcome_max_accounts_per_ip', 5);
  const dupIp = u.signup_ip_hash
    ? (await db.prepare(`SELECT COUNT(*) n FROM users WHERE signup_ip_hash=? AND id<>? AND email_verified_at IS NOT NULL`).bind(u.signup_ip_hash, u.id).first<{ n: number }>())!.n : 0;
  const dupPhone = u.phone
    ? (await db.prepare(`SELECT COUNT(*) n FROM users WHERE phone=? AND id<>? AND email_verified_at IS NOT NULL`).bind(u.phone, u.id).first<{ n: number }>())!.n : 0;

  if (dupIp >= maxPerIp || dupPhone > 0) {
    const exists = await db.prepare(`SELECT 1 FROM fraud_flags WHERE user_id=? AND kind='welcome_bonus_withheld'`).bind(u.id).first();
    if (!exists) await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), u.id, 'welcome_bonus_withheld', 'medium', JSON.stringify({ dupIp, dupPhone }), iso()).run();
    return 'withheld';
  }
  const r = await applyLedger(db, { userId: u.id, type: 'reward', amount, reference: `welcome:${u.id}`, description: 'Welcome reward' });
  if (r === 'applied') { await notify(db, u.id, 'welcome', 'Welcome to VIRAL BOOST', `You received UGX ${amount.toLocaleString('en-US')} as a welcome reward.`); return 'granted'; }
  return 'already';
}
