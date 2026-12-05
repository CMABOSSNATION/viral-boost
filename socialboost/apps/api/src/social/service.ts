import type { Env } from '../env';
import { randomToken, sha256Hex } from '../lib/crypto';
import { getSetting } from '../lib/settings';
import { PROVIDERS, SocialError, type Platform, type ContentItem } from './providers';
import { challengeS256, decryptToken, encryptToken, newVerifier } from './tokens';

const iso = (t = Date.now()) => new Date(t).toISOString();
const MAX_PER_PLATFORM = 3;
export const redirectUri = (env: Env, p: Platform) => `${env.APP_URL}/api/social/${p}/callback`;   // register this exact URL with the platform

/** A platform is usable only when ALL are true: credentials set, encryption key set, and an admin switched it on. */
export async function isEnabled(env: Env, p: Platform): Promise<boolean> {
  const prov = PROVIDERS[p];
  if (!prov || !prov.configured(env) || !env.SOCIAL_TOKEN_KEY) return false;
  return (await getSetting<string[]>(env.DB, 'social_enabled_platforms', [])).includes(p);
}

export async function platformStatus(env: Env, userId: string) {
  const { results } = await env.DB.prepare(`SELECT platform, COUNT(*) n FROM social_accounts WHERE user_id=? GROUP BY platform`).bind(userId).all<{ platform: string; n: number }>();
  const counts = Object.fromEntries(results.map((r) => [r.platform, r.n]));
  const out = [];
  for (const prov of Object.values(PROVIDERS)) {
    out.push({ id: prov.id, label: prov.label, available: await isEnabled(env, prov.id), connected: counts[prov.id] ?? 0, limitations: prov.limitations, manualWorkflow: prov.manualWorkflow });
  }
  return out;
}

/** Step 1: create a single-use, 10-minute, user-bound state (and PKCE verifier where required) and return the provider URL. */
export async function startConnect(env: Env, userId: string, platform: Platform): Promise<string> {
  const prov = PROVIDERS[platform];
  if (!prov) throw new SocialError(404, 'Unknown platform', 'user');
  if (!(await isEnabled(env, platform))) throw new SocialError(503, `${prov?.label ?? 'This platform'} connections are not active yet. Use the manual link option.`, 'config');
  const n = await env.DB.prepare(`SELECT COUNT(*) n FROM social_accounts WHERE user_id=? AND platform=?`).bind(userId, platform).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PER_PLATFORM) throw new SocialError(409, `You can connect up to ${MAX_PER_PLATFORM} ${prov.label} accounts`, 'user');

  const state = randomToken(32);
  const verifier = prov.usesPkce ? newVerifier() : null;
  await env.DB.prepare(`INSERT INTO oauth_states (state_hash,user_id,platform,code_verifier,expires_at,created_at) VALUES (?,?,?,?,?,?)`)
    .bind(await sha256Hex(state), userId, platform, verifier, iso(Date.now() + 10 * 60_000), iso()).run();
  return prov.authUrl(env, { state, redirectUri: redirectUri(env, platform), challenge: verifier ? await challengeS256(verifier) : undefined });
}

const STATS = (values: Record<string, number>) => JSON.stringify({ values, dataQuality: 'provider_reported' });

/** Step 2: provider redirects back. The state must be unused, unexpired, and issued to THIS user for THIS platform. */
export async function completeConnect(env: Env, a: { userId: string; platform: Platform; code: string; state: string }): Promise<{ accountId: string }> {
  const prov = PROVIDERS[a.platform];
  if (!prov) throw new SocialError(404, 'Unknown platform', 'user');
  const hash = await sha256Hex(a.state);
  const claim = await env.DB.prepare(`UPDATE oauth_states SET used_at=? WHERE state_hash=? AND user_id=? AND platform=? AND used_at IS NULL AND expires_at > ?`)
    .bind(iso(), hash, a.userId, a.platform, iso()).run();
  if (!claim.meta.changes) throw new SocialError(400, 'This connection link expired or was already used. Please try again.', 'user');
  const st = await env.DB.prepare(`SELECT code_verifier FROM oauth_states WHERE state_hash=?`).bind(hash).first<{ code_verifier: string | null }>();

  const tokens = await prov.exchange(env, { code: a.code, redirectUri: redirectUri(env, a.platform), verifier: st?.code_verifier ?? undefined });
  const profile = await prov.profile(env, tokens.accessToken);

  const existing = await env.DB.prepare(`SELECT id, user_id FROM social_accounts WHERE platform=? AND provider_account_id=?`).bind(a.platform, profile.providerAccountId).first<{ id: string; user_id: string }>();
  if (existing && existing.user_id !== a.userId) throw new SocialError(409, 'This account is already connected to another VIRAL BOOST user', 'user');

  const id = existing?.id ?? crypto.randomUUID(); const now = iso();
  const accessEnc = await encryptToken(env.SOCIAL_TOKEN_KEY, tokens.accessToken);
  const refreshEnc = tokens.refreshToken ? await encryptToken(env.SOCIAL_TOKEN_KEY, tokens.refreshToken) : null;
  const expires = tokens.expiresInSec ? iso(Date.now() + tokens.expiresInSec * 1000) : null;
  await env.DB.prepare(
    `INSERT INTO social_accounts (id,user_id,platform,provider_account_id,handle,display_name,access_token_enc,refresh_token_enc,token_expires_at,scopes,status,stats,stats_fetched_at,last_error,connected_at)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'connected',?11,?12,NULL,?12)
     ON CONFLICT(platform, provider_account_id) DO UPDATE SET handle=?5, display_name=?6, access_token_enc=?7, refresh_token_enc=COALESCE(?8, refresh_token_enc), token_expires_at=?9,
       scopes=?10, status='connected', stats=?11, stats_fetched_at=?12, last_error=NULL WHERE social_accounts.user_id = ?2`,
  ).bind(id, a.userId, a.platform, profile.providerAccountId, profile.handle, profile.displayName, accessEnc, refreshEnc, expires, tokens.scopes ?? null, STATS(profile.stats), now).run();
  return { accountId: id };
}

