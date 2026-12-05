import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth, requireVerified, requireAdmin, type SessionUser } from '../middleware/auth';
import { audit } from '../lib/audit';
import { csvResponse } from '../lib/csv';
import { rateLimit } from '../lib/ratelimit';
import { aggregate, publicQuestions, ruleFor, startSurvey, submitSurvey, type Question } from '../surveys/service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const surveyRoutes = new Hono<Ctx>();
const me = (c: any) => c.get('user') as SessionUser;
const iso = () => new Date().toISOString();

surveyRoutes.get('/surveys', requireAuth, async (c) => {
  const u = me(c).id; const now = iso();
  const { results } = await c.env.DB.prepare(
    `SELECT s.id,s.title,s.description,s.kind,s.questions,s.min_seconds,s.ends_at,
            (SELECT status FROM survey_responses r WHERE r.survey_id=s.id AND r.user_id=?1) AS my_status
     FROM surveys s WHERE s.status='active' AND (s.ends_at IS NULL OR s.ends_at > ?2)
       AND (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=s.id AND r.status IN ('started','accepted')) < s.max_responses
       AND NOT EXISTS (SELECT 1 FROM survey_responses r WHERE r.survey_id=s.id AND r.user_id=?1 AND r.status IN ('accepted','rejected'))
     ORDER BY s.created_at DESC LIMIT 50`).bind(u, now).all<any>();
  const { results: rules } = await c.env.DB.prepare(`SELECT key, coins, is_active FROM reward_rules WHERE key IN ('survey','market_research')`).all<any>();
  const coins = Object.fromEntries(rules.map((r) => [r.key, r.is_active ? r.coins : 0]));
  return c.json({ surveys: results.map((s) => ({ id: s.id, title: s.title, description: s.description, kind: s.kind, questionCount: JSON.parse(s.questions).length, minSeconds: s.min_seconds, reward: coins[ruleFor(s.kind)] ?? 0, inProgress: s.my_status === 'started' })) });
});

// Questions are only revealed after the user has started (so nobody can preview answers without an attempt).
surveyRoutes.get('/surveys/:id', requireAuth, async (c) => {
  const s = await c.env.DB.prepare(`SELECT id,title,description,kind,questions,min_seconds FROM surveys WHERE id=? AND status='active'`).bind(c.req.param('id')!).first<any>();
  if (!s) return c.json({ error: 'Not found' }, 404);
  const r = await c.env.DB.prepare(`SELECT status, started_at FROM survey_responses WHERE survey_id=? AND user_id=?`).bind(s.id, me(c).id).first<any>();
  const open = r?.status === 'started';
  return c.json({ survey: { id: s.id, title: s.title, description: s.description, kind: s.kind, minSeconds: s.min_seconds, status: r?.status ?? 'new', startedAt: open ? r.started_at : null,
    questions: open ? publicQuestions(JSON.parse(s.questions)) : null } });
});

surveyRoutes.post('/surveys/:id/start', requireAuth, requireVerified, async (c) => {
  if (!(await rateLimit(c.env.DB, `svstart:${me(c).id}`, 30, 3600))) return c.json({ error: 'Too many attempts. Try again later.' }, 429);
  const r = await startSurvey(c.env.DB, c.req.param('id')!, me(c).id);
  return r.ok ? c.json({ responseId: r.responseId, startedAt: r.startedAt }) : c.json({ error: r.message, code: r.code }, r.status as 400);
});

