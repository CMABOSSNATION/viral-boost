import type { Env } from '../env';

/** Cloudflare Turnstile (free CAPTCHA alternative). If TURNSTILE_SECRET isn't configured the check is skipped. */
export async function verifyTurnstile(env: Env, token: string | undefined, ip?: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch { return false; }       // fail closed
}