async function loadOwned(env: Env, userId: string, accountId: string) {
  return env.DB.prepare(`SELECT * FROM social_accounts WHERE id=? AND user_id=?`).bind(accountId, userId).first<any>();
}

/** Returns a usable access token, refreshing first when it is about to expire. Marks the account 'expired' if the provider rejects us. */
async function freshToken(env: Env, row: any): Promise<string> {
  const prov = PROVIDERS[row.platform as Platform];
  let access = await decryptToken(env.SOCIAL_TOKEN_KEY, row.access_token_enc);
  const soon = row.token_expires_at && Date.parse(row.token_expires_at) - Date.now() < 5 * 60_000;
  if (soon && prov.refresh) {
    const rt = row.refresh_token_enc ? await decryptToken(env.SOCIAL_TOKEN_KEY, row.refresh_token_enc) : access;   // Instagram refreshes using the access token itself
    const t = await prov.refresh(env, rt);
    access = t.accessToken;
    await env.DB.prepare(`UPDATE social_accounts SET access_token_enc=?, refresh_token_enc=COALESCE(?, refresh_token_enc), token_expires_at=? WHERE id=?`)
      .bind(await encryptToken(env.SOCIAL_TOKEN_KEY, t.accessToken), t.refreshToken ? await encryptToken(env.SOCIAL_TOKEN_KEY, t.refreshToken) : null, t.expiresInSec ? iso(Date.now() + t.expiresInSec * 1000) : row.token_expires_at, row.id).run();
  }
  return access;
}

async function markFailure(env: Env, id: string, e: unknown) {
  const auth = e instanceof SocialError && e.kind === 'auth';
  await env.DB.prepare(`UPDATE social_accounts SET status=CASE WHEN ?2=1 THEN 'expired' ELSE status END, last_error=? WHERE id=?1`)
    .bind(id, auth ? 1 : 0, (e instanceof Error ? e.message : 'error').slice(0, 120)).run();
}

export async function refreshStats(env: Env, userId: string, accountId: string) {
  const row = await loadOwned(env, userId, accountId);
  if (!row) throw new SocialError(404, 'Account not found', 'user');
  try {
    const at = await freshToken(env, row);
    const profile = await PROVIDERS[row.platform as Platform].profile(env, at);
    await env.DB.prepare(`UPDATE social_accounts SET handle=?, display_name=?, stats=?, stats_fetched_at=?, status='connected', last_error=NULL WHERE id=?`)
      .bind(profile.handle, profile.displayName, STATS(profile.stats), iso(), accountId).run();
  } catch (e) { await markFailure(env, accountId, e); throw e; }
}

export async function listContent(env: Env, userId: string, accountId: string): Promise<ContentItem[]> {
  const row = await loadOwned(env, userId, accountId);
  if (!row) throw new SocialError(404, 'Account not found', 'user');
  const prov = PROVIDERS[row.platform as Platform];
  if (!prov.content) throw new SocialError(400, `${prov.label} does not support picking content. ${prov.manualWorkflow}`, 'user');
  try { return await prov.content(env, await freshToken(env, row)); } catch (e) { await markFailure(env, accountId, e); throw e; }
}

export async function disconnect(env: Env, userId: string, accountId: string): Promise<boolean> {
  const row = await loadOwned(env, userId, accountId);
  if (!row) return false;
  const prov = PROVIDERS[row.platform as Platform];
  if (prov.revoke) {                                          // best effort: never blocks removal
    try { await prov.revoke(env, await decryptToken(env.SOCIAL_TOKEN_KEY, row.refresh_token_enc ?? row.access_token_enc)); } catch { /* ignore */ }
  }
  await env.DB.prepare(`DELETE FROM social_accounts WHERE id=? AND user_id=?`).bind(accountId, userId).run();
  return true;
}

/** What the UI may see: never tokens. */
export async function listAccounts(env: Env, userId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id,platform,handle,display_name,status,stats,stats_fetched_at,last_error,connected_at FROM social_accounts WHERE user_id=? ORDER BY connected_at DESC`).bind(userId).all<any>();
  return results.map((r) => ({ id: r.id, platform: r.platform, handle: r.handle, displayName: r.display_name, status: r.status, lastError: r.last_error,
    stats: r.stats ? JSON.parse(r.stats) : null, statsFetchedAt: r.stats_fetched_at, connectedAt: r.connected_at }));
}

/** The member's connected YouTube account as a usable access token plus channel id, or null when none is linked or it stopped working. */
export async function youtubeAccess(env: Env, userId: string): Promise<{ token: string; channelId: string } | null> {
  const row = await env.DB.prepare(`SELECT * FROM social_accounts WHERE user_id=? AND platform='youtube' AND status='connected' ORDER BY connected_at DESC LIMIT 1`).bind(userId).first<any>();
  if (!row) return null;
  try { return { token: await freshToken(env, row), channelId: String(row.provider_account_id) }; }
  catch (e) { await markFailure(env, row.id, e); return null; }
}
