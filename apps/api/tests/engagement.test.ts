// Runs the real campaign SQL against a real SQLite file (same adapter the Termux dev server uses).
// Run: npm test -w apps/api      (needs Node 22+; no Cloudflare account)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { CAMPAIGN_DEFAULTS, costFor } from '../src/campaigns/config';
import { startParticipation, completeParticipation } from '../src/campaigns/participation';
import { approveSubmission, rejectSubmission, autoApproveDue, disputeRejection } from '../src/campaigns/review';
import { settleCampaign } from '../src/campaigns/lifecycle';
import { parseLink, resolveShortLink, isAllowedEmbed, isShortener } from '../src/lib/links';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'test.db'));
const db = d1 as unknown as D1Database;
// Tests exercise the review mechanism, so they use a 24 h review window regardless of the live default (0 = instant pay).
const S = { ...CAMPAIGN_DEFAULTS, review_hold_hours: 24 };
const now = () => new Date().toISOString();
let n = 0;

before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

async function user(name: string, coins = 0) {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `REF${n}${name}`, now(), now(), now());
  raw.prepare(`INSERT INTO wallets (user_id,balance,updated_at) VALUES (?,?,?)`).run(id, coins, now());
  return id;
}
async function campaign(owner: string, action: string, reward = 5, budget = 200) {
  const id = crypto.randomUUID(), cost = costFor(reward, S.campaign_fee_percent);
  raw.prepare(`INSERT INTO campaigns (id,owner_id,title,description,category_id,platform,destination_url,budget_type,budget_total,reward_per_completion,cost_per_completion,min_seconds,
      status,funded_at,created_at,updated_at,action_type,link_kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, owner, 'Test campaign', 'desc desc desc', 'cat_tiktok', 'tiktok', 'https://www.tiktok.com/@a.b/video/7301234567890123456', 'coins', budget, reward, cost, 15, 'active', now(), now(), now(), action, 'content');
  return { id, cost };
}
const balance = (u: string) => (raw.prepare(`SELECT balance b FROM wallets WHERE user_id=?`).get(u) as any).b as number;
const camp = (id: string) => raw.prepare(`SELECT budget_spent s, budget_reserved r, status FROM campaigns WHERE id=?`).get(id) as any;
const backdate = (pid: string, sec = 120) => raw.prepare(`UPDATE campaign_participations SET started_at=? WHERE id=?`).run(new Date(Date.now() - sec * 1000).toISOString(), pid);

async function claim(campaignId: string, userId: string, proof: any = { confirm: true }) {
  const st = await startParticipation(db, { campaignId, userId, userCountry: 'UG', ipHash: 'ip' + userId, s: S });
  assert.equal(st.ok, true, JSON.stringify(st));
  if (!st.ok) throw new Error();
  backdate(st.participationId);
  const r = await completeParticipation(db, { participationId: st.participationId, userId, token: st.token, s: S, proof });
  return { pid: st.participationId, r };
}

test('view campaign still pays immediately (regression)', async () => {
  const adv = await user('adv', 1000), m = await user('m');
  const c = await campaign(adv, 'view');
  const { r } = await claim(c.id, m, {});
  assert.equal(r.ok && !r.pending, true);
  assert.equal(balance(m), 5);
  assert.equal(camp(c.id).s, c.cost);
});

test('like: claim is held, nothing paid, budget stays reserved until approved', async () => {
  const adv = await user('adv', 1000), m = await user('m');
  const c = await campaign(adv, 'like');
  const { pid, r } = await claim(c.id, m);
  assert.equal(r.ok && r.pending, true);
  assert.equal(balance(m), 0);
  assert.deepEqual([camp(c.id).s, camp(c.id).r], [0, c.cost]);
  assert.equal(await approveSubmission(db, pid, S, adv), 'approved');
  assert.equal(balance(m), 5);
  assert.deepEqual([camp(c.id).s, camp(c.id).r], [c.cost, 0]);
});

test('approving twice pays once', async () => {
  const adv = await user('adv', 1000), m = await user('m');
  const c = await campaign(adv, 'share');
  const { pid } = await claim(c.id, m);
  const [a, b] = await Promise.all([approveSubmission(db, pid, S, adv), approveSubmission(db, pid, S, null)]);
  assert.deepEqual([a, b].sort(), ['approved', 'not_submitted']);
  assert.equal(balance(m), 5);
  assert.equal(camp(c.id).s, c.cost);
});

test('proof rules: like needs the confirm tick, follow needs a handle, comment needs unique text', async () => {
  const adv = await user('adv', 1000);
  const like = await campaign(adv, 'like'), follow = await campaign(adv, 'follow', 5), com = await campaign(adv, 'comment', 8);
  assert.equal((await claim(like.id, await user('m'), {})).r.ok, false);
  assert.equal((await claim(follow.id, await user('m'), { text: 'not a handle!!' })).r.ok, false);
  assert.equal((await claim(follow.id, await user('m'), { text: '@my.handle' })).r.ok, true);
  assert.equal((await claim(com.id, await user('m'), { text: 'Great video, loved the ending' })).r.ok, true);
  const dup = await claim(com.id, await user('m'), { text: '  great VIDEO, loved the ending ' });
  assert.equal(dup.r.ok, false);
  assert.equal(!dup.r.ok && dup.r.code, 'duplicate_comment');
});

test('a bad proof leaves the task open so the member can fix it and resubmit', async () => {
  const adv = await user('adv', 1000), m = await user('m');
  const c = await campaign(adv, 'like');
  const st = await startParticipation(db, { campaignId: c.id, userId: m, userCountry: 'UG', ipHash: 'r', s: S });
  assert.equal(st.ok, true); if (!st.ok) return;
  backdate(st.participationId);
  assert.equal((await completeParticipation(db, { participationId: st.participationId, userId: m, token: st.token, s: S, proof: {} })).ok, false);
  const again = await completeParticipation(db, { participationId: st.participationId, userId: m, token: st.token, s: S, proof: { confirm: true } });
  assert.equal(again.ok && again.pending, true);
});

test('reject: no coins, budget goes back to the campaign, member is told why', async () => {
  const adv = await user('adv', 1000), m = await user('m');
  const c = await campaign(adv, 'follow');
  const { pid } = await claim(c.id, m, { text: 'someone' });
  assert.equal(await rejectSubmission(db, pid, adv, 'I do not see the follow'), 'rejected');
  assert.equal(balance(m), 0);
  assert.deepEqual([camp(c.id).s, camp(c.id).r], [0, 0]);
  assert.equal(await rejectSubmission(db, pid, adv, 'again'), 'not_submitted');
  assert.equal(await approveSubmission(db, pid, S, adv), 'not_submitted');
  const note = raw.prepare(`SELECT body FROM notifications WHERE user_id=? AND type='submission_rejected'`).get(m) as any;
  assert.match(note.body, /do not see the follow/);
});

test('reject after the campaign ended refunds the advertiser exactly once', async () => {
  const adv = await user('adv', 0), m = await user('m');
  const c = await campaign(adv, 'like');
  const { pid } = await claim(c.id, m);
  assert.equal(await settleCampaign(db, c.id, 'cancelled', { from: ['active'], ownerId: adv }), 'settled');
  const before = balance(adv);
  assert.equal(await rejectSubmission(db, pid, adv, 'not done'), 'rejected');
  assert.equal(balance(adv) - before, c.cost);
});

test('auto-approve pays submissions whose review window passed, and only those', async () => {
  const adv = await user('adv', 1000), a = await user('a'), b = await user('b');
  const c = await campaign(adv, 'like');
  const x = await claim(c.id, a), y = await claim(c.id, b);
  raw.prepare(`UPDATE campaign_participations SET review_due_at=? WHERE id=?`).run(new Date(Date.now() - 1000).toISOString(), x.pid);
  assert.equal(await autoApproveDue(db, S), 1);
  assert.equal(balance(a), 5); assert.equal(balance(b), 0);
  assert.equal((raw.prepare(`SELECT status FROM campaign_participations WHERE id=?`).get(y.pid) as any).status, 'submitted');
});

test('daily earning cap counts claims waiting for review', async () => {
  const adv = await user('adv', 100000), m = await user('m');
  const s = { ...S, daily_campaign_earn_cap: 10 };
  const c1 = await campaign(adv, 'like', 5), c2 = await campaign(adv, 'like', 5), c3 = await campaign(adv, 'like', 5);
  for (const c of [c1, c2]) {
    const st = await startParticipation(db, { campaignId: c.id, userId: m, userCountry: 'UG', ipHash: 'x', s });
    assert.equal(st.ok, true);
    if (st.ok) { backdate(st.participationId); await completeParticipation(db, { participationId: st.participationId, userId: m, token: st.token, s, proof: { confirm: true } }); }
  }
  const third = await startParticipation(db, { campaignId: c3.id, userId: m, userCountry: 'UG', ipHash: 'x', s });
  assert.equal(!third.ok && third.code, 'daily_cap');
});

test('members with repeated rejections cannot start new engagement tasks; disputes do not count', async () => {
  const adv = await user('adv', 100000), m = await user('m');
  const pids: string[] = [];
  for (let i = 0; i < 3; i++) { const c = await campaign(adv, 'like'); const { pid } = await claim(c.id, m); await rejectSubmission(db, pid, adv, 'nope'); pids.push(pid); }
  const next = await campaign(adv, 'like');
  const blocked = await startParticipation(db, { campaignId: next.id, userId: m, userCountry: 'UG', ipHash: 'x', s: S });
  assert.equal(!blocked.ok && blocked.code, 'trust');
  assert.equal(await disputeRejection(db, pids[0], m), 'ok');
  assert.equal(await disputeRejection(db, pids[0], m), 'not_found');
  assert.equal((raw.prepare(`SELECT COUNT(*) n FROM fraud_flags WHERE kind='submission_dispute'`).get() as any).n >= 1, true);
  const ok = await startParticipation(db, { campaignId: next.id, userId: m, userCountry: 'UG', ipHash: 'x', s: S });
  assert.equal(ok.ok, true);
  const viewC = await campaign(adv, 'view');   // plain visits are never blocked
  assert.equal((await startParticipation(db, { campaignId: viewC.id, userId: await user('z'), userCountry: 'UG', ipHash: 'q', s: S })).ok, true);
});

test('budget can never be overspent by queued claims', async () => {
  const adv = await user('adv', 1000);
  const c = await campaign(adv, 'like', 5, 12);          // cost 6 each: room for exactly 2
  const results = [];
  for (let i = 0; i < 4; i++) results.push((await startParticipation(db, { campaignId: c.id, userId: await user('u'), userCountry: 'UG', ipHash: 'i' + i, s: S })).ok);
  assert.deepEqual(results, [true, true, false, false]);
});

// ── link parsing ──
test('parseLink: TikTok, YouTube, Instagram, Facebook, X, website', () => {
  const t = parseLink('https://www.tiktok.com/@some.user/video/7301234567890123456?_t=abc&_r=1');
  assert.deepEqual([t.platform, t.kind, t.url, t.embedUrl], ['tiktok', 'content', 'https://www.tiktok.com/@some.user/video/7301234567890123456', 'https://www.tiktok.com/embed/v2/7301234567890123456']);
  assert.deepEqual([parseLink('https://www.tiktok.com/@some.user').kind, parseLink('https://www.tiktok.com/@some.user').handle], ['profile', 'some.user']);
  assert.equal(parseLink('https://vm.tiktok.com/ZMabc123/').short, true);
  assert.equal(parseLink('https://youtu.be/dQw4w9WgXcQ').embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(parseLink('https://www.youtube.com/@MrBeast').kind, 'profile');
  assert.equal(parseLink('https://www.instagram.com/reel/C1abcDEFg/?igsh=1').embedUrl, 'https://www.instagram.com/reel/C1abcDEFg/embed');
  assert.equal(parseLink('https://x.com/jack/status/1234567890123456789').embedUrl, 'https://platform.twitter.com/embed/Tweet.html?id=1234567890123456789');
  assert.equal(parseLink('https://www.facebook.com/somepage/videos/123456789').kind, 'content');
  assert.deepEqual([parseLink('https://example.com/shop').platform, parseLink('https://example.com/shop').embedUrl], ['website', null]);
  assert.equal(parseLink('https://tiktok.com.evil.example/@a/video/7301234567890123456').platform, 'website');   // look-alike host
  assert.equal(isAllowedEmbed('https://www.tiktok.com/embed/v2/1'), true);
  assert.equal(isAllowedEmbed('https://evil.example/embed'), false);
  assert.equal(isAllowedEmbed('javascript:alert(1)'), false);
  assert.equal(isShortener('bit.ly'), true);
});

test('resolveShortLink follows TikTok redirects only', async () => {
  const final = 'https://www.tiktok.com/@a.b/video/7301234567890123456?_t=1';
  const ok = (async (u: string) => u.includes('vm.tiktok.com')
    ? new Response(null, { status: 301, headers: { location: final } }) : new Response('', { status: 200 })) as unknown as typeof fetch;
  assert.equal(await resolveShortLink('https://vm.tiktok.com/ZMabc/', ok), 'https://www.tiktok.com/@a.b/video/7301234567890123456');
  const evil = (async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } })) as unknown as typeof fetch;
  assert.equal(await resolveShortLink('https://vm.tiktok.com/ZMabc/', evil), null);
  assert.equal(await resolveShortLink('https://evil.example/x', ok), null);
});
