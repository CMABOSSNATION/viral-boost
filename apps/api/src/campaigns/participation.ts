import { randomToken, sha256Hex } from '../lib/crypto';
import { ACTIONS, utcDay, type ActionType, type CampaignSettings } from './config';
import { uniqueNow } from '../lib/time';

const iso = () => new Date().toISOString();
export type StartResult =
  | { ok: true; participationId: string; token: string; minSeconds: number; destinationUrl: string; startedAt: string; expiresAt: string }
  | { ok: false; status: number; code: string; message: string };
const fail = (status: number, code: string, message: string): StartResult => ({ ok: false, status, code, message });

/**
 * Reserve one completion's worth of budget for this user and open a participation, in ONE atomic batch.
 * The reservation INSERT is the gate: it only inserts if budget remains, the user hasn't participated, and the
 * user isn't hoarding open participations. Every later statement depends on that row, so two users can never
 * reserve the same last slice of budget.
 */
export async function startParticipation(db: D1Database, a: {
  campaignId: string; userId: string; userCountry: string; ipHash: string; s: CampaignSettings;
}): Promise<StartResult> {
  const now = iso();
  const c = await db.prepare(
    `SELECT id, owner_id, status, starts_at, ends_at, target_countries, min_seconds, destination_url, reward_per_completion,
            cost_per_completion, daily_cap, action_type, (budget_total - budget_spent - budget_reserved) AS remaining FROM campaigns WHERE id=?`,
  ).bind(a.campaignId).first<any>();
  if (!c) return fail(404, 'not_found', 'Campaign not found');
  if (c.owner_id === a.userId) return fail(400, 'own_campaign', 'You cannot take part in your own campaign');
  if (c.status !== 'active' || (c.starts_at && c.starts_at > now) || (c.ends_at && c.ends_at <= now)) return fail(409, 'unavailable', 'This campaign is not available');
  const countries: string[] = JSON.parse(c.target_countries || '[]');
  if (countries.length && !countries.includes(a.userCountry)) return fail(403, 'country', 'This campaign is not available in your country');
  if (await db.prepare(`SELECT 1 FROM campaign_participations WHERE campaign_id=? AND user_id=?`).bind(a.campaignId, a.userId).first())
    return fail(409, 'already', 'You have already taken part in this campaign');
  if (c.remaining < c.cost_per_completion) return fail(409, 'exhausted', 'This campaign has run out of budget');

  const dayStartIso = utcDay() + 'T00:00:00.000Z';
  if (c.daily_cap) {
    const t = await db.prepare(`SELECT COUNT(*) n FROM campaign_participations WHERE campaign_id=? AND started_at >= ?`).bind(a.campaignId, dayStartIso).first<{ n: number }>();
    if ((t?.n ?? 0) >= c.daily_cap) return fail(409, 'daily_exposure', "This campaign has reached today's limit. Try again tomorrow.");
  }
  const ipN = await db.prepare(`SELECT COUNT(*) n FROM campaign_participations WHERE campaign_id=? AND ip_hash=?`).bind(a.campaignId, a.ipHash).first<{ n: number }>();
  if ((ipN?.n ?? 0) >= a.s.campaign_max_per_ip) {
    await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), a.userId, 'campaign_ip_limit', 'low', JSON.stringify({ campaignId: a.campaignId }), now).run();
    return fail(429, 'ip_limit', 'Too many participants from your network for this campaign');
  }
  if (c.action_type !== 'view') {
    // Members whose recent like/follow/comment/share claims were rejected lose access for a while (disputed rejections don't count).
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    const bad = await db.prepare(`SELECT COUNT(*) n FROM campaign_participations WHERE user_id=? AND status='rejected' AND disputed_at IS NULL AND submitted_at >= ?`).bind(a.userId, weekAgo).first<{ n: number }>();
    if ((bad?.n ?? 0) >= a.s.max_rejections_per_week) return fail(403, 'trust', 'Several of your recent submissions were rejected. Please do each task fully and honestly, then try again in a few days.');
  }
  const earned = await db.prepare(
    `SELECT COALESCE(SUM(amount),0) s FROM coin_transactions WHERE user_id=? AND type='reward' AND reference LIKE 'campaign:%' AND created_at >= ?`,
  ).bind(a.userId, utcDay() + 'T00:00:00.000Z').first<{ s: number }>();
  // Rewards waiting for review count against today's cap too, otherwise a member could queue unlimited claims.
  const waiting = await db.prepare(
    `SELECT COALESCE(SUM(c.reward_per_completion),0) s FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.user_id=? AND p.status='submitted'`,
  ).bind(a.userId).first<{ s: number }>();
  if ((earned?.s ?? 0) + (waiting?.s ?? 0) + c.reward_per_completion > a.s.daily_campaign_earn_cap) return fail(429, 'daily_cap', 'Daily campaign earning limit reached. Come back tomorrow.');

  const rid = crypto.randomUUID(), pid = crypto.randomUUID(), token = randomToken(24);
  const expires = new Date(Date.now() + a.s.participation_window_minutes * 60_000).toISOString();
  await db.batch([
    db.prepare(`INSERT INTO campaign_budget_reservations (id,campaign_id,user_id,amount,status,expires_at,created_at)
                SELECT ?1, c.id, ?3, c.cost_per_completion, 'reserved', ?4, ?5 FROM campaigns c
                WHERE c.id=?2 AND c.status='active' AND c.owner_id <> ?3
                  AND (c.starts_at IS NULL OR c.starts_at <= ?5) AND (c.ends_at IS NULL OR c.ends_at > ?5)
                  AND c.budget_total - c.budget_spent - c.budget_reserved >= c.cost_per_completion
                  AND NOT EXISTS (SELECT 1 FROM campaign_participations p WHERE p.campaign_id=c.id AND p.user_id=?3)
                  AND (SELECT COUNT(*) FROM campaign_participations p WHERE p.user_id=?3 AND p.status='started') < ?6
                  AND (c.daily_cap IS NULL OR (SELECT COUNT(*) FROM campaign_participations p WHERE p.campaign_id=c.id AND p.started_at >= ?7) < c.daily_cap)`)
      .bind(rid, a.campaignId, a.userId, expires, now, a.s.max_open_participations, dayStartIso),
    db.prepare(`UPDATE campaigns SET budget_reserved = budget_reserved + (SELECT amount FROM campaign_budget_reservations WHERE id=?1), updated_at=?3
                WHERE id=?2 AND EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=?1)`).bind(rid, a.campaignId, now),
    db.prepare(`INSERT INTO campaign_participations (id,campaign_id,user_id,token_hash,reservation_id,status,started_at,ip_hash,country)
                SELECT ?1,?2,?3,?4,?5,'started',?6,?7,?8 WHERE EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=?5)`)
      .bind(pid, a.campaignId, a.userId, await sha256Hex(token), rid, now, a.ipHash, a.userCountry),
    db.prepare(`INSERT INTO campaign_analytics (id,campaign_id,day,unique_visitors,clicks,by_country)
                SELECT ?1, ?2, ?3, 1, 1, json_object(?4, 1) WHERE EXISTS (SELECT 1 FROM campaign_participations WHERE id=?5)
                ON CONFLICT(campaign_id,day) DO UPDATE SET unique_visitors=unique_visitors+1, clicks=clicks+1,
                  by_country = json_set(by_country, '$.' || ?4, COALESCE(json_extract(by_country, '$.' || ?4), 0) + 1)`)
      .bind(crypto.randomUUID(), a.campaignId, utcDay(), a.userCountry, pid),
  ]);
  if (!(await db.prepare(`SELECT 1 FROM campaign_participations WHERE id=?`).bind(pid).first()))
    return fail(409, 'unavailable', 'This campaign is no longer available, or you have too many open tasks');
  return { ok: true, participationId: pid, token, minSeconds: c.min_seconds, destinationUrl: c.destination_url, startedAt: now, expiresAt: expires };
}

