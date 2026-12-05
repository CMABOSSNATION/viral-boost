import type { Env } from '../env';

/**
 * One adapter per platform. Endpoints, parameters and response shapes below were checked against each platform's
 * official developer docs (YouTube Data API / Google OAuth, X API OAuth 2.0 PKCE, Facebook Login manual flow,
 * Instagram API with Instagram Login, TikTok Login Kit v2). Everything is read-only: no posting, no messaging,
 * no automation, no scraping. Platforms may require app review before real users can connect.
 */
export type Platform = 'youtube' | 'x' | 'facebook' | 'instagram' | 'tiktok';
export interface Tokens { accessToken: string; refreshToken?: string; expiresInSec?: number; scopes?: string }
export interface Profile { providerAccountId: string; handle: string | null; displayName: string | null; stats: Record<string, number> }
export interface ContentItem { id: string; title: string; url: string; publishedAt: string | null }
export interface AuthUrlArgs { state: string; redirectUri: string; challenge?: string }

export class SocialError extends Error {
  constructor(public status: number, message: string, public kind: 'auth' | 'provider' | 'config' | 'user' = 'provider') { super(message); }
}
export interface SocialProvider {
  id: Platform; label: string; usesPkce: boolean;
  limitations: string; manualWorkflow: string;
  configured(env: Env): boolean;
  authUrl(env: Env, a: AuthUrlArgs): string;
  exchange(env: Env, a: { code: string; redirectUri: string; verifier?: string }): Promise<Tokens>;
  profile(env: Env, accessToken: string): Promise<Profile>;
  refresh?(env: Env, refreshToken: string): Promise<Tokens>;
  revoke?(env: Env, token: string): Promise<void>;
  content?(env: Env, accessToken: string): Promise<ContentItem[]>;
}

// Error messages never include provider response bodies (they can echo tokens or codes).
async function http(url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new SocialError(res.status, `Provider returned HTTP ${res.status}`, res.status === 400 || res.status === 401 || res.status === 403 ? 'auth' : 'provider');
  return res.json().catch(() => ({}));
}
const form = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined) as [string, string][]);
const qs = (o: Record<string, string | undefined>) => form(o).toString();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const ver = (env: Env) => env.META_GRAPH_VERSION || 'v25.0';

// ───────────────────────── YouTube (Google OAuth 2.0, web server flow) ─────────────────────────
const youtube: SocialProvider = {
  id: 'youtube', label: 'YouTube', usesPkce: false,
  limitations: 'Read-only access to your channel and public video list. Subscriber counts may be hidden by the channel owner.',
  manualWorkflow: 'Paste the link of the video you want to promote when creating a campaign.',
  configured: (e) => !!(e.YOUTUBE_CLIENT_ID && e.YOUTUBE_CLIENT_SECRET),
  authUrl: (e, a) => 'https://accounts.google.com/o/oauth2/v2/auth?' + qs({
    client_id: e.YOUTUBE_CLIENT_ID, redirect_uri: a.redirectUri, response_type: 'code', scope: 'https://www.googleapis.com/auth/youtube.readonly',
    access_type: 'offline', include_granted_scopes: 'true', prompt: 'consent', state: a.state }),
  async exchange(e, a) {
    const j = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ code: a.code, client_id: e.YOUTUBE_CLIENT_ID, client_secret: e.YOUTUBE_CLIENT_SECRET, redirect_uri: a.redirectUri, grant_type: 'authorization_code' }) });
    return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresInSec: num(j.expires_in), scopes: j.scope };
  },
  async refresh(e, rt) {
    const j = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_id: e.YOUTUBE_CLIENT_ID, client_secret: e.YOUTUBE_CLIENT_SECRET, refresh_token: rt, grant_type: 'refresh_token' }) });
    return { accessToken: j.access_token, refreshToken: rt, expiresInSec: num(j.expires_in) };   // Google does not rotate the refresh token
  },
  async profile(_e, at) {
    const j = await http('https://www.googleapis.com/youtube/v3/channels?' + qs({ part: 'snippet,statistics', mine: 'true' }), { headers: { Authorization: `Bearer ${at}` } });
    const c = j.items?.[0];
    if (!c) throw new SocialError(404, 'No YouTube channel found on this Google account', 'user');
    const s = c.statistics ?? {};
    return { providerAccountId: c.id, handle: c.snippet?.customUrl ?? null, displayName: c.snippet?.title ?? null,
      stats: { ...(s.hiddenSubscriberCount ? {} : { subscribers: num(s.subscriberCount) }), views: num(s.viewCount), videos: num(s.videoCount) } };
  },
  async revoke(_e, token) { await fetch('https://oauth2.googleapis.com/revoke?' + qs({ token }), { method: 'POST', signal: AbortSignal.timeout(8000) }); },
  async content(_e, at) {
    const h = { headers: { Authorization: `Bearer ${at}` } };
    const ch = await http('https://www.googleapis.com/youtube/v3/channels?' + qs({ part: 'contentDetails', mine: 'true' }), h);
    const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) return [];
    const pl = await http('https://www.googleapis.com/youtube/v3/playlistItems?' + qs({ part: 'snippet', playlistId: uploads, maxResults: '12' }), h);
    return (pl.items ?? []).map((i: any) => ({ id: i.snippet.resourceId.videoId, title: i.snippet.title, url: `https://www.youtube.com/watch?v=${i.snippet.resourceId.videoId}`, publishedAt: i.snippet.publishedAt ?? null }));
  },
};

