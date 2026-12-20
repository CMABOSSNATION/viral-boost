import { grantReward, rewardPreview } from '../lib/rewards';

export type QType = 'single' | 'multi' | 'scale' | 'text' | 'attention';
export interface Question { id: string; type: QType; text: string; required: boolean; options?: string[]; correct?: number }
const iso = () => new Date().toISOString();
export const ruleFor = (kind: string) => (kind === 'market_research' ? 'market_research' : 'survey');

/** Questions as users see them: answer keys (attention checks) are NEVER sent. */
export const publicQuestions = (qs: Question[]) => qs.map(({ correct, ...q }) => { void correct; return q; });

export type Clean = Record<string, number | number[] | string>;
export function validateAnswers(qs: Question[], answers: unknown): { ok: true; clean: Clean } | { ok: false; error: string } {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, error: 'Invalid answers' };
  const a = answers as Record<string, unknown>; const clean: Clean = {}; const known = new Set(qs.map((q) => q.id));
  for (const k of Object.keys(a)) if (!known.has(k)) return { ok: false, error: 'Unexpected answer' };
  for (const [i, q] of qs.entries()) {
    const v = a[q.id]; const n = q.options?.length ?? 0; const label = `question ${i + 1}`;
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty) { if (q.required) return { ok: false, error: `Please answer ${label}` }; continue; }
    if (q.type === 'single' || q.type === 'attention') {
      if (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= n) return { ok: false, error: `Invalid answer for ${label}` };
      clean[q.id] = v as number;
    } else if (q.type === 'multi') {
      if (!Array.isArray(v) || !v.every((x) => Number.isInteger(x) && x >= 0 && x < n) || new Set(v).size !== v.length) return { ok: false, error: `Invalid answer for ${label}` };
      clean[q.id] = [...(v as number[])].sort((x, y) => x - y);
    } else if (q.type === 'scale') {
      if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 5) return { ok: false, error: `Invalid answer for ${label}` };
      clean[q.id] = v as number;
    } else {
      if (typeof v !== 'string') return { ok: false, error: `Invalid answer for ${label}` };
      const t = v.trim().slice(0, 500);
      if (q.required && t.length < 2) return { ok: false, error: `Please answer ${label}` };
      clean[q.id] = t;
    }
  }
  return { ok: true, clean };
}

/** Quality gates. An attention-check miss is a rejection. Straight-lining only raises a flag for human review. */
export function qualityCheck(qs: Question[], clean: Clean): { rejected: boolean; reason?: string; straightLining: boolean } {
  for (const q of qs) if (q.type === 'attention' && q.correct !== undefined && clean[q.id] !== q.correct) return { rejected: true, reason: 'attention_check', straightLining: false };
  const scales = qs.filter((q) => q.type === 'scale').map((q) => clean[q.id]).filter((x) => x !== undefined);
  return { rejected: false, straightLining: scales.length >= 4 && new Set(scales).size === 1 };
}

export type StartResult = { ok: true; responseId: string; startedAt: string } | { ok: false; status: number; code: string; message: string };
export async function startSurvey(db: D1Database, surveyId: string, userId: string): Promise<StartResult> {
  const sv = await db.prepare(`SELECT id, kind, status, ends_at FROM surveys WHERE id=?`).bind(surveyId).first<any>();
  if (!sv) return { ok: false, status: 404, code: 'not_found', message: 'Survey not found' };
  const prior = await db.prepare(`SELECT id, status, started_at FROM survey_responses WHERE survey_id=? AND user_id=?`).bind(surveyId, userId).first<any>();
  if (prior) return prior.status === 'started' ? { ok: true, responseId: prior.id, startedAt: prior.started_at } : { ok: false, status: 409, code: 'already', message: 'You have already taken part in this survey' };
  const pv = await rewardPreview(db, userId, ruleFor(sv.kind));
  if (!pv.available) return { ok: false, status: 429, code: pv.reason ?? 'unavailable', message: pv.reason === 'daily_cap' ? 'Daily reward limit reached. Come back tomorrow.' : 'Rewards for this type of task are paused' };

  const id = crypto.randomUUID(), now = iso();
  await db.prepare(
    `INSERT INTO survey_responses (id,survey_id,user_id,status,started_at)
     SELECT ?1, sv.id, ?3, 'started', ?4 FROM surveys sv
     WHERE sv.id=?2 AND sv.status='active' AND (sv.ends_at IS NULL OR sv.ends_at > ?4)
       AND (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=sv.id AND r.status IN ('started','accepted')) < sv.max_responses
       AND NOT EXISTS (SELECT 1 FROM survey_responses r WHERE r.survey_id=sv.id AND r.user_id=?3)`,
  ).bind(id, surveyId, userId, now).run();
  if (!(await db.prepare(`SELECT 1 FROM survey_responses WHERE id=?`).bind(id).first())) return { ok: false, status: 409, code: 'unavailable', message: 'This survey is closed or full' };
  return { ok: true, responseId: id, startedAt: now };
}

export type SubmitResult =
  | { ok: true; reward: number; rewardStatus: string }
  | { ok: false; status: number; code: string; message: string; secondsLeft?: number };