surveyRoutes.post('/surveys/:id/submit', requireAuth, requireVerified, async (c) => {
  const b = z.object({ answers: z.record(z.unknown()) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const r = await submitSurvey(c.env.DB, { surveyId: c.req.param('id')!, userId: me(c).id, answers: b.data.answers });
  return r.ok ? c.json({ ok: true, reward: r.reward, rewardStatus: r.rewardStatus }) : c.json({ error: r.message, code: r.code, secondsLeft: r.secondsLeft }, r.status as 400);
});

// ───────── admin ─────────
export const adminSurveyRoutes = new Hono<Ctx>();
adminSurveyRoutes.use('*', requireAuth, requireAdmin);

const question = z.object({
  id: z.string().regex(/^q\d{1,2}$/), type: z.enum(['single', 'multi', 'scale', 'text', 'attention']), text: z.string().trim().min(3).max(200), required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(8).optional(), correct: z.number().int().min(0).optional(),
}).superRefine((q, ctx) => {
  const needs = ['single', 'multi', 'attention'].includes(q.type);
  if (needs && !q.options) ctx.addIssue({ code: 'custom', message: `${q.id}: options required` });
  if (!needs && q.options) ctx.addIssue({ code: 'custom', message: `${q.id}: options not allowed` });
  if (q.type === 'attention' && (q.correct === undefined || !q.options || q.correct >= q.options.length)) ctx.addIssue({ code: 'custom', message: `${q.id}: attention check needs a valid correct option` });
  if (q.type !== 'attention' && q.correct !== undefined) ctx.addIssue({ code: 'custom', message: `${q.id}: correct only applies to attention checks` });
});
const createSchema = z.object({
  title: z.string().trim().min(4).max(100), description: z.string().trim().min(10).max(400), kind: z.enum(['survey', 'market_research']),
  questions: z.array(question).min(1).max(20).refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, 'Question ids must be unique'),
  maxResponses: z.number().int().min(1).max(100_000), minSeconds: z.number().int().min(0).max(600).optional(), endsAt: z.string().datetime().optional(),
});

adminSurveyRoutes.post('/surveys', async (c) => {
  const p = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? 'Invalid survey' }, 400);
  const d = p.data; const id = crypto.randomUUID(); const now = iso();
  const min = d.minSeconds ?? Math.max(10, d.questions.length * 4);      // reading-time floor used to refuse bot-speed answers
  await c.env.DB.prepare(`INSERT INTO surveys (id,title,description,kind,questions,status,max_responses,min_seconds,ends_at,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'draft',?,?,?,?,?,?)`)
    .bind(id, d.title, d.description, d.kind, JSON.stringify(d.questions as Question[]), d.maxResponses, min, d.endsAt ?? null, me(c).id, now, now).run();
  await audit(c.env.DB, me(c).id, 'survey.create', 'survey', id, { title: d.title });
  return c.json({ id }, 201);
});
adminSurveyRoutes.get('/surveys', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.id,s.title,s.kind,s.status,s.max_responses,s.min_seconds,s.created_at,
            (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=s.id AND r.status='accepted') accepted,
            (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=s.id AND r.status='rejected') rejected
     FROM surveys s ORDER BY s.created_at DESC LIMIT 100`).all();
  return c.json({ surveys: results });
});
adminSurveyRoutes.post('/surveys/:id/status', async (c) => {
  const b = z.object({ status: z.enum(['active', 'closed']) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid request' }, 400);
  const from = b.data.status === 'active' ? "('draft','closed')" : "('active','draft')";
  const r = await c.env.DB.prepare(`UPDATE surveys SET status=?, updated_at=? WHERE id=? AND status IN ${from}`).bind(b.data.status, iso(), c.req.param('id')!).run();
  if (!r.meta.changes) return c.json({ error: 'Cannot change status' }, 409);
  await audit(c.env.DB, me(c).id, `survey.${b.data.status}`, 'survey', c.req.param('id')!);
  return c.json({ ok: true });
});
adminSurveyRoutes.get('/surveys/:id/results', async (c) => {
  const r = await aggregate(c.env.DB, c.req.param('id')!);
  return r ? c.json(r) : c.json({ error: 'Not found' }, 404);
});
adminSurveyRoutes.get('/surveys/:id/export.csv', async (c) => {
  const sv = await c.env.DB.prepare(`SELECT title, questions FROM surveys WHERE id=?`).bind(c.req.param('id')!).first<any>();
  if (!sv) return c.json({ error: 'Not found' }, 404);
  const qs: Question[] = JSON.parse(sv.questions);
  const { results } = await c.env.DB.prepare(`SELECT id, submitted_at, answers FROM survey_responses WHERE survey_id=? AND status='accepted' ORDER BY submitted_at LIMIT 20000`).bind(c.req.param('id')!).all<any>();
  const rows = results.map((r) => { const a = JSON.parse(r.answers); const o: Record<string, unknown> = { response: r.id.slice(0, 8), submitted_at: r.submitted_at };
    for (const q of qs) { const v = a[q.id]; o[q.id] = Array.isArray(v) ? v.map((i: number) => q.options![i]).join('; ') : q.options && typeof v === 'number' ? q.options[v] : v; } return o; });
  await audit(c.env.DB, me(c).id, 'export.survey', 'survey', c.req.param('id')!);
  return csvResponse('survey-responses.csv', [{ key: 'response', label: 'Response' }, { key: 'submitted_at', label: 'Submitted' }, ...qs.map((q) => ({ key: q.id, label: q.text }))], rows);   // anonymised: no user identifiers
});