export type CompleteResult =
  | { ok: true; reward: number; campaignId: string; pending?: boolean; dueAt?: string }
  | { ok: false; status: number; code: string; message: string; secondsLeft?: number };

export type Proof = { confirm?: boolean; text?: string; fileId?: string | null };

/** Verify and pay. Statement 1 is the gate (token, window, dwell time, daily cap); everything after hangs off it. */
export async function completeParticipation(db: D1Database, a: {
  participationId: string; userId: string; token: string; s: CampaignSettings; proof?: Proof;
  /** Optional extra proof check (screenshot / YouTube lookup). Returns a message to refuse the claim, or null to continue. */
  check?: (p: any, proof: Proof) => Promise<string | null>;
}): Promise<CompleteResult> {
  const p = await db.prepare(
    `SELECT p.id, p.status, p.token_hash, p.started_at, p.campaign_id, c.status AS cstatus, c.min_seconds, c.action_type, c.reward_per_completion,
            c.platform, c.destination_url, c.target_handle
     FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=? AND p.user_id=?`,
  ).bind(a.participationId, a.userId).first<any>();
  if (!p) return { ok: false, status: 404, code: 'not_found', message: 'Not found' };
  const tokenHash = await sha256Hex(a.token);
  if (tokenHash !== p.token_hash) return { ok: false, status: 403, code: 'bad_token', message: 'Invalid or outdated task token' };
  if (p.status === 'verified') return { ok: false, status: 409, code: 'already', message: 'Already completed' };
  if (p.status !== 'started') return { ok: false, status: 409, code: 'expired', message: 'This task has expired' };
  if (!['active', 'paused', 'completed'].includes(p.cstatus)) return { ok: false, status: 409, code: 'unavailable', message: 'This campaign is no longer available' };

  const elapsed = (Date.now() - Date.parse(p.started_at)) / 1000;
  if (elapsed < p.min_seconds) return { ok: false, status: 425, code: 'too_early', message: 'Keep exploring a little longer', secondsLeft: Math.ceil(p.min_seconds - elapsed) };
  if (elapsed > a.s.participation_window_minutes * 60) return { ok: false, status: 409, code: 'expired', message: 'This task has expired' };

  // Like / follow / subscribe / comment / share: hand the claim to the advertiser instead of paying straight away.
  if (p.action_type && p.action_type !== 'view') {
    if (a.check) { const bad = await a.check(p, a.proof ?? {}); if (bad) return { ok: false, status: 422, code: 'verify', message: bad }; }
    return submitForReview(db, a, p, tokenHash);
  }

  const now = uniqueNow(), tx = crypto.randomUUID();
  // One shared positional parameter list; each statement binds the prefix it needs.
  const P = [
    a.participationId, a.userId, now, tx, tokenHash,
    new Date(Date.now() - p.min_seconds * 1000).toISOString(),                         // ?6 started_at must be <= this
    new Date(Date.now() - a.s.participation_window_minutes * 60_000).toISOString(),    // ?7 started_at must be >= this
    utcDay() + 'T00:00:00.000Z', a.s.daily_campaign_earn_cap,                          // ?8 ?9
    crypto.randomUUID(), utcDay(),                                                     // ?10 ?11 analytics row id, day
  ];
  const RES = `(SELECT reservation_id FROM campaign_participations WHERE id=?1)`;
  await db.batch([
    db.prepare(`UPDATE campaign_participations SET status='verified', submitted_at=?3, verified_at=?3
                WHERE id=?1 AND user_id=?2 AND status='started' AND token_hash=?5 AND started_at <= ?6 AND started_at >= ?7
                  AND (SELECT COALESCE(SUM(amount),0) FROM coin_transactions WHERE user_id=?2 AND type='reward' AND reference LIKE 'campaign:%' AND created_at >= ?8)
                      + (SELECT reward_per_completion FROM campaigns WHERE id = campaign_participations.campaign_id) <= ?9`).bind(...P.slice(0, 9)),
    db.prepare(`INSERT OR IGNORE INTO wallets (user_id,balance,updated_at) VALUES (?2,0,?3)`).bind(...P.slice(0, 3)),
    db.prepare(`INSERT OR IGNORE INTO coin_transactions (id,user_id,type,amount,balance_before,balance_after,reference,description,campaign_id,created_at)
                SELECT ?4, p.user_id, 'reward', c.reward_per_completion, w.balance, w.balance + c.reward_per_completion,
                       'campaign:' || c.id || ':user:' || p.user_id, 'Sponsored content: ' || c.title, c.id, ?3
                FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id JOIN wallets w ON w.user_id=p.user_id
                WHERE p.id=?1 AND p.status='verified' AND p.verified_at=?3 AND p.reward_tx_id IS NULL`).bind(...P.slice(0, 4)),
    db.prepare(`UPDATE wallets SET balance = balance + (SELECT amount FROM coin_transactions WHERE id=?4), updated_at=?3
                WHERE user_id=?2 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?4)`).bind(...P.slice(0, 4)),
    db.prepare(`UPDATE campaign_participations SET reward_tx_id=?4 WHERE id=?1 AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?4)`).bind(...P.slice(0, 4)),
    db.prepare(`UPDATE campaign_budget_reservations SET status='consumed'
                WHERE id=${RES} AND status='reserved' AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?1 AND reward_tx_id=?4)`).bind(...P.slice(0, 4)),
    db.prepare(`UPDATE campaigns SET budget_reserved = budget_reserved - (SELECT amount FROM campaign_budget_reservations WHERE id=${RES}),
                                     budget_spent = budget_spent + (SELECT amount FROM campaign_budget_reservations WHERE id=${RES}), updated_at=?3
                WHERE id=(SELECT campaign_id FROM campaign_participations WHERE id=?1)
                  AND EXISTS (SELECT 1 FROM campaign_budget_reservations WHERE id=${RES} AND status='consumed')
                  AND EXISTS (SELECT 1 FROM campaign_participations WHERE id=?1 AND reward_tx_id=?4)`).bind(...P.slice(0, 4)),
    db.prepare(`INSERT INTO campaign_analytics (id,campaign_id,day,completions,spend)
                SELECT ?10, p.campaign_id, ?11, 1, (SELECT amount FROM campaign_budget_reservations WHERE id=p.reservation_id)
                FROM campaign_participations p WHERE p.id=?1 AND p.reward_tx_id=?4
                ON CONFLICT(campaign_id,day) DO UPDATE SET completions=completions+1, spend=spend+excluded.spend`).bind(...P),
  ]);

  const r = await db.prepare(
    `SELECT p.status, p.campaign_id, t.amount FROM campaign_participations p LEFT JOIN coin_transactions t ON t.id=p.reward_tx_id WHERE p.id=?`,
  ).bind(a.participationId).first<{ status: string; campaign_id: string; amount: number | null }>();
  if (r?.status === 'verified' && r.amount) return { ok: true, reward: r.amount, campaignId: r.campaign_id };
  if (r?.status === 'started') return { ok: false, status: 429, code: 'daily_cap', message: 'Daily campaign earning limit reached. Come back tomorrow.' };
  return { ok: false, status: 409, code: 'expired', message: 'This task could not be completed' };
}

