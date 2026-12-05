import { Hono } from 'hono';
import type { Env } from '../env';
import { requireAuth, requireVerified, type SessionUser } from '../middleware/auth';
import { rateLimit } from '../lib/ratelimit';
import { PLATFORM_IDS, SocialError, type Platform } from '../social/providers';
import { completeConnect, disconnect, listAccounts, listContent, platformStatus, refreshStats, startConnect } from '../social/service';

type Ctx = { Bindings: Env; Variables: { user: SessionUser | null } };
export const socialRoutes = new Hono<Ctx>();
const isPlatform = (s: string): s is Platform => (PLATFORM_IDS as string[]).includes(s);
const me = (c: any) => c.get('user') as SessionUser;
const fail = (c: any, e: unknown) => {
  if (e instanceof SocialError) return c.json({ error: e.kind === 'provider' ? 'The platform did not respond correctly. Try again later.' : e.message, code: e.kind }, (e.kind === 'auth' ? 400 : e.status) as 400);
  console.error('social error', e); return c.json({ error: 'Something went wrong' }, 500);
};

socialRoutes.get('/social/platforms', requireAuth, async (c) => c.json({ platforms: await platformStatus(c.env, me(c).id) }));
socialRoutes.get('/social/accounts', requireAuth, async (c) => c.json({ accounts: await listAccounts(c.env, me(c).id) }));

// Returns the provider URL; the browser navigates to it. Nothing is stored in the browser.
socialRoutes.post('/social/:platform/connect', requireAuth, requireVerified, async (c) => {
  const p = c.req.param('platform')!; if (!isPlatform(p)) return c.json({ error: 'Unknown platform' }, 404);
  if (!(await rateLimit(c.env.DB, `social:${me(c).id}`, 20, 3600))) return c.json({ error: 'Too many attempts. Try again later.' }, 429);
  try { return c.json({ url: await startConnect(c.env, me(c).id, p) }); } catch (e) { return fail(c, e); }
});

// Provider redirects the browser here. Requires the user's session AND a single-use state issued to them.
socialRoutes.get('/social/:platform/callback', async (c) => {
  const p = c.req.param('platform')!; const u = c.get('user');
  if (!isPlatform(p)) return c.redirect('/social?error=unknown_platform');
  if (!u) return c.redirect('/login');
  const q = c.req.query();
  if (q.error) return c.redirect(`/social?error=${q.error === 'access_denied' ? 'denied' : 'failed'}&platform=${p}`);
  if (!q.code || !q.state) return c.redirect(`/social?error=failed&platform=${p}`);
  try { await completeConnect(c.env, { userId: u.id, platform: p, code: q.code, state: q.state }); return c.redirect(`/social?connected=${p}`); }
  catch (e) { console.error('social callback', p, e instanceof Error ? e.message : e); return c.redirect(`/social?error=${e instanceof SocialError && e.status === 409 ? 'taken' : 'failed'}&platform=${p}`); }
});

socialRoutes.post('/social/accounts/:id/refresh', requireAuth, async (c) => {
  if (!(await rateLimit(c.env.DB, `socrefresh:${me(c).id}`, 30, 3600))) return c.json({ error: 'Too many refreshes. Try again later.' }, 429);
  try { await refreshStats(c.env, me(c).id, c.req.param('id')!); return c.json({ accounts: await listAccounts(c.env, me(c).id) }); } catch (e) { return fail(c, e); }
});
socialRoutes.get('/social/accounts/:id/content', requireAuth, async (c) => {
  try { return c.json({ content: await listContent(c.env, me(c).id, c.req.param('id')!) }); } catch (e) { return fail(c, e); }
});
socialRoutes.delete('/social/accounts/:id', requireAuth, async (c) =>
  (await disconnect(c.env, me(c).id, c.req.param('id')!)) ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404));