// ───────────────────────── X (OAuth 2.0 Authorization Code + PKCE) ─────────────────────────
const xBasic = (e: Env) => 'Basic ' + btoa(`${e.X_CLIENT_ID}:${e.X_CLIENT_SECRET}`);
const x: SocialProvider = {
  id: 'x', label: 'X', usesPkce: true,
  limitations: 'Read-only profile and public counts. X API access depends on your X developer plan and may be limited or paid.',
  manualWorkflow: 'Paste the link of the post you want to promote when creating a campaign.',
  configured: (e) => !!(e.X_CLIENT_ID && e.X_CLIENT_SECRET),
  authUrl: (e, a) => 'https://x.com/i/oauth2/authorize?' + qs({ response_type: 'code', client_id: e.X_CLIENT_ID, redirect_uri: a.redirectUri,
    scope: 'tweet.read users.read offline.access', state: a.state, code_challenge: a.challenge, code_challenge_method: 'S256' }),
  async exchange(e, a) {
    const j = await http('https://api.x.com/2/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: xBasic(e) },
      body: form({ code: a.code, grant_type: 'authorization_code', redirect_uri: a.redirectUri, code_verifier: a.verifier }) });
    return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresInSec: num(j.expires_in), scopes: j.scope };
  },
  async refresh(e, rt) {
    const j = await http('https://api.x.com/2/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: xBasic(e) },
      body: form({ refresh_token: rt, grant_type: 'refresh_token' }) });
    return { accessToken: j.access_token, refreshToken: j.refresh_token ?? rt, expiresInSec: num(j.expires_in) };
  },
  async profile(_e, at) {
    const j = await http('https://api.x.com/2/users/me?' + qs({ 'user.fields': 'public_metrics,username,name' }), { headers: { Authorization: `Bearer ${at}` } });
    const d = j.data; if (!d?.id) throw new SocialError(404, 'No X profile returned', 'user');
    const m = d.public_metrics ?? {};
    return { providerAccountId: d.id, handle: d.username ? '@' + d.username : null, displayName: d.name ?? null,
      stats: { followers: num(m.followers_count), following: num(m.following_count), posts: num(m.tweet_count) } };
  },
  async revoke(e, token) {
    await fetch('https://api.x.com/2/oauth2/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: xBasic(e) }, body: form({ token }), signal: AbortSignal.timeout(8000) });
  },
};

// ───────────────────────── Facebook (Facebook Login, manual flow) ─────────────────────────
const facebook: SocialProvider = {
  id: 'facebook', label: 'Facebook', usesPkce: false,
  limitations: 'Basic profile only (name and ID). Page insights need Meta App Review for extra permissions.',
  manualWorkflow: 'Paste the link of the Facebook post or page you want to promote when creating a campaign.',
  configured: (e) => !!(e.FACEBOOK_APP_ID && e.FACEBOOK_APP_SECRET),
  authUrl: (e, a) => `https://www.facebook.com/${ver(e)}/dialog/oauth?` + qs({ client_id: e.FACEBOOK_APP_ID, redirect_uri: a.redirectUri, state: a.state, response_type: 'code', scope: 'public_profile' }),
  async exchange(e, a) {
    const j = await http(`https://graph.facebook.com/${ver(e)}/oauth/access_token?` + qs({ client_id: e.FACEBOOK_APP_ID, redirect_uri: a.redirectUri, client_secret: e.FACEBOOK_APP_SECRET, code: a.code }));
    return { accessToken: j.access_token, expiresInSec: j.expires_in ? num(j.expires_in) : undefined };
  },
  async profile(e, at) {
    const j = await http(`https://graph.facebook.com/${ver(e)}/me?` + qs({ fields: 'id,name', access_token: at }));
    if (!j.id) throw new SocialError(404, 'No Facebook profile returned', 'user');
    return { providerAccountId: String(j.id), handle: null, displayName: j.name ?? null, stats: {} };
  },
};

