import type { Env } from '../env';
import { getSetting } from '../lib/settings';
import { notify } from '../lib/notify';
import { sendEmail } from '../lib/email';
import { timingSafeEqual } from '../lib/crypto';

/**
 * Task reminders. Once a day (inside a daytime window, East Africa) every verified member who has NEW tasks they can do hears about it:
 * one in-app notice and one email. Never more than one a day, never when there is nothing new, never after they unsubscribe, and the
 * number of emails per day is capped so the email service is not overrun. Every email carries a one-click unsubscribe.
 */
export type Mailer = (m: { to: string; subject: string; text: string; html: string; headers: Record<string, string> }) => Promise<void>;
type REnv = Pick<Env, 'DB' | 'IP_HASH_SALT' | 'APP_ORIGIN'> & Partial<Env>;
const iso = (d = Date.now()) => new Date(d).toISOString();
const enc = new TextEncoder();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const baseUrl = (env: REnv) => (env.APP_ORIGIN.split(',')[0] ?? '').trim().replace(/\/$/, '');

/** Signed so only the owner of the email can unsubscribe that person; it cannot be guessed or reused for anything else. */
export async function unsubToken(env: REnv, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.IP_HASH_SALT + ':unsubscribe'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('unsub:' + userId));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function verifyUnsub(env: REnv, userId: string, token: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(userId) || !/^[0-9a-f]{64}$/.test(token)) return false;
  return timingSafeEqual(enc.encode(await unsubToken(env, userId)), enc.encode(token));
}

export async function setOptOut(db: D1Database, userId: string, optout: boolean) {
  await db.prepare(`INSERT INTO reminder_state (user_id, optout, optout_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET optout=?2, optout_at=?3`).bind(userId, optout ? 1 : 0, optout ? iso() : null).run();
}
export async function isOptedOut(db: D1Database, userId: string) {
  return !!(await db.prepare(`SELECT 1 FROM reminder_state WHERE user_id=? AND optout=1`).bind(userId).first());
}

/** The tasks this person can do now, newer than `since`: same rules as the Discover list (active, in date, funded, not theirs, not already started, right country). */
const AVAILABLE = `c.status='active' AND (c.starts_at IS NULL OR c.starts_at<=?1) AND (c.ends_at IS NULL OR c.ends_at>?1)
  AND c.budget_total - c.budget_spent - c.budget_reserved >= c.cost_per_completion AND c.owner_id<>?2
  AND NOT EXISTS (SELECT 1 FROM campaign_participations p WHERE p.campaign_id=c.id AND p.user_id=?2)
  AND (c.target_countries='[]' OR c.target_countries LIKE '%"' || ?3 || '"%') AND c.created_at > ?4`;
