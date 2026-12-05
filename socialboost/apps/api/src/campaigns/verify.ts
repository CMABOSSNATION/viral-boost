import type { Env } from '../env';
import { isEnabled, youtubeAccess } from '../social/service';
import { ACTIONS, type ActionType } from './config';

/** Row fields the check needs (from the participation + campaign join). */
export type CheckRow = { action_type: string; platform: string; destination_url: string; target_handle: string | null };

const YT_VERIFIED: ActionType[] = ['like', 'subscribe', 'comment'];
const API = 'https://www.googleapis.com/youtube/v3/';

async function yt(path: string, token: string): Promise<any> {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error('youtube ' + r.status);
  return r.json();
}

function videoId(url: string): string | null {
  try {
    const u = new URL(url); const v = u.searchParams.get('v');
    if (v) return v;
    if (u.hostname === 'youtu.be') return u.pathname.slice(1) || null;
    return u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ?? null;
  } catch { return null; }
}

async function channelIdFor(handle: string, token: string): Promise<string | null> {
  const h = handle.replace(/^@/, '');
  if (/^UC[\w-]{22}$/.test(h)) return h;
  const j = await yt('channels?part=id&forHandle=' + encodeURIComponent('@' + h), token);
  return j.items?.[0]?.id ?? null;
}

/**
 * Proof check run before a like/follow/subscribe/comment/share is accepted. Returns an error message for the member, or null when OK.
 *  - YouTube like / subscribe / comment: asked of Google itself using the member's connected account (real verification).
 *  - Everything else: a screenshot is required (only enforced once file storage is switched on) and the same image cannot be reused.
 */
export async function checkProof(env: Env, userId: string, p: CheckRow, proof: { fileId?: string | null }): Promise<string | null> {
  const act = p.action_type as ActionType;
  if (!ACTIONS[act] || act === 'view') return null;

  if (p.platform === 'youtube' && YT_VERIFIED.includes(act) && (await isEnabled(env, 'youtube'))) {
    const acc = await youtubeAccess(env, userId);
    if (!acc) return 'Connect your YouTube account first (Home, then Social accounts) so we can check this task automatically.';
    try {
      if (act === 'like') {
        const id = videoId(p.destination_url); if (!id) return 'This video link cannot be checked.';
        const j = await yt('videos/getRating?id=' + encodeURIComponent(id), acc.token);
        return j.items?.[0]?.rating === 'like' ? null : 'We could not see your like on this video. Like it with the Google account you connected, then try again.';
      }
      if (act === 'subscribe') {
        const ch = p.target_handle ? await channelIdFor(p.target_handle, acc.token) : null; if (!ch) return 'This channel link cannot be checked.';
        const j = await yt('subscriptions?part=id&mine=true&forChannelId=' + encodeURIComponent(ch), acc.token);
        return (j.items?.length ?? 0) > 0 ? null : 'We could not see your subscription to this channel. Subscribe with the Google account you connected, then try again.';
      }
      const id = videoId(p.destination_url); if (!id) return 'This video link cannot be checked.';
      const j = await yt('commentThreads?part=snippet&order=time&maxResults=100&videoId=' + encodeURIComponent(id), acc.token);
      const found = (j.items ?? []).some((t: any) => t.snippet?.topLevelComment?.snippet?.authorChannelId?.value === acc.channelId);
      return found ? null : 'We could not find your comment yet. Wait a few seconds and try again, using the Google account you connected.';
    } catch { return 'YouTube could not be checked just now. Please try again in a minute.'; }
  }

  if (env.FILES) {
    if (!proof.fileId) return 'Upload a screenshot that shows you completed the task.';
    const f = await env.DB.prepare(`SELECT sha256 FROM uploaded_files WHERE id=? AND owner_id=?`).bind(proof.fileId, userId).first<{ sha256: string | null }>();
    if (!f) return 'Screenshot not found. Please upload it again.';
    if (f.sha256) {
      const dup = await env.DB.prepare(
        `SELECT 1 FROM campaign_participations p JOIN uploaded_files u ON u.id=p.proof_file_id WHERE u.sha256=? AND p.status IN ('submitted','verified') LIMIT 1`,
      ).bind(f.sha256).first();
      if (dup) return 'That screenshot was already used for another task. Take a new one.';
    }
  }
  return null;
}
