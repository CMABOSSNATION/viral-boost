import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Env } from '../env';
import { sha256Hex } from '../lib/crypto';
import { isForbiddenOrigin } from '../lib/security';

export const COOKIE = 'sb_session';
export interface SessionUser {
  id: string; email: string; username: string; role: string; emailVerified: boolean;
}
type C = Context<{ Bindings: Env; Variables: { user: SessionUser | null } }>;

/** Same-origin guard for state-changing requests (CSRF). Webhooks are exempt (HMAC-authenticated).
 *  A browser always says where a request came from: a wrong Origin is refused, and so is a request with no Origin that the browser itself marks cross-site. */
export async function originGuard(c: C, next: Next) {
  if (!c.req.path.startsWith('/api/webhooks/')) {
    const allowed = c.env.APP_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
    if (isForbiddenOrigin({ method: c.req.method, origin: c.req.header('Origin'), fetchSite: c.req.header('Sec-Fetch-Site'), allowed })) return c.json({ error: 'Forbidden origin' }, 403);
  }
  await next();
}

export async function loadSession(c: C, next: Next) {
  c.set('user', null);
  const token = getCookie(c, COOKIE);
  if (token && token.length < 100) {
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.email, u.username, u.account_type, u.email_verified_at, s.last_seen_at, s.id AS sid,
              EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'admin') AS is_admin
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ? AND u.status = 'active'`,
    ).bind(await sha256Hex(token), new Date().toISOString()).first<any>();
    if (row) {
      c.set('user', {
        id: row.id, email: row.email, username: row.username,
        role: row.is_admin ? 'admin' : row.account_type, emailVerified: !!row.email_verified_at,
      });
      if (Date.now() - Date.parse(row.last_seen_at) > 3600_000) {
        c.executionCtx.waitUntil(
          c.env.DB.prepare(`UPDATE sessions SET last_seen_at=? WHERE id=?`).bind(new Date().toISOString(), row.sid).run(),
        );
      }
    }
  }
  await next();
}

export async function requireAuth(c: C, next: Next) {
  if (!c.get('user')) return c.json({ error: 'Authentication required' }, 401);
  await next();
}
export async function requireVerified(c: C, next: Next) {
  if (!c.get('user')?.emailVerified) return c.json({ error: 'Verify your email first' }, 403);
  await next();
}
export async function requireAdmin(c: C, next: Next) {
  if (c.get('user')?.role !== 'admin') return c.json({ error: 'Forbidden' }, 403);
  await next();
}