export async function submitSurvey(db: D1Database, a: { surveyId: string; userId: string; answers: unknown }): Promise<SubmitResult> {
  const row = await db.prepare(
    `SELECT r.id, r.status, r.started_at, r.reward_tx_id, s.title, s.kind, s.questions, s.min_seconds FROM survey_responses r JOIN surveys s ON s.id=r.survey_id WHERE r.survey_id=? AND r.user_id=?`,
  ).bind(a.surveyId, a.userId).first<any>();
  if (!row) return { ok: false, status: 404, code: 'not_started', message: 'Start the survey first' };
  const rule = ruleFor(row.kind);
  if (row.status === 'accepted') {                                   // idempotent retry of a payout that was interrupted
    const r = await settleReward(db, row, a, rule);
    return { ok: true, reward: r.coins, rewardStatus: r.status };
  }
  if (row.status !== 'started') return { ok: false, status: 409, code: 'closed', message: 'This survey response is closed' };

  const elapsed = (Date.now() - Date.parse(row.started_at)) / 1000;
  if (elapsed < row.min_seconds) return { ok: false, status: 425, code: 'too_early', message: 'Please take a little more time to read the questions', secondsLeft: Math.ceil(row.min_seconds - elapsed) };
  const qs: Question[] = JSON.parse(row.questions);
  const v = validateAnswers(qs, a.answers);
  if (!v.ok) return { ok: false, status: 400, code: 'invalid', message: v.error };

  const q = qualityCheck(qs, v.clean); const now = iso();
  if (q.rejected) {
    await db.prepare(`UPDATE survey_responses SET status='rejected', reject_reason=?, submitted_at=?, answers=? WHERE id=? AND status='started'`).bind(q.reason!, now, JSON.stringify(v.clean), row.id).run();
    return { ok: false, status: 422, code: 'rejected', message: 'Your answers did not pass our quality check, so no reward was added.' };
  }
  const claim = await db.prepare(`UPDATE survey_responses SET status='accepted', submitted_at=?, answers=? WHERE id=? AND status='started'`).bind(now, JSON.stringify(v.clean), row.id).run();
  if (!claim.meta.changes) return { ok: false, status: 409, code: 'closed', message: 'This survey response is closed' };
  if (q.straightLining) await db.prepare(`INSERT INTO fraud_flags (id,user_id,kind,severity,detail,created_at) VALUES (?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), a.userId, 'survey_straightlining', 'low', JSON.stringify({ surveyId: a.surveyId }), now).run();
  const r = await settleReward(db, row, a, rule);
  return { ok: true, reward: r.coins, rewardStatus: r.status };
}

async function settleReward(db: D1Database, row: any, a: { surveyId: string; userId: string }, rule: string) {
  const uniqueId = `${a.surveyId}-${a.userId}`;
  const g = await grantReward(db, { userId: a.userId, ruleKey: rule, uniqueId, description: `${row.kind === 'market_research' ? 'Research task' : 'Survey'}: ${row.title}` });
  if (g === 'granted' || g === 'duplicate') {
    await db.prepare(`UPDATE survey_responses SET reward_tx_id=(SELECT id FROM coin_transactions WHERE reference=?) WHERE id=? AND reward_tx_id IS NULL`).bind(`reward:${rule}:${uniqueId}`, row.id).run();
  }
  const coins = (await db.prepare(`SELECT coins FROM reward_rules WHERE key=?`).bind(rule).first<{ coins: number }>())?.coins ?? 0;
  return { coins, status: g };
}

/** Cron: free slots held by abandoned attempts, and finish payouts that were interrupted. */
export async function surveyMaintenance(db: D1Database): Promise<{ released: number; paid: number }> {
  const cutoff = new Date(Date.now() - 60 * 60_000).toISOString();
  const rel = await db.prepare(`UPDATE survey_responses SET status='rejected', reject_reason='abandoned', submitted_at=? WHERE status='started' AND started_at < ?`).bind(iso(), cutoff).run();
  const { results } = await db.prepare(
    `SELECT r.id, r.survey_id, r.user_id, s.title, s.kind FROM survey_responses r JOIN surveys s ON s.id=r.survey_id WHERE r.status='accepted' AND r.reward_tx_id IS NULL LIMIT 25`).all<any>();
  let paid = 0;
  for (const r of results) { const s = await settleReward(db, r, { surveyId: r.survey_id, userId: r.user_id }, ruleFor(r.kind)); if (s.status === 'granted' || s.status === 'duplicate') paid++; }
  return { released: rel.meta.changes, paid };
}

/** Admin: per-question aggregates over ACCEPTED responses only. No personal data. */
export async function aggregate(db: D1Database, surveyId: string) {
  const sv = await db.prepare(`SELECT title, kind, questions FROM surveys WHERE id=?`).bind(surveyId).first<any>();
  if (!sv) return null;
  const qs: Question[] = JSON.parse(sv.questions);
  const { results } = await db.prepare(`SELECT answers FROM survey_responses WHERE survey_id=? AND status='accepted'`).bind(surveyId).all<{ answers: string }>();
  const rows = results.map((r) => JSON.parse(r.answers) as Clean);
  return { title: sv.title, kind: sv.kind, responses: rows.length, questions: qs.map((q) => {
    const vals = rows.map((r) => r[q.id]).filter((x) => x !== undefined);
    if (q.type === 'text') return { id: q.id, text: q.text, type: q.type, answered: vals.length, samples: (vals as string[]).slice(-20) };
    if (q.type === 'scale') { const nums = vals as number[]; const dist = [1, 2, 3, 4, 5].map((s) => nums.filter((x) => x === s).length); return { id: q.id, text: q.text, type: q.type, answered: nums.length, average: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null, distribution: dist }; }
    const counts = (q.options ?? []).map(() => 0);
    for (const v of vals) for (const i of Array.isArray(v) ? (v as number[]) : [v as number]) counts[i]++;
    return { id: q.id, text: q.text, type: q.type, answered: vals.length, options: (q.options ?? []).map((label, i) => ({ label, count: counts[i] })) };
  }) };
}