// ───────────────────────── Instagram (Instagram API with Instagram Login) ─────────────────────────
const instagram: SocialProvider = {
  id: 'instagram', label: 'Instagram', usesPkce: false,
  limitations: 'Works for Instagram professional (Business or Creator) accounts only. Needs Meta App Review for use by the public.',
  manualWorkflow: 'Paste the link of the Instagram post you want to promote when creating a campaign.',
  configured: (e) => !!(e.INSTAGRAM_APP_ID && e.INSTAGRAM_APP_SECRET),
  authUrl: (e, a) => 'https://www.instagram.com/oauth/authorize?' + qs({ client_id: e.INSTAGRAM_APP_ID, redirect_uri: a.redirectUri, response_type: 'code', scope: 'instagram_business_basic', state: a.state }),
  async exchange(e, a) {
    const fd = new FormData();
    fd.append('client_id', e.INSTAGRAM_APP_ID!); fd.append('client_secret', e.INSTAGRAM_APP_SECRET!); fd.append('grant_type', 'authorization_code');
    fd.append('redirect_uri', a.redirectUri); fd.append('code', a.code);
    const short = await http('https://api.instagram.com/oauth/access_token', { method: 'POST', body: fd });
    const t = short.data?.[0] ?? short;                       // docs show {data:[{access_token,user_id,permissions}]}
    if (!t.access_token) throw new SocialError(400, 'No access token returned', 'auth');
    const long = await http('https://graph.instagram.com/access_token?' + qs({ grant_type: 'ig_exchange_token', client_secret: e.INSTAGRAM_APP_SECRET, access_token: t.access_token }));
    return { accessToken: long.access_token ?? t.access_token, expiresInSec: num(long.expires_in) || undefined, scopes: t.permissions };
  },
  async refresh(_e, token) {           // long-lived tokens refresh for another 60 days (must be >= 24h old)
    const j = await http('https://graph.instagram.com/refresh_access_token?' + qs({ grant_type: 'ig_refresh_token', access_token: token }));
    return { accessToken: j.access_token, expiresInSec: num(j.expires_in) };
  },
  async profile(e, at) {
    const j = await http(`https://graph.instagram.com/${ver(e)}/me?` + qs({ fields: 'user_id,username,name,account_type,followers_count,media_count', access_token: at }));
    const d = j.data?.[0] ?? j;
    const id = d.user_id ?? d.id; if (!id) throw new SocialError(404, 'No Instagram profile returned', 'user');
    return { providerAccountId: String(id), handle: d.username ? '@' + d.username : null, displayName: d.name ?? null, stats: { followers: num(d.followers_count), posts: num(d.media_count) } };
  },
};

// ───────────────────────── TikTok (Login Kit v2, web) ─────────────────────────
const tiktokScopes = (e: Env) => e.TIKTOK_SCOPES || 'user.info.basic';
const tiktok: SocialProvider = {
  id: 'tiktok', label: 'TikTok', usesPkce: false,   // PKCE applies to desktop/mobile, not web (TikTok docs)
  limitations: 'Read-only display name. Follower and video counts need the user.info.stats scope, which TikTok must approve for your app.',
  manualWorkflow: 'Paste the link of the TikTok video you want to promote when creating a campaign.',
  configured: (e) => !!(e.TIKTOK_CLIENT_KEY && e.TIKTOK_CLIENT_SECRET),
  authUrl: (e, a) => 'https://www.tiktok.com/v2/auth/authorize/?' + qs({ client_key: e.TIKTOK_CLIENT_KEY, scope: tiktokScopes(e), response_type: 'code', redirect_uri: a.redirectUri, state: a.state }),
  async exchange(e, a) {
    const j = await http('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: form({ client_key: e.TIKTOK_CLIENT_KEY, client_secret: e.TIKTOK_CLIENT_SECRET, code: a.code, grant_type: 'authorization_code', redirect_uri: a.redirectUri }) });
    if (!j.access_token) throw new SocialError(400, 'No access token returned', 'auth');
    return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresInSec: num(j.expires_in), scopes: j.scope };
  },
  async refresh(e, rt) {     // refresh tokens ROTATE: the new one replaces the old immediately
    const j = await http('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: form({ client_key: e.TIKTOK_CLIENT_KEY, client_secret: e.TIKTOK_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: rt }) });
    return { accessToken: j.access_token, refreshToken: j.refresh_token ?? rt, expiresInSec: num(j.expires_in) };
  },
  async profile(e, at) {
    const wantStats = tiktokScopes(e).includes('user.info.stats');
    const fields = ['open_id', 'display_name', ...(wantStats ? ['follower_count', 'likes_count', 'video_count'] : [])].join(',');
    const j = await http('https://open.tiktokapis.com/v2/user/info/?' + qs({ fields }), { headers: { Authorization: `Bearer ${at}` } });
    const u = j.data?.user; if (!u?.open_id) throw new SocialError(404, 'No TikTok profile returned', 'user');
    const stats: Record<string, number> = wantStats ? { followers: num(u.follower_count), likes: num(u.likes_count), videos: num(u.video_count) } : {};
    return { providerAccountId: u.open_id, handle: null, displayName: u.display_name ?? null, stats };
  },
  async revoke(e, token) {
    await fetch('https://open.tiktokapis.com/v2/oauth/revoke/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_key: e.TIKTOK_CLIENT_KEY, client_secret: e.TIKTOK_CLIENT_SECRET, token }), signal: AbortSignal.timeout(8000) });
  },
};

export const PROVIDERS: Record<Platform, SocialProvider> = { youtube, x, facebook, instagram, tiktok };
export const PLATFORM_IDS = Object.keys(PROVIDERS) as Platform[];
