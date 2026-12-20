import type { Context, Next } from 'hono';

/**
 * Defence-in-depth for every /api request. Pure helpers are exported so they can be unit-tested without a server.
 */

/** A browser sends Sec-Fetch-Site on every request. Cross-site / same-site requests that carry no Origin cannot be ours. */
export function isForbiddenOrigin(o: { method: string; origin?: string | null; fetchSite?: string | null; allowed: string[] }): boolean {
  const m = o.method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  if (o.origin !== undefined && o.origin !== null && o.origin !== '') return !o.allowed.includes(o.origin);   // includes the literal "null" origin
  return o.fetchSite === 'cross-site' || o.fetchSite === 'same-site';
}

/** Largest JSON body any API route accepts. Uploads use multipart and have their own per-file limits. */
export const MAX_JSON_BYTES = 64 * 1024;

export function jsonTooLarge(contentType: string | undefined | null, contentLength: string | undefined | null): boolean {
  if (!contentType || !/application\/json/i.test(contentType)) return false;
  const n = Number(contentLength);
  return Number.isFinite(n) && n > MAX_JSON_BYTES;
}

/** Keep a page number inside a safe range before it is used in OFFSET. */
export const safePage = (v: unknown, max = 1000): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

/** Headers every API answer should carry. Routes that set their own Cache-Control (public audio, covers) keep it. */
export async function apiHardening(c: Context, next: Next) {
  if (jsonTooLarge(c.req.header('Content-Type'), c.req.header('Content-Length'))) return c.json({ error: 'Request too large' }, 413);
  await next();
  try {
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
    c.res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()');
    c.res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  } catch { /* an immutable upstream response: its own headers stay */ }
}

/** Password rules: at least 8 characters, not a very common password, not just the email or username. */
const COMMON = new Set(['123456', '1234567', '12345678', '123456789', '1234567890', '111111', '000000', '654321', 'password', 'password1', 'password123', 'qwerty', 'qwerty123', 'qwertyuiop',
  'abc123', 'abcdef', 'abcd1234', 'iloveyou', 'admin123', '12341234', '11111111', '00000000', '87654321', '1q2w3e4r', 'letmein', 'welcome', 'welcome1', 'monkey123', 'dragon123', 'football',
  'uganda', 'uganda123', 'kampala', 'kampala123', 'museveni', 'god12345', 'jesus123', 'viralboost', 'viral123', 'boost123']);
export function weakPassword(pw: string, ctx: { email?: string; username?: string } = {}): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters';
  const l = pw.toLowerCase();
  if (COMMON.has(l) || /^(.)\1+$/.test(l)) return 'That password is too easy to guess. Choose something less common.';
  const local = (ctx.email ?? '').split('@')[0]?.toLowerCase();
  if ((local && local.length >= 4 && l === local) || (ctx.username && l === ctx.username.toLowerCase())) return 'Your password cannot be your email or username.';
  return null;
}
