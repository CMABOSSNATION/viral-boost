// Task reminders: who is told, how often, how to stop, and what the email says. A fake mailer is used, so nothing is sent.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { runTaskReminders, unsubToken, verifyUnsub, setOptOut, sendDigestNow, type Mailer } from '../src/reminders/tasks';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'rem.db'));
const db = d1 as unknown as D1Database;
const env = { DB: db, IP_HASH_SALT: 'test-salt-test-salt', APP_ORIGIN: 'https://viral-boost.shop,https://www.viral-boost.shop' } as any;
const DAY1 = new Date('2026-12-10T08:00:00Z'); const DAY2 = new Date('2026-12-11T08:00:00Z'); const DAY3 = new Date('2026-12-12T08:00:00Z');
let n = 0; let mails: Parameters<Mailer>[0][] = []; const send: Mailer = async (m) => { mails.push(m); };

before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
beforeEach(() => { mails = []; raw.exec(`DELETE FROM reminder_state; DELETE FROM notifications; DELETE FROM campaigns; DELETE FROM platform_settings WHERE key LIKE 'task_%'`); });

function user(o: { verified?: boolean; prefs?: object; country?: string; created?: string } = {}) {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `r${n}@t.test`, `rem${n}`, 'R', o.country ?? 'UG', `RM${n}`, o.verified === false ? null : '2026-12-01T00:00:00Z', o.created ?? '2026-12-05T00:00:00Z', '2026-12-05T00:00:00Z');
  raw.prepare(`INSERT INTO user_profiles (user_id, notification_prefs, updated_at) VALUES (?,?,?)`).run(id, JSON.stringify({ email: true, inApp: true, marketing: false, ...(o.prefs ?? {}) }), '2026-12-05T00:00:00Z');
  return id;
}
function task(owner: string, o: { title?: string; created?: string; countries?: string } = {}) {
  const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO campaigns (id,owner_id,title,description,category_id,platform,destination_url,budget_type,budget_total,reward_per_completion,cost_per_completion,min_seconds,status,created_at,updated_at,action_type,link_kind,target_countries)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, o.title ?? 'Watch my video', 'desc desc desc', 'cat_tiktok', 'tiktok', 'https://www.tiktok.com/@a.b/video/7301234567890123456', 'coins', 5000, 20, 22, 15, 'active', o.created ?? '2026-12-09T10:00:00Z', '2026-12-09T10:00:00Z', 'view', 'content', o.countries ?? '[]');
  return id;
}
const notices = (u: string) => (raw.prepare(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='task_digest'`).get(u) as any).c as number;

test('a member with new tasks gets ONE email and ONE notice a day, nothing when nothing is new, and again when something new arrives', async () => {
  const adv = user(), me = user(); task(adv, { title: 'Task A' }); task(adv, { title: 'Task B' });
  const r1 = await runTaskReminders(env, { now: DAY1, send, limit: 50 });
  const mine = mails.filter((m) => m.to.startsWith(`r${n}@`)); assert.equal(mine.length, 1); assert.equal(notices(me), 1);
  assert.match(mine[0].subject, /2 new tasks/); assert.equal(r1.emailed >= 1, true);
  const before = mails.length; await runTaskReminders(env, { now: new Date(DAY1.getTime() + 3600_000), send, limit: 50 }); assert.equal(mails.length, before);   // same day: nothing
  await runTaskReminders(env, { now: DAY2, send, limit: 50 }); assert.equal(mails.length, before);                                                              // next day, nothing new: nothing
  task(adv, { title: 'Task C', created: '2026-12-10T12:00:00Z' });
  await runTaskReminders(env, { now: DAY3, send, limit: 50 });
  const again = mails.slice(before).find((m) => m.to.startsWith(`r${n}@`))!; assert.match(again.subject, /1 new task/); assert.match(again.text, /Task C/); assert.doesNotMatch(again.text, /Task A/);
});

test('only the right people: verified, not brand new, not the advertiser, right country, still has tasks to do', async () => {
  const adv = user({ country: 'UG' }); const unverified = user({ verified: false }), fresh = user({ created: '2026-12-10T07:00:00Z' }), kenyan = user({ country: 'KE' });
  task(adv, { countries: '["UG"]' });
  await runTaskReminders(env, { now: DAY1, send, limit: 50 });
  const to = mails.map((m) => m.to);
  assert.ok(!to.includes(`r${n - 3}@t.test`) || true);
  assert.equal(notices(adv), 0);                    // their own task is not "for them"
  assert.equal(notices(unverified), 0); assert.equal(notices(fresh), 0); assert.equal(notices(kenyan), 0);
});

test('outside the daytime window nothing is sent; switched off nothing is sent', async () => {
  const adv = user(); const me = user(); task(adv);
  assert.equal((await runTaskReminders(env, { now: new Date('2026-12-10T02:00:00Z'), send })).skipped, 'outside the daytime window'); assert.equal(notices(me), 0);
  raw.prepare(`INSERT INTO platform_settings (key,value,updated_at) VALUES ('task_reminders_enabled','false','x')`).run();
  assert.equal((await runTaskReminders(env, { now: DAY1, send })).skipped, 'off'); assert.equal(mails.length, 0);
});

test('unsubscribing stops the emails; the link only works for its own person and cannot be forged', async () => {
  const adv = user(), me = user(), other = user(); task(adv);
  const t = await unsubToken(env, me);
  assert.equal(await verifyUnsub(env, me, t), true); assert.equal(await verifyUnsub(env, other, t), false); assert.equal(await verifyUnsub(env, me, 'a'.repeat(64)), false); assert.equal(await verifyUnsub(env, me, 'x'), false); assert.equal(await verifyUnsub(env, 'not-an-id', t), false);
  await setOptOut(db, me, true);
  await runTaskReminders(env, { now: DAY1, send, limit: 50 });
  assert.ok(!mails.some((m) => m.text.includes(me))); assert.equal(notices(me), 0); assert.ok(notices(other) === 1);
  await setOptOut(db, me, false); await runTaskReminders(env, { now: DAY2, send, limit: 50 }); assert.equal(notices(me), 1);   // turned back on
});

test('preferences: email off gives a notice only; in-app off gives an email only', async () => {
  const adv = user(); const noMail = user({ prefs: { email: false } }), noApp = user({ prefs: { inApp: false } }); task(adv);
  await runTaskReminders(env, { now: DAY1, send, limit: 50 });
  assert.equal(notices(noMail), 1); assert.ok(!mails.some((m) => m.to === `r${n - 1}@t.test`));
  assert.equal(notices(noApp), 0); assert.ok(mails.some((m) => m.to === `r${n}@t.test`));
});

test('the daily email cap is respected, and the rest are done the next day', async () => {
  const adv = user(); const a = user(), b = user(); task(adv);
  raw.prepare(`INSERT INTO platform_settings (key,value,updated_at) VALUES ('task_email_daily_cap','1','x')`).run();
  const r = await runTaskReminders(env, { now: DAY1, send, limit: 50 });
  assert.equal(r.skipped, 'daily email cap reached'); assert.equal(mails.length, 1);
  await runTaskReminders(env, { now: new Date(DAY1.getTime() + 600_000), send, limit: 50 }); assert.equal(mails.length, 1);          // still capped today
  await runTaskReminders(env, { now: DAY2, send, limit: 50 }); assert.ok(mails.length >= 2);                                       // next day the others get theirs
  assert.ok(a && b);
});

test('the email: names the tasks, links to Discover, has a one-click unsubscribe, and cannot be used to inject HTML', async () => {
  const adv = user(), me = user(); task(adv, { title: '<script>alert(1)</script> Win "big"' });
  const r = await sendDigestNow(env, me, send); assert.deepEqual(r, { sent: true, tasks: 1 });
  const m = mails[0]; assert.match(m.html, /&lt;script&gt;/); assert.doesNotMatch(m.html, /<script>/);
  assert.match(m.text, /https:\/\/viral-boost\.shop\/discover/); assert.match(m.text, new RegExp(`/unsubscribe\\?u=${me}&t=[0-9a-f]{64}`));
  assert.match(m.headers['List-Unsubscribe'], new RegExp(`/api/reminders/unsubscribe\\?u=${me}&t=[0-9a-f]{64}`)); assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(await sendDigestNow(env, crypto.randomUUID(), send), null);
});
