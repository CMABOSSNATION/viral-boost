import type { Env } from '../env';

/** Workers can't open SMTP sockets, so email goes through an HTTP API (Resend). Without a key it logs (dev). */
export async function sendEmail(env: Env, m: { to: string; subject: string; text: string; html?: string }) {
  if (!env.RESEND_API_KEY) { console.log('[email:dev]', m.to, m.subject, '\n' + m.text); return; }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM ?? 'VIRAL BOOST <onboarding@resend.dev>', to: [m.to], subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error('email send failed', res.status, await res.text().catch(() => ''));
  } catch (e) { console.error('email send error', e); }
}
