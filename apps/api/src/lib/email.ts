import type { Env } from '../env';

/** Workers can't open SMTP sockets, so email goes through an HTTP API (Resend). Without a key it logs (dev). */
export async function sendEmail(env: Env, m: { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> }) {
  if (env.BREVO_API_KEY) return sendBrevo(env, m);
  if (!env.RESEND_API_KEY) { console.log('[email:dev]', m.to, m.subject, '\n' + m.text); return; }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM ?? 'VIRAL BOOST <onboarding@resend.dev>', to: [m.to], subject: m.subject, text: m.text, html: m.html, ...(m.headers ? { headers: m.headers } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error('email send failed', res.status, await res.text().catch(() => ''));
  } catch (e) { console.error('email send error', e); }
}

/** Brevo can send to anyone from a single verified sender address (no domain needed): set BREVO_API_KEY and EMAIL_FROM="Name <verified@address>". */
async function sendBrevo(env: Env, m: { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> }) {
  const from = /^(.*?)\s*<([^>]+)>$/.exec((env.EMAIL_FROM ?? '').trim());
  const sender = from ? { name: from[1].replace(/"/g, '') || 'VIRAL BOOST', email: from[2] } : { name: 'VIRAL BOOST', email: (env.EMAIL_FROM ?? '').trim() };
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY!, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: m.to }], subject: m.subject, textContent: m.text, ...(m.html ? { htmlContent: m.html } : {}), ...(m.headers ? { headers: m.headers } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error('brevo send failed', res.status, await res.text().catch(() => ''));
  } catch (e) { console.error('brevo send error', e); }
}
