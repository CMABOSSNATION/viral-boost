export const CAMPAIGN_DEFAULTS = {
  campaign_fee_percent: 20, campaign_reward_min: 1, campaign_reward_max: 5000, campaign_min_budget: 2000,   // UGX. reward_max caps what a custom task can pay
  // What a member earns per verified task, in UGX. Set by the admin (Admin > Settings); advertisers cannot change it.
  task_rate_view: 20, task_rate_like: 30, task_rate_follow: 50, task_rate_subscribe: 60, task_rate_comment: 80, task_rate_share: 80, task_rate_custom_min: 100,
  campaign_max_open_per_user: 10, participation_min_seconds: 15, participation_window_minutes: 30,
  daily_campaign_earn_cap: 5000, campaign_max_per_ip: 5, max_open_participations: 5,
  referral_min_completions: 1, referral_daily_cap: 20, report_autopause_threshold: 3,
  custom_review_hours: 24, /* custom tasks are reviewed by the poster; paid automatically after this many hours */
  review_hold_hours: 0, /* 0 = pay the moment a member submits (hours; e.g. 0.5 would hold 30 min) */ max_rejections_per_week: 3,
};
export type CampaignSettings = typeof CAMPAIGN_DEFAULTS;

export async function loadCampaignSettings(db: D1Database): Promise<CampaignSettings> {
  const { results } = await db.prepare(`SELECT key, value FROM platform_settings`).all<{ key: string; value: string }>();
  const out: any = { ...CAMPAIGN_DEFAULTS };
  for (const r of results) if (r.key in CAMPAIGN_DEFAULTS) { try { out[r.key] = JSON.parse(r.value); } catch { /* keep default */ } }
  return out;
}

/** What an advertiser pays per verified completion: the user's reward plus the platform fee (rounded up). */
/** The fixed pay (UGX) for one verified task of this type. For custom tasks this is only the minimum the poster may offer. */
export const rateFor = (s: CampaignSettings, a: ActionType): number => ({
  view: s.task_rate_view, like: s.task_rate_like, follow: s.task_rate_follow, subscribe: s.task_rate_subscribe,
  comment: s.task_rate_comment, share: s.task_rate_share, custom: s.task_rate_custom_min,
 } as Record<ActionType, number>)[a];

export const costFor = (reward: number, feePercent: number) => reward + Math.ceil((reward * feePercent) / 100);

export const PLATFORMS = ['tiktok', 'youtube', 'spotify', 'facebook', 'instagram', 'x', 'website', 'other'] as const;
export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

/**
 * What a member can be asked to do on a public link. `proof` is what the member must hand in when claiming:
 *   none = nothing (a timed visit), confirm = tick "I did it", handle = their own handle on that platform, text = the exact comment.
 * We cannot read other platforms without their permission, so every non-"view" action is checked by the advertiser (who can see
 * their own likes, followers and comments) with an auto-approve timer, and bad submissions cost the member their access.
 */
export const ACTION_TYPES = ['view', 'like', 'follow', 'subscribe', 'comment', 'share', 'custom'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export const ACTIONS: Record<ActionType, { label: string; minSeconds: number; minReward: number; proof: 'none' | 'confirm' | 'handle' | 'text'; needs: 'any' | 'content' | 'profile' }> = {
  view:      { label: 'Watch / listen / visit', minSeconds: 15, minReward: 2, proof: 'none',    needs: 'any' },
  like:      { label: 'Like',          minSeconds: 20, minReward: 3, proof: 'confirm', needs: 'content' },
  follow:    { label: 'Follow',        minSeconds: 25, minReward: 5, proof: 'handle',  needs: 'profile' },
  subscribe: { label: 'Subscribe',     minSeconds: 25, minReward: 6, proof: 'handle',  needs: 'profile' },
  comment:   { label: 'Comment',       minSeconds: 45, minReward: 8, proof: 'text',    needs: 'content' },
  share:     { label: 'Share',         minSeconds: 30, minReward: 8, proof: 'confirm', needs: 'content' },
  // Any task a member can post in their own words (install an app, answer a form, post a status...). Cannot be checked automatically, so the poster reviews it.
  custom:    { label: 'Custom task',   minSeconds: 30, minReward: 10, proof: 'text',   needs: 'any' },
};