export async function newTasksFor(db: D1Database, u: { id: string; country: string }, since: string) {
  const a = [iso(), u.id, u.country ?? '', since] as const;
  const [n, list] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM campaigns c WHERE ${AVAILABLE}`).bind(...a).first<{ n: number }>(),
    db.prepare(`SELECT c.title, c.platform FROM campaigns c WHERE ${AVAILABLE} ORDER BY c.created_at DESC LIMIT 5`).bind(...a).all<{ title: string; platform: string }>(),
  ]);
  return { total: n?.n ?? 0, top: list.results };
}

export async function buildDigest(env: REnv, u: { id: string; username: string }, t: { total: number; top: { title: string; platform: string }[] }) {
  const base = baseUrl(env); const token = await unsubToken(env, u.id);
  const unsub = `${base}/unsubscribe?u=${u.id}&t=${token}`; const oneClick = `${base}/api/reminders/unsubscribe?u=${u.id}&t=${token}`;
  const subject = t.total === 1 ? '1 new task you can earn from on VIRAL BOOST' : `${t.total} new tasks you can earn from on VIRAL BOOST`;
  const lines = t.top.map((x) => `• ${x.title} (${x.platform})`);
  const more = t.total > t.top.length ? `\n…and ${t.total - t.top.length} more.` : '';
  const text = `Hi ${u.username},\n\nNew tasks are waiting for you on VIRAL BOOST:\n\n${lines.join('\n')}${more}\n\nOpen them and earn: ${base}/discover\n\nYou get this email at most once a day, and only when there is something new.\nStop these emails: ${unsub}\n`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;color:#0f172a"><h2 style="margin:0 0 8px">${esc(subject)}</h2><p>Hi ${esc(u.username)}, new tasks are waiting for you:</p><ul style="padding-left:18px">${t.top.map((x) => `<li style="margin:6px 0"><b>${esc(x.title)}</b> <span style="color:#64748b">(${esc(x.platform)})</span></li>`).join('')}</ul>${t.total > t.top.length ? `<p>…and ${t.total - t.top.length} more.</p>` : ''}<p style="margin:20px 0"><a href="${base}/discover" style="background:#5b49ee;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">See the tasks</a></p><p style="font-size:12px;color:#64748b">You get this at most once a day, and only when there is something new. <a href="${unsub}">Stop these emails</a></p></div>`;
  return { subject, text, html, headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

const defaultMailer = (env: REnv): Mailer => (m) => sendEmail(env as Env, m);

interface Cand { id: string; email: string; username: string; country: string; created_at: string; notification_prefs: string; last_sent_at: string | null }
export interface RunResult { checked: number; emailed: number; notified: number; skipped: string | null }

/** Called every minute by the cron. Does a small batch each time; the daily window and cap decide how many get done. */
export async function runTaskReminders(env: REnv, o: { limit?: number; now?: Date; send?: Mailer } = {}): Promise<RunResult> {
  const db = env.DB; const now = o.now ?? new Date(); const out: RunResult = { checked: 0, emailed: 0, notified: 0, skipped: null };
  if (!(await getSetting<boolean>(db, 'task_reminders_enabled', true))) { out.skipped = 'off'; return out; }
  const hour = await getSetting<number>(db, 'task_email_hour_utc', 6);        // 06:00 UTC = 09:00 in Uganda
  if (now.getUTCHours() < hour || now.getUTCHours() >= hour + 10) { out.skipped = 'outside the daytime window'; return out; }
  const day = now.toISOString().slice(0, 10); const dayStart = `${day}T00:00:00.000Z`;
  const cap = await getSetting<number>(db, 'task_email_daily_cap', 200);
  let sentToday = (await db.prepare(`SELECT COUNT(*) n FROM reminder_state WHERE last_email_at >= ?`).bind(dayStart).first<{ n: number }>())?.n ?? 0;
  const send = o.send ?? defaultMailer(env);
  const { results } = await db.prepare(
    `SELECT u.id, u.email, u.username, u.country, u.created_at, p.notification_prefs, r.last_sent_at
       FROM users u JOIN user_profiles p ON p.user_id=u.id LEFT JOIN reminder_state r ON r.user_id=u.id
      WHERE u.status='active' AND u.email_verified_at IS NOT NULL AND u.created_at < ?1 AND COALESCE(r.optout,0)=0 AND (r.last_checked_day IS NULL OR r.last_checked_day < ?2)
      ORDER BY COALESCE(r.last_checked_day,'') ASC, u.created_at ASC LIMIT ?3`,
  ).bind(iso(now.getTime() - 86400_000), day, Math.min(o.limit ?? 15, 50)).all<Cand>();
  for (const u of results) {
    let prefs = { email: true, inApp: true }; try { prefs = { ...prefs, ...JSON.parse(u.notification_prefs) }; } catch { /* keep defaults */ }
    const since = u.last_sent_at ?? u.created_at;
    const t = await newTasksFor(db, u, since); out.checked++;
    let sent = false;
    if (t.total > 0) {
      if (prefs.email && sentToday >= cap) { out.skipped = 'daily email cap reached'; break; }      // not marked: tried again tomorrow window
      if (prefs.inApp) { await notify(db, u.id, 'task_digest', t.total === 1 ? '1 new task for you' : `${t.total} new tasks for you`, `${t.top.slice(0, 3).map((x) => x.title).join(', ')}${t.total > 3 ? '…' : ''}. Open Discover to start earning.`); out.notified++; sent = true; }
      if (prefs.email) { await send({ to: u.email, ...(await buildDigest(env, u, t)) }); out.emailed++; sentToday++; sent = true; }
    }
    await db.prepare(`INSERT INTO reminder_state (user_id, last_checked_day, last_sent_at, last_email_at) VALUES (?1, ?2, ?3, ?4)
                      ON CONFLICT(user_id) DO UPDATE SET last_checked_day=?2, last_sent_at=COALESCE(?3, last_sent_at), last_email_at=COALESCE(?4, last_email_at)`)
      .bind(u.id, day, sent ? iso(now.getTime()) : null, t.total > 0 && prefs.email ? iso(now.getTime()) : null).run();
  }
  return out;
}

/** Admin test: send the digest for one person right now (ignores the window and the once-a-day rule). Returns what was sent. */
export async function sendDigestNow(env: REnv, userId: string, send?: Mailer) {
  const u = await env.DB.prepare(`SELECT id, email, username, country FROM users WHERE id=?`).bind(userId).first<{ id: string; email: string; username: string; country: string }>();
  if (!u) return null;
  const t = await newTasksFor(env.DB, u, '1970-01-01T00:00:00.000Z');
  if (t.total === 0) return { sent: false, tasks: 0 };
  await (send ?? defaultMailer(env))({ to: u.email, ...(await buildDigest(env, u, t)) });
  return { sent: true, tasks: t.total };
}