/** Rotate the task token so a user who refreshed the page can continue an open task. */
export async function resumeParticipation(db: D1Database, participationId: string, userId: string) {
  const token = randomToken(24);
  const r = await db.prepare(`UPDATE campaign_participations SET token_hash=? WHERE id=? AND user_id=? AND status='started'`)
    .bind(await sha256Hex(token), participationId, userId).run();
  if (!r.meta.changes) return null;
  const p = await db.prepare(
    `SELECT p.id, p.started_at, c.id campaign_id, c.title, c.destination_url, c.min_seconds, c.reward_per_completion, c.action_type, c.platform, c.embed_url, c.target_handle
     FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.id=?`).bind(participationId).first<any>();
  return { token, participation: p };
}

export async function openParticipations(db: D1Database, userId: string) {
  const { results } = await db.prepare(
    `SELECT p.id, p.started_at, c.id campaign_id, c.title, c.min_seconds, c.reward_per_completion
     FROM campaign_participations p JOIN campaigns c ON c.id=p.campaign_id WHERE p.user_id=? AND p.status='started' ORDER BY p.started_at DESC`,
  ).bind(userId).all<any>();
  return results;
}

const HANDLE = /^@?[A-Za-z0-9._-]{2,40}$/;

/** Validate the member's proof for this action and move started -> submitted. The reward stays reserved until review. */
async function submitForReview(db: D1Database, a: { participationId: string; userId: string; s: CampaignSettings; proof?: Proof }, p: any, tokenHash: string): Promise<CompleteResult> {
  const act = ACTIONS[p.action_type as ActionType];
  if (!act) return { ok: false, status: 409, code: 'unavailable', message: 'This campaign is no longer available' };
  const proof = a.proof ?? {};
  let text: string | null = null;
  if (act.proof === 'confirm' && proof.confirm !== true) return { ok: false, status: 400, code: 'proof', message: `Tick the box to confirm you really did the ${act.label.toLowerCase()}` };
  if (act.proof === 'handle') {
    text = (proof.text ?? '').trim();
    if (!HANDLE.test(text)) return { ok: false, status: 400, code: 'proof', message: 'Enter your own username on that platform (letters, numbers, dot, dash or underscore)' };
  }
  if (act.proof === 'text') {
    text = (proof.text ?? '').trim().replace(/\s+/g, ' ');
    if (text.length < 3 || text.length > 300) return { ok: false, status: 400, code: 'proof', message: p.action_type === 'custom' ? 'Write a short note about what you did (3 to 300 characters)' : 'Paste the exact comment you posted (3 to 300 characters)' };
    const dup = p.action_type === 'custom' ? null : await db.prepare(`SELECT 1 FROM campaign_participations WHERE campaign_id=? AND lower(proof_text)=lower(?) AND status IN ('submitted','verified')`).bind(p.campaign_id, text).first();
    if (dup) return { ok: false, status: 409, code: 'duplicate_comment', message: 'Someone already submitted that exact comment. Write your own.' };
  }
  let fileId: string | null = null;
  if (proof.fileId) {
    if (!(await db.prepare(`SELECT 1 FROM uploaded_files WHERE id=? AND owner_id=?`).bind(proof.fileId, a.userId).first())) return { ok: false, status: 400, code: 'proof', message: 'Screenshot not found' };
    fileId = proof.fileId;
  }
  const now = new Date(), due = new Date(now.getTime() + (p.action_type === 'custom' ? a.s.custom_review_hours : a.s.review_hold_hours) * 3600_000).toISOString();
  const r = await db.prepare(
    `UPDATE campaign_participations SET status='submitted', submitted_at=?3, proof_text=?4, proof_file_id=?5, review_due_at=?6
     WHERE id=?1 AND user_id=?2 AND status='started' AND token_hash=?7 AND started_at <= ?8 AND started_at >= ?9`,
  ).bind(a.participationId, a.userId, now.toISOString(), text, fileId, due, tokenHash,
    new Date(now.getTime() - p.min_seconds * 1000).toISOString(), new Date(now.getTime() - a.s.participation_window_minutes * 60_000).toISOString()).run();
  if (!r.meta.changes) return { ok: false, status: 409, code: 'expired', message: 'This task could not be submitted. It may have expired.' };
  return { ok: true, reward: p.reward_per_completion, campaignId: p.campaign_id, pending: true, dueAt: due };
}
