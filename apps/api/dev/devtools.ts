// Local-only helper pages and a FAKE LivePay, served under /dev/*. Never part of the Worker bundle.
import type { DatabaseSync } from 'node:sqlite';
import { applyLedger } from '../src/lib/wallet';
import { buildSignedString } from '../src/payments/livepay';

export interface Email { at: string; to: string; subject: string; text: string }
export interface DevCtx { env: any; raw: DatabaseSync; outbox: Email[]; runCron: () => Promise<void> }

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const now = () => new Date().toISOString();
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });
const html = (title: string, body: string, headers: Record<string, string> = {}) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px/1.45 system-ui;margin:0;padding:16px;max-width:720px;margin:auto;background:#fafafa;color:#111}a{color:#4a3bd6}h1{font-size:1.3rem}
.card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:12px;margin:10px 0;word-break:break-word}.b{display:inline-block;margin:4px 6px 0 0;padding:8px 12px;border-radius:10px;background:#4a3bd6;color:#fff;text-decoration:none;font-size:14px}
.b.g{background:#eee;color:#111}.b.r{background:#b91c1c}input{padding:8px;border:1px solid #bbb;border-radius:8px;width:100%;box-sizing:border-box;margin:4px 0}small{color:#666}</style>
<p><a href="/dev">← Dev tools</a></p><h1>${esc(title)}</h1>${body}`, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers } });

export function installOutboxCapture(outbox: Email[]) {
  const orig = console.log.bind(console);
  console.log = (...args: unknown[]) => {
    if (args[0] === '[email:dev]') outbox.unshift({ at: now(), to: String(args[1]), subject: String(args[2]), text: String(args[3] ?? '').trim() });
    orig(...args);
  };
}

async function hmacHex(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Sends a webhook to the app exactly as LivePay would (signature built with the SAME spec our verifier implements). */
async function sendWebhook(env: any, row: any, status: string, tamper = false) {
  const t = String(Math.floor(Date.now() / 1000));
  const p = { status, customer_reference: row.reference, internal_reference: row.internal_reference };
  let sig = await hmacHex(env.LIVEPAY_WEBHOOK_SECRET, buildSignedString(env.LIVEPAY_WEBHOOK_URL, t, p));
  if (tamper) sig = sig.replace(/^./, (c) => (c === '0' ? '1' : '0'));
  const res = await fetch(env.LIVEPAY_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': `t=${t},v=${sig}` },
    body: JSON.stringify({ event: status === 'success' ? 'payment.success' : 'payment.failed', data: { ...p, amount: row.reported_amount ?? row.amount } }) });
  return res.status;
}

export async function handleDev(req: Request, ctx: DevCtx): Promise<Response | null> {
  const url = new URL(req.url); const path = url.pathname; const { env, raw } = ctx;
  if (!path.startsWith('/dev')) return null;
  raw.exec(`CREATE TABLE IF NOT EXISTS dev_livepay (reference TEXT PRIMARY KEY, internal_reference TEXT, phone TEXT, amount INTEGER, currency TEXT, description TEXT,
            network TEXT, status TEXT, reported_amount INTEGER, created_at TEXT, updated_at TEXT)`);
  const q = (k: string) => url.searchParams.get(k) ?? '';

  // ─────────── fake LivePay API (same paths, auth and field names as the real one) ───────────
  if (path === '/dev/livepay/collect-money' && req.method === 'POST') {
    if (req.headers.get('authorization') !== `Bearer ${env.LIVEPAY_API_KEY}`) return json({ error: 'Invalid API key' }, 401);
    const b: any = await req.json().catch(() => null);
    if (!b || b.accountNumber !== env.LIVEPAY_ACCOUNT_NUMBER) return json({ error: 'Account number does not match this API key' }, 403);
    if (!/^07\d{8}$/.test(String(b.phoneNumber))) return json({ error: 'Invalid phone number' }, 400);
    if (!Number.isInteger(b.amount) || b.amount <= 0) return json({ error: 'Invalid amount' }, 400);
    if (b.currency !== 'UGX') return json({ error: 'Unsupported currency' }, 400);
    if (typeof b.reference !== 'string' || !/^\S{1,30}$/.test(b.reference)) return json({ error: 'Reference must be 1-30 characters without spaces' }, 400);
    if (raw.prepare('SELECT 1 FROM dev_livepay WHERE reference=?').get(b.reference)) return json({ error: 'Reference already used' }, 400);
    const internal = 'lp_' + crypto.randomUUID().slice(0, 12); const net = /^07[7-8]|^076/.test(b.phoneNumber) ? 'MTN' : 'AIRTEL';
    raw.prepare('INSERT INTO dev_livepay VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(b.reference, internal, b.phoneNumber, b.amount, 'UGX', String(b.description ?? ''), net, 'pending', null, now(), now());
    return json({ success: true, message: 'Payment request sent. Approve on your phone (simulated).', reference: b.reference, internal_reference: internal, network: net });
  }
  if (path === '/dev/livepay/transaction-status' && req.method === 'GET') {
    if (req.headers.get('authorization') !== `Bearer ${env.LIVEPAY_API_KEY}`) return json({ error: 'Invalid API key' }, 401);
    if (q('accountNumber') !== env.LIVEPAY_ACCOUNT_NUMBER) return json({ error: 'Account number does not match this API key' }, 403);
    const r: any = raw.prepare('SELECT * FROM dev_livepay WHERE reference=?').get(q('reference'));
    if (!r) return json({ error: 'Transaction not found' }, 404);
    return json({ success: true, reference: r.reference, internal_reference: r.internal_reference, status: r.status, amount: r.reported_amount ?? r.amount, currency: r.currency });
  }

  // ─────────── fake LivePay control panel ───────────
  if (path === '/dev/livepay') {
    const rows = raw.prepare('SELECT * FROM dev_livepay ORDER BY created_at DESC LIMIT 20').all() as any[];
    const msg = q('msg') ? `<div class="card"><b>${esc(q('msg'))}</b></div>` : '';
    return html('Fake LivePay', `${msg}<p><small>Your app talks to this instead of the real LivePay. "Approve" = the customer approved on their phone.</small></p>` +
      (rows.length === 0 ? '<p>No payment requests yet. Start a purchase in the app.</p>' : rows.map((r) => `<div class="card"><b>${esc(r.reference)}</b> · ${esc(r.status)}<br>
        ${r.amount} UGX · ${esc(r.phone)} · ${esc(r.network)}<br><small>${esc(r.description)}</small><br>
        ${r.status === 'pending' ? `<a class="b" href="/dev/livepay/act?ref=${esc(r.reference)}&do=approve">Approve</a><a class="b" href="/dev/livepay/act?ref=${esc(r.reference)}&do=approve-webhook">Approve + send webhook</a>
          <a class="b r" href="/dev/livepay/act?ref=${esc(r.reference)}&do=fail">Customer rejects</a><a class="b g" href="/dev/livepay/act?ref=${esc(r.reference)}&do=approve-wrong">Approve (wrong amount)</a>` : `<a class="b g" href="/dev/livepay/act?ref=${esc(r.reference)}&do=webhook-bad">Send FORGED webhook</a><a class="b g" href="/dev/livepay/act?ref=${esc(r.reference)}&do=webhook-replay">Replay webhook</a>`}</div>`).join('')));
  }
  if (path === '/dev/livepay/act') {
    const ref = q('ref'); const act = q('do'); const r: any = raw.prepare('SELECT * FROM dev_livepay WHERE reference=?').get(ref);
    if (!r) return redirect('/dev/livepay?msg=Unknown+reference');
    let msg = '';
    if (act === 'approve' || act === 'approve-webhook' || act === 'approve-wrong') {
      raw.prepare('UPDATE dev_livepay SET status=?, reported_amount=?, updated_at=? WHERE reference=?').run('success', act === 'approve-wrong' ? Math.max(1, r.amount - 1000) : null, now(), ref);
      msg = act === 'approve-wrong' ? 'Approved with a DIFFERENT amount. The app should flag it for review, not credit.' : 'Approved. The app picks this up by polling (about 30 s) or immediately via webhook.';
      if (act === 'approve-webhook') msg += ` Webhook answered HTTP ${await sendWebhook(env, { ...r, reported_amount: null }, 'success')}.`;
    } else if (act === 'fail') { raw.prepare('UPDATE dev_livepay SET status=?, updated_at=? WHERE reference=?').run('failed', now(), ref); msg = 'Rejected. The app must NOT add anything.'; }
    else if (act === 'webhook-bad') msg = `Forged webhook answered HTTP ${await sendWebhook(env, r, r.status, true)} (expected 401).`;
    else if (act === 'webhook-replay') msg = `Webhook answered HTTP ${await sendWebhook(env, r, r.status === 'success' ? 'success' : 'failed')} (a duplicate must change nothing).`;
    return redirect('/dev/livepay?msg=' + encodeURIComponent(msg));
  }

  // ─────────── inbox (emails the app "sent") ───────────
  if (path === '/dev/outbox') {
    const link = (t: string) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
    return html('Dev inbox', ctx.outbox.length === 0 ? '<p>No emails yet. Register an account and they appear here.</p>' :
      ctx.outbox.slice(0, 30).map((m) => `<div class="card"><small>${esc(m.at)} → ${esc(m.to)}</small><br><b>${esc(m.subject)}</b><p style="white-space:pre-wrap">${link(m.text)}</p></div>`).join(''));
  }

  // ─────────── helpers ───────────
  if (path === '/dev/grant') {
    let msg = '';
    if (q('email')) {
      const u: any = raw.prepare('SELECT id FROM users WHERE email=?').get(q('email').toLowerCase());
      const amt = parseInt(q('amount'), 10);
      if (!u) msg = 'No user with that email.'; else if (!Number.isInteger(amt) || amt === 0 || Math.abs(amt) > 1_000_000) msg = 'Amount must be a non-zero whole number.';
      else msg = `Result: ${await applyLedger(env.DB, { userId: u.id, type: 'admin_adjustment', amount: amt, reference: `dev-grant:${crypto.randomUUID()}`, description: 'Dev tools grant' })}`;
    }
    return html('Give test coins', `${msg ? `<div class="card"><b>${esc(msg)}</b></div>` : ''}<form><label>User email<input name="email" type="email" value="${esc(q('email'))}"></label>
      <label>Coins (negative removes)<input name="amount" inputmode="numeric" value="${esc(q('amount') || '1000')}"></label><button class="b">Apply</button></form><p><small>Goes through the real ledger as an admin adjustment.</small></p>`);
  }
  if (path === '/dev/ip') {
    const n = parseInt(q('n'), 10);
    if (n >= 1 && n <= 250) return html('Simulated network', `<div class="card">Now acting from network <b>10.0.0.${n}</b>.</div><p>Accounts created from different networks are not treated as duplicates by the anti-abuse checks.</p>`, { 'Set-Cookie': `dev_ip=10.0.0.${n}; Path=/; Max-Age=31536000` });
    return html('Simulated network', `<p>Every request from this phone looks like the same network, so duplicate-account checks (welcome reward, referrals, per-campaign limits) would trigger. Pick a network number to act as a different person:</p>
      ${[1, 2, 3, 4, 5, 6].map((i) => `<a class="b" href="/dev/ip?n=${i}">Network ${i}</a>`).join('')}`);
  }
  if (path === '/dev/reset-limits') { raw.exec('DELETE FROM rate_limits'); return html('Rate limits', '<div class="card">Cleared all rate-limit counters.</div>'); }
  if (path === '/dev/cron') { await ctx.runCron(); return html('Background jobs', '<div class="card">Ran the scheduled jobs once (payment re-checks, expiries, settlements).</div>'); }
  if (path === '/dev/make-admin') {
    const u: any = raw.prepare('SELECT id FROM users WHERE email=?').get(q('email').toLowerCase());
    if (u) raw.prepare("INSERT OR IGNORE INTO user_roles (user_id, role, granted_by, created_at) VALUES (?, 'admin', 'dev', ?)").run(u.id, now());
    return html('Make admin', `<div class="card">${u ? 'Done: that user is now an admin.' : 'No user with that email.'}</div><form><label>Email<input name="email" type="email"></label><button class="b">Make admin</button></form>`);
  }
  if (path === '/dev/db') {
    const t = ['users', 'wallets', 'coin_transactions', 'payments', 'campaigns', 'campaign_participations', 'surveys', 'survey_responses', 'subscriptions', 'social_accounts', 'contact_messages', 'fraud_flags', 'notifications'];
    return html('Database', t.map((n) => `<div class="card">${n}: <b>${(raw.prepare(`SELECT COUNT(*) c FROM ${n}`).get() as any).c}</b></div>`).join(''));
  }
  if (path === '/dev' || path === '/dev/') {
    return html('Dev tools', `<p>Local testing helpers. Not part of the real app.</p>
      <a class="b" href="/dev/outbox">Inbox (verify &amp; reset links)</a><a class="b" href="/dev/livepay">Fake LivePay</a><a class="b" href="/dev/grant">Give test coins</a>
      <a class="b" href="/dev/ip">Simulated network</a><a class="b" href="/dev/make-admin">Make admin</a><a class="b g" href="/dev/cron">Run background jobs</a>
      <a class="b g" href="/dev/reset-limits">Reset rate limits</a><a class="b g" href="/dev/db">Database counts</a>
      <p><small>The app itself: <a href="${esc(env.APP_URL)}">${esc(env.APP_URL)}</a></small></p>`);
  }
  return html('Not found', '<p>Unknown dev page.</p>');
}
